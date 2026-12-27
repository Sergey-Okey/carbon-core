import { createHash, randomBytes } from 'node:crypto'
import { getDatabase } from './database'
import { ensureSchemaOnce } from './schemaOnce'
import { readSyncStateStrict, type StoredSyncState } from './syncStorage'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'
import { throwIfTimiBudgetExhausted } from './timiBudget'
import { workspaceFingerprint } from './timiSyncGuard'
import { buildTimiRemovalAllowance, type TimiRemovalAllowance } from './timiRemovalGuard'
import { MAX_TIMI_PLAN_STAGES, normalizeTimiPlanStages } from '../../shared/timiPlanLimits'

type Row = Record<string, unknown>
type Entity = 'task' | 'board' | 'branch' | 'stage'
type PlanStage = { name:string; description?:string; tasks:string[]; parent:number|null }
type Criterion = { entity: Entity; operation: 'create' | 'update' | 'delete' | 'restore'; target?: string; board?: string; parent?: string; fields: Record<string,string>; before?: string[]; taskTitles?: string[]; planStages?:PlanStage[]; newBoardName?:string; beforeBoards?:string[]; beforeTasks?:string[]; sourceStage?:string; beforeStages?:string[] }
type ReceiptPlan = { salt: string; checks: (Criterion|null)[]; syncBaseline?: string; syncApplied?: string; confirmedSingleTaskDeletion?: true; removals?: TimiRemovalAllowance }
export type TimiReceipt = { status: 'verified'|'pending'|'unverifiable'|'expired'; verifiedCount:number; total:number }
const row = (value:unknown):Row|null => value && typeof value==='object' && !Array.isArray(value)?value as Row:null
const rows = (value:unknown):Row[] => Array.isArray(value)?value.map(row).filter((value):value is Row=>value!==null):[]
const txt = (value:unknown):string => typeof value==='string'?value:''
const strings = (value:unknown):string[] => Array.isArray(value)?value.filter((v):v is string=>typeof v==='string'):[]
const hash = (value:string) => createHash('sha256').update(value).digest('hex')
const digest = (salt:string,value:unknown) => hash(salt+'\0'+JSON.stringify(value??null))
const validId = (value:unknown):value is string => typeof value==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
const MAX_ACTIONS=60
const MAX_MATCHES=128

/** Only salted fingerprints of fields relevant to a proposal are retained;
 * no conversation, raw task title or full workspace is stored. */
export async function ensureTimiReceiptSchema(){
  const sql=getDatabase()
  if(!sql)throw Error('Receipt storage unavailable')
  await ensureSchemaOnce('timi-receipts',async()=>{
    await sql`
      CREATE TABLE IF NOT EXISTS cof_ai_action_receipts (
        user_id TEXT NOT NULL REFERENCES cof_users(id) ON DELETE CASCADE,
        request_hash TEXT NOT NULL,
        assistant_message_id TEXT NOT NULL,
        plan JSONB NOT NULL,
        total INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        verified_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
        PRIMARY KEY(user_id,request_hash)
      )
    `
  })
}

