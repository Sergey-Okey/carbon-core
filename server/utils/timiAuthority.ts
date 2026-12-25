import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'
import { readSyncStateStrict } from './syncStorage'
import { workspaceFingerprint } from './timiSyncGuard'
import { getSharedBoardForUser, listSharedBoardsForUser } from './boardStorage'

type Row = Record<string, unknown>
const row = (value: unknown): Row | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(row).filter((value): value is Row => value !== null) : []
const id = (value: unknown): string => typeof value === 'string' ? value : ''
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((value): value is string => typeof value === 'string') : []
const actionTaskKinds = new Set(['updateTask','completeTask','deleteTask','archiveTask','unarchiveTask','reopenTask'])
const stageKinds = new Set(['updateMilestone','deleteMilestone','moveMilestone','addStageTasks'])
const branchKinds = new Set(['updateBranch','deleteBranch','moveBranchToBoard','decorateBranch'])
const boardKinds = new Set(['updateBoard','deleteBoard','decorateBoard','advancePlan','createBranch','createMilestone','createBoardPlan','linkStages',...stageKinds,...branchKinds])
const accountCreate = new Set(['createHabit','createReminder','createReward','resetAnalytics','createBoard'])

type Authority = { state: Row; shared: Row[] }
type CheckedBoard = { doc: Row; role: string; shared: boolean }
function boardTasks(doc: Row): Set<string> {
  const links = new Set(rows(doc.tasks).map(task=>id(task.id)).filter(Boolean))
  for (const branch of rows(doc.branches)) {
    for (const task of [...strings(branch.taskIds),...strings(branch.directTaskIds)]) links.add(task)
    for (const stage of rows(branch.milestones)) for (const task of strings(stage.taskIds)) links.add(task)
  }
  return links
}
function editable(board: CheckedBoard | undefined, mobile = false) {
  return Boolean(board && (!board.shared || !mobile && ['owner','editor','member'].includes(board.role)))
}
function stageRecord(board: CheckedBoard, stageId: string) {
  return rows(board.doc.branches).flatMap(branch=>rows(branch.milestones)).find(stage=>id(stage.id)===stageId)
}
function branchRecord(board: CheckedBoard, query: string) {
  const matches = rows(board.doc.branches).filter(branch=>id(branch.id)===query || id(branch.displayName).toLocaleLowerCase()===query.toLocaleLowerCase())
  return matches.length===1 ? matches[0] : undefined
}
function stale(client: {updatedAt?: string|number;revision?: number}|undefined, persisted: Row) {
  if (!client) return true
  if (typeof client.revision==='number' && typeof persisted.revision==='number' && client.revision!==persisted.revision) return true
  if (client.updatedAt!==undefined && persisted.updatedAt!==undefined && client.updatedAt!==persisted.updatedAt) return true
  return false
}

/** A snapshot is model context, never proof of ownership. All proposed existing
 * targets must still exist in the authenticated cloud state. No database writes. */
