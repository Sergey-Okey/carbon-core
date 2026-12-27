import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { buildTimiPlanning } = await jiti.import('../utils/timiPlanning.ts')
const { scopedPlanActions, allowedGuideActions } = await jiti.import('../server/utils/timiGuide.ts')
const { authorizeWorkspaceActions } = await jiti.import('../server/utils/timiWorkspaceActions.ts')
const { verifyTimiWorkspaceBatch } = await jiti.import('../server/utils/timiAuthority.ts')
const input = 'Продолжи выбранный этап: создай дочернее дерево с задачами на текущей доске.'
function fixture(n, anchor = n-1) {
  const tasks = Array.from({length:n*2},(_,i)=>({id:`t${i}`,title:`Task ${i}`,type:'TASK_DAY',done:false,updatedAt:10}))
  const milestones = Array.from({length:n},(_,i)=>({id:`s${i}`,name:`Stage ${i}`,status:'pending',taskIds:[`t${i*2}`,`t${i*2+1}`]}))
  const branch = {id:'root',displayName:'Root',milestones,taskIds:tasks.map(task=>task.id)}
  const edges = milestones.map((stage,i)=>({source:i<3?'root':`s${Math.floor((i-3)/2)}`,target:stage.id}))
  const persisted = {id:'board',name:'Coffee',updatedAt:'2026-12-27T00:00:00Z',branches:[branch],edges}
  const planning = buildTimiPlanning(tasks,[branch],edges,[],'2026-12-27T10:00')
  const stages = milestones.map(stage=>({id:stage.id,title:stage.name,branchId:'root',taskIds:stage.taskIds,status:stage.status}))
  // Same bounded semantics as buildTimiSnapshot: pin exact selected stage
  // first while preserving partial markers for all undisclosed siblings.
  const chosen = stages.find(stage=>stage.id===`s${anchor}`)
  const visible = [chosen,...stages.filter(stage=>stage!==chosen)].slice(0,40)
  const snapshot = {...planning,activeBoard:{id:'board',name:'Coffee'},activeBoardOnly:true,boards:[{id:'board',name:'Coffee',role:'owner',updatedAt:persisted.updatedAt,stages:visible,stagesPartial:n>40,partial:n>40,branchNodes:[{id:'root',name:'Root'}]}],tasks:tasks.map(task=>({...task,boardIds:['board']})),tasksPartial:false,boardsPartial:false,selectedCard:{id:`s${anchor}`,kind:'milestone',title:`Stage ${anchor}`,boardId:'board'}}
  return {snapshot,authority:{state:{tasks:{tasks},branches:{boards:[persisted]}},shared:[]}}
}
const proposal = {kind:'createBoardPlan',payload:{stages:[{title:'New root',tasks:['New task']},{title:'New child',tasks:['Child task'],parent:0}],sourceStageId:'wrong-model-anchor'}}
const scope=(snapshot,actions=[proposal],text=input,mode='new')=>authorizeWorkspaceActions(text, scopedPlanActions(allowedGuideActions(text, actions, mode), snapshot, mode,text),snapshot,null,mode)
test('30-stage 60-task planning summary is partial, but exact selected anchor remains authorized against full stored board',()=>{
  const {snapshot,authority}=fixture(30)
  assert.equal(snapshot.planning.partial,true)
  assert.equal(snapshot.tasks.length,60)
  const actions=scope(snapshot)
  assert.equal(actions.length,1)
  assert.deepEqual(actions[0].payload,{stages:proposal.payload.stages,sourceStageId:'s29',boardId:'board'})
  assert.equal(verifyTimiWorkspaceBatch(actions,snapshot,authority),true)
})
test('second continuation past the forty-stage context cap can attach to an exact pinned node; no forged or stale authority',()=>{
  const {snapshot,authority}=fixture(60)
  assert.equal(snapshot.boards[0].stages.length,40)
  assert.equal(snapshot.boards[0].stagesPartial,true)
  const actions=scope(snapshot)
  assert.equal(actions.length,1)
  assert.equal(actions[0].payload.sourceStageId,'s59')
  assert.equal(verifyTimiWorkspaceBatch(actions,snapshot,authority),true)
  assert.equal(verifyTimiWorkspaceBatch(actions,snapshot,{...authority,state:{...authority.state,branches:{boards:[]}}}),false)
  const stale=structuredClone(authority); stale.state.branches.boards[0].updatedAt='2026-12-27T01:00:00Z'
  assert.equal(verifyTimiWorkspaceBatch(actions,snapshot,stale),false)
  const removed=structuredClone(authority); removed.state.branches.boards[0].branches[0].milestones.pop()
  assert.equal(verifyTimiWorkspaceBatch(actions,snapshot,removed),false)
})
test('partial scope never permits arbitrary edits, multiple messages, broad writes, missing targets or cross-board/shared continuation',()=>{
  const {snapshot}=fixture(30)
  const reject = [
    [{...snapshot,selectedCard:undefined}],
    [{...snapshot,selectedCard:{...snapshot.selectedCard,id:'missing'}}],
    [{...snapshot,selectedCard:{...snapshot.selectedCard,boardId:'foreign'}}],
    [{...snapshot,boards:[{...snapshot.boards[0],shared:true,role:'owner'}]}],
    [{...snapshot,boards:[{...snapshot.boards[0],role:'viewer'}]}],
    [{...snapshot,tasksPartial:true}],
    [{...snapshot,boardsPartial:true}],
    [{...snapshot,activeBoardOnly:false}],
    [snapshot,[proposal,{kind:'deleteMilestone',payload:{id:'s0'}}]],
    [snapshot,[{kind:'updateMilestone',payload:{id:'s0',name:'Unwanted'}}]],
    [snapshot,[{...proposal,payload:{...proposal.payload,boardId:'foreign'}}]],
    [snapshot,[proposal],'Переделай весь план','refine'],
  ]
  for(const [snap,actions,text,mode] of reject) assert.deepEqual(scope(snap,actions,text,mode),[])
})