type Item={ record:Row; board?:Row; parent?:Row }
function items(state:StoredSyncState,entity:Entity,includeShared=false):Item[]{
  const boards=rows(state.branches?.boards).filter(doc=>includeShared||doc.shared!==true&&!doc.inviteCode&&txt(doc.role)!=='viewer'&&txt(doc.role)!=='copy')
  if(entity==='board')return boards.map(record=>({record,board:record}))
  if(entity==='branch')return boards.flatMap(board=>rows(board.branches).map(record=>({record,board})))
  if(entity==='stage')return boards.flatMap(board=>rows(board.branches).flatMap(parent=>rows(parent.milestones).map(record=>({record,board,parent}))))
  // Shared tasks cannot be certified against private account sync copies.
  return rows(state.tasks?.tasks).filter(task=>includeShared||!strings(task.sharedBoardIds).length).map(record=>({record}))
}
function trash(state:StoredSyncState,id:string,salt:string){
  return rows(state.tasks?.deletedTasks).some(item=>digest(salt,txt(item.id)||txt(row(item.task)?.id))===id)
}
function boardTaskIds(board:Row):Set<string>{
  return new Set([...rows(board.tasks).map(task=>txt(task.id)),...rows(board.branches).flatMap(branch=>[...strings(branch.taskIds),...strings(branch.directTaskIds),...rows(branch.milestones).flatMap(stage=>strings(stage.taskIds))])].filter(Boolean))
}
function taskMemberships(state:StoredSyncState,task:Row):Row[]{
  return rows(state.branches?.boards).filter(board=>boardTaskIds(board).has(txt(task.id)))
}
function field(item:Row,key:string):unknown{
  if(key==='archived')return typeof item.archivedAt==='number'&&item.archivedAt>0 || item.archived===true
  if(key==='done')return item.done===true
  if(key==='targetDate')return item.targetDate??item.dueDate??null
  if(key==='targetTime')return item.targetTime??item.dueTime??null
  return item[key]??null
}
function scope(item:Item,check:Criterion,state:StoredSyncState,salt:string):boolean{
  if(!txt(item.record.id))return false
  if(check.entity==='task'){
    const memberships=taskMemberships(state,item.record)
    if(memberships.some(board=>board.shared===true||board.inviteCode))return false
    return check.board?memberships.some(board=>digest(salt,txt(board.id))===check.board):!memberships.length
  }
  return (!check.board||digest(salt,txt(item.board?.id))===check.board)&&(!check.parent||digest(salt,txt(item.parent?.id))===check.parent)
}
function matches(item:Item,check:Criterion,state:StoredSyncState,salt:string):boolean{
  if(!scope(item,check,state,salt))return false
  if(Object.entries(check.fields).some(([key,value])=>digest(salt,field(item.record,key))!==value))return false
  if(check.newBoardName && (!item.board || digest(salt,item.board.name)!==check.newBoardName || check.beforeBoards?.includes(digest(salt,txt(item.board.id)))))return false
  if(check.planStages?.length){
    const stages=rows(item.record.milestones).filter(stage=>!check.beforeStages?.includes(digest(salt,txt(stage.id))))
    const used=new Set<string>()
    const matched:Row[]=[]
    for(const expected of check.planStages){
      const stage=stages.find(stage=>!used.has(txt(stage.id))&&digest(salt,stage.name)===expected.name&&(!expected.description||digest(salt,stage.description)===expected.description))
      if(!stage||!txt(stage.id))return false
      used.add(txt(stage.id));matched.push(stage)
      const ids=new Set(strings(stage.taskIds))
      const linked=items(state,'task').filter(task=>ids.has(txt(task.record.id))&&!check.beforeTasks?.includes(digest(salt,txt(task.record.id))))
      const titles=linked.map(task=>digest(salt,task.record.title))
      for(const title of expected.tasks){const index=titles.indexOf(title);if(index<0)return false;titles.splice(index,1)}
    }
    const edges=rows(item.board?.edges)
    const source=check.sourceStage ? rows(item.record.milestones).find(stage=>digest(salt,txt(stage.id))===check.sourceStage)?.id : item.record.id
    if(!source || check.planStages.some((expected,index)=>!edges.some(edge=>edge.source===(expected.parent!==null?matched[expected.parent]?.id:source)&&edge.target===matched[index]?.id)))return false
  }
  if(check.sourceStage && check.entity==='stage' && !rows(item.board?.edges).some(edge=>digest(salt,txt(edge.source))===check.sourceStage&&edge.target===item.record.id))return false
  if(check.taskTitles?.length){
    const taskIds=new Set(strings(item.record.taskIds))
    const found=items(state,'task').filter(task=>taskIds.has(txt(task.record.id))&&!check.beforeTasks?.includes(digest(salt,txt(task.record.id)))).map(task=>digest(salt,field(task.record,'title')))
    for(const title of check.taskTitles){const index=found.indexOf(title);if(index<0)return false;found.splice(index,1)}
  }
  return true
}
function checkBoardPresent(state:StoredSyncState,board:string|undefined,salt:string){
  return !board||items(state,'board').some(item=>digest(salt,txt(item.record.id))===board)
}