export function verifyTimiWorkspaceBatch(actions:TimiAction[], snapshot:AiPromptWorkspaceSnapshot|null, authority:Authority):boolean {
  if (!actions.length) return true
  const branchSlice=row(authority.state.branches)
  const taskSlice=row(authority.state.tasks)
  const boards=new Map<string,CheckedBoard>()
  for(const doc of rows(branchSlice?.boards)) {
    const key=id(doc.id)
    if(key && doc.shared!==true) boards.set(key,{doc,role:'owner',shared:false})
  }
  for(const doc of authority.shared) {
    const key=id(doc.id)
    if(key) boards.set(key,{doc,role:id(doc.role),shared:true})
  }
  const tasks=new Map<string,Row>()
  for(const task of rows(taskSlice?.tasks)) if(id(task.id)) tasks.set(id(task.id),task)
  for(const board of boards.values()) if(board.shared) for(const task of rows(board.doc.tasks)) if(id(task.id)) tasks.set(id(task.id),task)
  const clientBoards=Array.isArray(snapshot?.boards)?snapshot.boards:[]
  const clientTasks=[...(snapshot?.tasks??[]),...(snapshot?.habits??[])]
  const memberships=(taskId:string)=>[...new Set([...boards.entries()].filter(([,board])=>boardTasks(board.doc).has(taskId)).map(([key])=>key).concat(strings(tasks.get(taskId)?.sharedBoardIds)))]
  const checkBoard=(target:string,ownerOnly=false)=>{
    if(!target) return false
    const board=boards.get(target), client=clientBoards.find(item=>item.id===target)
    return editable(board, snapshot?.mobile) && (!ownerOnly||board?.role==='owner') && !stale(client,board!.doc)
  }
  for(const action of actions) {
    const p=action.payload, kind=action.kind, target=id(p.boardId), taskId=id(p.id)
    if(accountCreate.has(kind)) {
      if(kind==='createBoard' && snapshot?.mobile && (p.shared===true || Array.isArray(p.collaborators)&&p.collaborators.length))return false
      continue
    }
    if(actionTaskKinds.has(kind)) {
      const current=tasks.get(taskId), client=clientTasks.find(task=>task.id===taskId)
      if(!current||!client||stale(client as {updatedAt?:number},current)) return false
      if('title' in client && typeof client.title==='string' && id(current.title).slice(0,160)!==client.title) return false
      const linked=memberships(taskId)
      if(target&&!linked.includes(target))return false
      if(linked.some(key=>!checkBoard(key)))return false
      if(!target && linked.length && current.type!=='HABIT')return false
      continue
    }
    if(kind==='deleteTasks') {
      const exact=strings(p.ids)
      if(!exact.length || exact.length>60 || new Set(exact).size!==exact.length)return false
      for(const taskId of exact) {
        const current=tasks.get(taskId),client=clientTasks.find(task=>task.id===taskId)
        if(!current||!client||stale(client as {updatedAt?:number},current))return false
        if(current.type!=='HABIT' || memberships(taskId).length)return false
      }
      continue
    }
    if(kind==='restoreTask') {
      const trash=rows(taskSlice?.deletedTasks)
      if(!trash.some(item=>id(item.id)===taskId||id(row(item.task)?.id)===taskId))return false
      continue
    }
    if(kind==='createTask') {
      if(target&&!checkBoard(target))return false
      if(!target && snapshot?.activeBoard?.id && !snapshot.accountOnly)return false
      continue
    }
    if(kind==='createBoardPlan' && typeof p.name==='string'&&!target)continue
    if(!boardKinds.has(kind))return false
    const boardId=kind==='updateBoard'||kind==='deleteBoard'?id(p.id):target||id(snapshot?.activeBoard?.id)
    if(!checkBoard(boardId,kind==='deleteBoard'))return false
    const board=boards.get(boardId)!
    if(kind==='deleteBoard' && (board.shared||snapshot?.mobile||boards.size<=1))return false
    if(stageKinds.has(kind)&&!stageRecord(board,taskId))return false
    if (kind==='createMilestone'||kind==='createBoardPlan') {
      if (board.shared || p.sourceStageId && p.sourceBranchId) return false
      const card=snapshot?.selectedCard
      if (card) {
        if(card.boardId!==boardId)return false
        if(card.kind==='milestone'){
          if(p.sourceStageId!==card.id||!stageRecord(board,card.id)||p.sourceBranchId)return false
        }else if(card.kind==='branch'){
          if(p.sourceBranchId!==card.id||id(branchRecord(board,card.id)?.id)!==card.id||p.sourceStageId)return false
        }else if(card.kind==='task'){
          const task=tasks.get(card.id)
          if(!task||!id(task.type).startsWith('TASK_')||p.sourceBranchId||memberships(card.id).some(id=>id!==boardId))return false
          const linked=rows(board.doc.branches).flatMap(branch=>rows(branch.milestones)).filter(stage=>strings(stage.taskIds).includes(card.id))
          if(linked.length>1||linked.length===1&&p.sourceStageId!==id(linked[0]?.id)||linked.length===0&&p.sourceStageId)return false
        }else return false
      }else if(p.sourceStageId||p.sourceBranchId)return false
    }else if(p.sourceStageId||p.sourceBranchId)return false
    if((kind==='moveMilestone'||kind==='createMilestone') && p.branch && !branchRecord(board,id(p.branch)))return false
    if(branchKinds.has(kind)&&!branchRecord(board,taskId||id(p.branch)))return false
    if(kind==='moveBranchToBoard'&&!checkBoard(id(p.targetBoardId),true))return false
    if(kind==='linkStages'&&(!stageRecord(board,id(p.from))||!stageRecord(board,id(p.to))))return false
  }
  return true
}