/** Construct criteria from persisted account state, never from client snapshot
 * titles/roles. Snapshot only identifies the explicitly selected board. */
export function buildTimiReceiptPlan(actions:TimiAction[],state:StoredSyncState,snapshot:AiPromptWorkspaceSnapshot|null,salt=randomBytes(16).toString('hex')):ReceiptPlan{
  const checks=actions.map(action=>{
    const p=action.payload, kind=action.kind
    let entity:Entity='task', operation:Criterion['operation']='update', target=txt(p.id), board='', parent=''
    let expected:Record<string,unknown>={}, taskTitles:string[]|undefined, planStages:PlanStage[]|undefined, newBoardName:string|undefined, beforeBoards:string[]|undefined, beforeTasks:string[]|undefined, sourceStage:string|undefined, beforeStages:string[]|undefined
    const taskBoard=txt(p.boardId)
    const boardTarget=txt(p.boardId)||txt(snapshot?.activeBoard?.id)
    const localBoard=(key:string)=>items(state,'board').find(item=>txt(item.record.id)===key)
    if(kind==='createTask'||kind==='createHabit'){
      operation='create';board=kind==='createTask'?taskBoard:''
      expected={title:txt(p.title),type:kind==='createHabit'?'HABIT':txt(p.type),done:false,archived:p.archived===true}
      if(p.dueDate)expected.targetDate=p.dueDate
      if(p.dueTime)expected.targetTime=p.dueTime
    }else if(['updateTask','completeTask','reopenTask','archiveTask','unarchiveTask','deleteTask','restoreTask'].includes(kind)){
      board=taskBoard
      if(!target)return null
      const task=items(state,'task').find(item=>txt(item.record.id)===target)
      if(kind==='restoreTask'){operation='restore';if(!trash(state,digest(salt,target),salt))return null}
      else if(!task)return null
      if(kind==='updateTask'){
        if(p.newTitle)expected.title=p.newTitle
        if(p.type)expected.type=p.type
        if(p.dueDate)expected.targetDate=p.dueDate
        if(p.dueTime)expected.targetTime=p.dueTime
      }else if(kind==='completeTask'){if(task?.record.type==='HABIT')return null;expected.done=true}
      else if(kind==='reopenTask'){if(task?.record.type==='HABIT')return null;expected.done=false}
      else if(kind==='archiveTask')expected.archived=true
      else if(kind==='unarchiveTask'){expected.archived=false;if(p.type)expected.type=p.type}
      else if(kind==='deleteTask')operation='delete'
    }else if(kind==='createBoard'||kind==='updateBoard'||kind==='deleteBoard'){
      entity='board'
      if(kind==='createBoard'){if(p.shared===true||strings(p.collaborators).length)return null;operation='create';expected.name=p.name}
      else if(kind==='updateBoard'){expected.name=p.name}
      else operation='delete'
    }else if(kind==='createBoardPlan'){
      entity='branch';operation='create';board=txt(p.boardId)||(!p.name?boardTarget:'')
      if(!board){if(snapshot?.mobile||!txt(p.name))return null;newBoardName=digest(salt,p.name);beforeBoards=items(state,'board').map(item=>digest(salt,txt(item.record.id)));if(beforeBoards.length>MAX_MATCHES)return null}
      if(p.sourceStageId){
        const anchors=items(state,'stage').filter(item=>txt(item.board?.id)===board&&txt(item.record.id)===p.sourceStageId)
        const anchor=anchors[0]
        if(anchors.length!==1||!anchor?.parent)return null
        operation='update';target=txt(anchor.parent.id);sourceStage=digest(salt,p.sourceStageId)
        beforeStages=rows(anchor.parent.milestones).map(stage=>digest(salt,txt(stage.id)))
        if(beforeStages.length>512)return null
      }
      if(p.sourceBranchId){
        const anchors=items(state,'branch').filter(item=>txt(item.board?.id)===board&&txt(item.record.id)===p.sourceBranchId)
        if(anchors.length!==1||p.sourceStageId)return null
        operation='update';target=txt(anchors[0]!.record.id)
        beforeStages=rows(anchors[0]!.record.milestones).map(stage=>digest(salt,txt(stage.id)))
        if(beforeStages.length>512)return null
      }
      const stages=normalizeTimiPlanStages(p.stages)
      if(!stages||stages.length>MAX_TIMI_PLAN_STAGES)return null
      planStages=stages.map((stage,index)=>({name:digest(salt,stage.title),...(txt(stage.description)?{description:digest(salt,stage.description)}:{}),tasks:strings(stage.tasks).map(title=>digest(salt,title)),parent:typeof stage.parent==='number'&&Number.isInteger(stage.parent)&&stage.parent>=0&&stage.parent<index?stage.parent:null}))
      beforeTasks=items(state,'task').map(item=>digest(salt,txt(item.record.id)))
      if(beforeTasks.length>512)return null
    }else if(kind==='createBranch'||kind==='updateBranch'||kind==='deleteBranch'){
      entity='branch';board=boardTarget
      if(kind==='createBranch'){operation='create';expected.displayName=p.title}
      else if(kind==='updateBranch')expected.displayName=p.name
      else operation='delete'
    }else if(kind==='createMilestone'||kind==='updateMilestone'||kind==='deleteMilestone'){
      entity='stage';board=boardTarget
      if(kind==='createMilestone'){
        operation='create';expected.name=p.title
        if(p.sourceStageId){
          const anchors=items(state,'stage').filter(item=>txt(item.board?.id)===board&&txt(item.record.id)===p.sourceStageId)
          if(anchors.length!==1||!anchors[0]?.parent)return null
          parent=txt(anchors[0].parent.id);sourceStage=digest(salt,p.sourceStageId)
        }else if(p.sourceBranchId){
          const roots=items(state,'branch').filter(item=>txt(item.board?.id)===board&&txt(item.record.id)===p.sourceBranchId)
          if(roots.length!==1)return null
          parent=txt(roots[0]!.record.id);sourceStage=digest(salt,p.sourceBranchId)
        }else if(p.branch){
          const branch=items(state,'branch').filter(item=>txt(item.board?.id)===board&&(txt(item.record.id)===p.branch||txt(item.record.displayName)===p.branch))
          if(branch.length!==1)return null
          parent=txt(branch[0]!.record.id)
        }
        taskTitles=strings(p.tasks).map(title=>digest(salt,title))
        if(taskTitles.length){beforeTasks=items(state,'task').map(item=>digest(salt,txt(item.record.id)));if(beforeTasks.length>512)return null}
      }else if(kind==='updateMilestone'){
        for(const key of ['name','description','status'])if(p[key]!==undefined)expected[key]=p[key]
      }else operation='delete'
    }else return null
    if(board&&!localBoard(board))return null
    if((entity==='branch'||entity==='stage')&&!board&&!newBoardName)return null
    if(operation==='update'&&!Object.keys(expected).length&&!planStages?.length)return null
    if(operation==='create'&&Object.values(expected).some(value=>value===''||value===undefined))return null
    const check:Criterion={entity,operation,...(target?{target:digest(salt,target)}:{}),...(board?{board:digest(salt,board)}:{}),...(parent?{parent:digest(salt,parent)}:{}),fields:Object.fromEntries(Object.entries(expected).map(([key,value])=>[key,digest(salt,value)])),...(taskTitles?.length?{taskTitles}:{}),...(planStages?{planStages}:{}),...(beforeTasks?{beforeTasks}:{}),...(sourceStage?{sourceStage}:{}),...(beforeStages?{beforeStages}:{}),...(newBoardName?{newBoardName,beforeBoards}:{})}
    if(operation==='create'){
      // Existing *all* matching IDs cannot demonstrate new work. Save bounded hashes only.
      const prior=items(state,entity).filter(item=>scope(item,check,state,salt)).map(item=>digest(salt,txt(item.record.id)))
      if(prior.length>MAX_MATCHES)return null
      check.before=prior
    }else if(operation!=='restore'){
      const prior=items(state,entity).find(item=>digest(salt,txt(item.record.id))===check.target&&scope(item,check,state,salt))
      if(!prior||operation==='update'&&matches(prior,check,state,salt))return null
      if(entity==='task'&&operation==='delete'&&trash(state,check.target!,salt))return null
    }
    return check
  })
  return {salt,checks}
}

/** Compare expected postconditions with independently re-read persisted sync.
 * Observed state is evidence of persistence, not proof of causal attribution. */
export function evaluateTimiReceipt(plan:ReceiptPlan,state:StoredSyncState):TimiReceipt{
  let verifiedCount=0, unsupported=0
  const consumed=new Set<string>()
  for(const check of plan.checks){
    if(!check){unsupported++;continue}
    const {salt}=plan
    if(!checkBoardPresent(state,check.board,salt))continue
    const candidates=items(state,check.entity)
    if(check.operation==='create'){
      const candidate=candidates.find(item=>{
        const key=digest(salt,txt(item.record.id))
        return !check.before?.includes(key)&&!consumed.has(key)&&matches(item,check,state,salt)
      })
      if(candidate){consumed.add(digest(salt,txt(candidate.record.id)));verifiedCount++}
    }else if(check.operation==='delete'){
      // The sync slice must exist, not merely be unavailable or malformed.
      const slicePresent=check.entity==='task'?Array.isArray(state.tasks?.tasks):Array.isArray(state.branches?.boards)&&rows(state.branches?.boards).length>0
      if(slicePresent&&!items(state,check.entity,true).some(item=>digest(salt,txt(item.record.id))===check.target)&&
        (check.entity!=='task'||trash(state,check.target!,salt)))verifiedCount++
    }else{
      const candidate=candidates.find(item=>digest(salt,txt(item.record.id))===check.target&&matches(item,check,state,salt))
      if(candidate&&(check.operation!=='restore'||!trash(state,check.target!,salt)))verifiedCount++
    }
  }
  return {status:verifiedCount===plan.checks.length?'verified':unsupported&&verifiedCount+unsupported===plan.checks.length?'unverifiable':'pending',verifiedCount,total:plan.checks.length}
}