/** Fetch persisted account state and accepted shared board records. Failure is
 * treated as refusal, not as permission inferred from a client-supplied role. */

export function timiTouchesSharedWorkspace(actions:TimiAction[],state:Row,shared:Row[],snapshot:AiPromptWorkspaceSnapshot|null):boolean {
  const sharedIds=new Set(shared.map(board=>id(board.id)))
  const sharedTasks=new Set(shared.flatMap(board=>[...boardTasks(board)]))
  const taskSlice=row(state.tasks)
  for(const task of rows(taskSlice?.tasks)) if(strings(task.sharedBoardIds).length) sharedTasks.add(id(task.id))
  const personalBoards=rows(row(state.branches)?.boards)
  return actions.some(action=>{
    const p=action.payload, kind=action.kind
    if(p.shared===true || (Array.isArray(p.collaborators)&&p.collaborators.length))return true
    if(sharedIds.has(id(p.boardId)) || sharedIds.has(id(p.targetBoardId)))return true
    if(['updateBoard','deleteBoard'].includes(kind)&&sharedIds.has(id(p.id)))return true
    if((actionTaskKinds.has(kind)||kind==='restoreTask')&&sharedTasks.has(id(p.id)))return true
    if(kind==='deleteTasks'&&strings(p.ids).some(taskId=>sharedTasks.has(taskId)))return true
    if(kind==='restoreTask'&&rows(taskSlice?.deletedTasks).some(trash=>{
      const task=row(trash.task)||trash
      return id(task.id)===id(p.id)&&strings(task.sharedBoardIds).length>0
    }))return true
    if(boardKinds.has(kind) && !(kind==='createBoardPlan' && typeof p.name==='string' && !p.boardId)){
      const target=['updateBoard','deleteBoard'].includes(kind)?id(p.id):id(p.boardId)||id(snapshot?.activeBoard?.id)
      if(sharedIds.has(target))return true
      const board=personalBoards.find(item=>id(item.id)===target)
      if(!['createBoardPlan','createBranch','createMilestone'].includes(kind)&&board&&[...boardTasks(board)].some(taskId=>sharedTasks.has(taskId)))return true
    }
    return false
  })
}
export async function inspectTimiActionsForAccount(userId:string,actions:TimiAction[],snapshot:AiPromptWorkspaceSnapshot|null):Promise<{ok:boolean;fingerprint?:string;sharedMutation?:boolean}>{
  if(!actions.length)return {ok:true}
  try {
    const [state, summaries]=await Promise.all([readSyncStateStrict(userId),listSharedBoardsForUser(userId)])
    const accepted=summaries.filter(board=>board.inviteStatus!=='pending')
    if(accepted.length>30)return {ok:false}
    const documents = await Promise.all(accepted.map(board=>getSharedBoardForUser(board.id,userId)))
    if(documents.some(doc=>!doc))return {ok:false}
    const shared=documents.filter((doc):doc is NonNullable<typeof doc>=>Boolean(doc)) as unknown as Row[]
    const authority={state:state as Row,shared}
    const ok=verifyTimiWorkspaceBatch(actions,snapshot,authority)
    return {ok,fingerprint:ok?workspaceFingerprint(state):undefined,sharedMutation:ok&&timiTouchesSharedWorkspace(actions,state as Row,shared,snapshot)}
  }catch{return {ok:false}}
}
export async function verifyTimiActionsForAccount(userId:string,actions:TimiAction[],snapshot:AiPromptWorkspaceSnapshot|null):Promise<boolean>{
  return (await inspectTimiActionsForAccount(userId,actions,snapshot)).ok
}