/** Atomically claim this account/request ID, including across simultaneous
 * HTTP retries. Never reissue a batch already reserved, even after expiry. */
export async function reserveTimiProposal(userId:string,chatId:string|null,requestId:string,actions:TimiAction[],snapshot:AiPromptWorkspaceSnapshot|null,expectedFingerprint?:string,consumedTypedConfirmation=false):Promise<boolean>{
  if(!validId(requestId)||!actions.length||actions.length>MAX_ACTIONS)return false
  try{
    throwIfTimiBudgetExhausted()
    const sql=getDatabase()
    if(!sql)return false
    await ensureTimiReceiptSchema()
    const state=await readSyncStateStrict(userId)
    const syncBaseline=workspaceFingerprint(state)
    if(expectedFingerprint!==undefined && syncBaseline!==expectedFingerprint)return false
    const plan: ReceiptPlan={...buildTimiReceiptPlan(actions,state,snapshot),...(expectedFingerprint!==undefined?{syncBaseline}:{})}
    if(expectedFingerprint!==undefined) {
      // These actions require typed confirmation before any destructive delta.
      const permitted=consumedTypedConfirmation?actions:actions.filter(action=>!['deleteTask','deleteTasks','deleteBoard','deleteBranch','deleteMilestone','moveBranchToBoard','resetAnalytics'].includes(action.kind))
      plan.removals=buildTimiRemovalAllowance(permitted,state,txt(snapshot?.activeBoard?.id),plan.salt)
    }
    const check = plan.checks[0]
    if (consumedTypedConfirmation && expectedFingerprint !== undefined && actions.length === 1 &&
      actions[0]?.kind === 'deleteTask' && check?.entity === 'task' && check.operation === 'delete' && !check.board) {
      plan.confirmedSingleTaskDeletion = true
    }
    if(JSON.stringify(plan).length>100_000)return false
    throwIfTimiBudgetExhausted()
    // Expired rows keep only idempotency tombstone, not expected fingerprints.
    await sql`UPDATE cof_ai_action_receipts SET plan=CASE WHEN plan ? 'syncApplied' THEN jsonb_build_object('syncBaseline',plan->'syncBaseline','syncApplied',plan->'syncApplied') ELSE '{}'::jsonb END,status='expired' WHERE user_id=${userId} AND expires_at<=NOW() AND status='pending'`
    throwIfTimiBudgetExhausted()
    const inserted=await sql`INSERT INTO cof_ai_action_receipts(user_id,request_hash,assistant_message_id,plan,total) SELECT ${userId},${hash(requestId)},${hash(JSON.stringify([userId,chatId,requestId,'assistant']))},${JSON.stringify(plan)}::jsonb,${actions.length} FROM cof_users WHERE id=${userId} FOR KEY SHARE ON CONFLICT(user_id,request_hash) DO NOTHING RETURNING request_hash`
    return inserted.length===1
  }catch{return false}
}

export async function readTimiReceipt(userId:string,requestId:string):Promise<TimiReceipt|null>{
  if(!validId(requestId))return null
  const sql=getDatabase()
  if(!sql)throw Error('Receipt storage unavailable')
  await ensureTimiReceiptSchema()
  const key=hash(requestId)
  const found=await sql`SELECT plan,status,total,verified_count,assistant_message_id,expires_at<=NOW() AS expired FROM cof_ai_action_receipts WHERE user_id=${userId} AND request_hash=${key} LIMIT 1`
  const stored=found[0]
  if(!stored)return null
  const total=Number(stored.total),verifiedCount=Number(stored.verified_count)
  const updateHistory=async(count:number)=>{
    const assistantId=txt(stored.assistant_message_id)
    if(!assistantId)return
    const suffix='\n\nСохранённое состояние подтверждено сервером: '+count+' из '+total+' действий.'
    // Update only the deterministic assistant row in this account. Never alter user text.
    await sql`UPDATE cof_ai_messages SET text=CASE WHEN position(${suffix} IN text)>0 THEN text ELSE text||${suffix} END WHERE user_id=${userId} AND id=${assistantId} AND role='assistant'`.catch(()=>undefined)
  }
  if(stored.status==='verified'){await updateHistory(verifiedCount);return{status:'verified',verifiedCount,total}}
  if(stored.status==='unverifiable'||stored.status==='expired')return{status:stored.status,verifiedCount,total}
  if(stored.expired===true){
    await sql`UPDATE cof_ai_action_receipts SET status='expired',plan=CASE WHEN plan ? 'syncApplied' THEN jsonb_build_object('syncBaseline',plan->'syncBaseline','syncApplied',plan->'syncApplied') ELSE '{}'::jsonb END WHERE user_id=${userId} AND request_hash=${key} AND status='pending'`
    return{status:'expired',verifiedCount,total}
  }
  const plan=stored.plan as ReceiptPlan
  if(!plan||typeof plan.salt!=='string'||!Array.isArray(plan.checks)||plan.checks.length!==total)throw Error('Invalid receipt state')
  if(plan.syncBaseline && !plan.syncApplied) return {status:'pending',verifiedCount:0,total}
  const result=evaluateTimiReceipt(plan,await readSyncStateStrict(userId))
  if(result.status==='verified'||result.status==='unverifiable'){
    const changed=await sql`UPDATE cof_ai_action_receipts SET status=${result.status},verified_count=${result.verifiedCount},plan=CASE WHEN plan ? 'syncApplied' THEN jsonb_build_object('syncBaseline',plan->'syncBaseline','syncApplied',plan->'syncApplied') ELSE '{}'::jsonb END WHERE user_id=${userId} AND request_hash=${key} AND status='pending' AND expires_at>NOW() RETURNING status`
    if(!changed.length)return readTimiReceipt(userId,requestId)
    if(result.status==='verified')await updateHistory(result.verifiedCount)
  }
  return result
}
