import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {MAX_TIMI_PLAN_STAGES,MAX_TIMI_PLAN_TASKS,normalizeTimiPlanStages,requestedTimiPlanCounts,timiPlanMeetsCounts,wantsTimiPlanTree,hasTimiPlanBranching}=await jiti.import('../shared/timiPlanLimits.ts')
const {parseTimiResult,timiResultTool}=await jiti.import('../server/utils/timiResult.ts')
const {normalizeReply}=await jiti.import('../server/utils/aiProtocol.ts')
const {parseRenderedTimiPlan,draftPlanFromHistory}=await jiti.import('../server/utils/timiDraftPlan.ts')
const {buildTimiReceiptPlan,evaluateTimiReceipt}=await jiti.import('../server/utils/timiActionReceipt.ts')
const {executeTimiTool}=await jiti.import('../server/utils/timiTools.ts')
function stagesOf(length,tasks=2){
 return Array.from({length},(_,index)=>({title:'Контрольный результат направления '+(index+1),description:'Проверяемый результат: подготовить необходимые материалы и подтвердить соответствие критериям направления '+(index+1),tasks:Array.from({length:tasks},(_,j)=>'Проверить и оформить документ направления '+(index+1)+' отдельной категории '+(j+1)),parent:index%5===0?-1:Math.floor(index/5)*5}))
}
function structured(stages,write='createBoardPlan'){
 return JSON.stringify({message:'Подробный план открытия предприятия.',question:'',options:[],stages,search:'',write,name:'',branch:''})
}
test('30-stage 60-task structured result is preserved exactly, including all parent indices and full text',()=>{
 const stages=stagesOf(30)
 stages[17].tasks[1]='Уточнить сервис, гарантию и требования к подключению'
 const raw=parseTimiResult(structured(stages),'plan',false,true)
 assert.ok(raw)
 assert.equal(timiResultTool.function.parameters.properties.stages.items.properties.parent.maximum,MAX_TIMI_PLAN_STAGES-2)
 const reply=normalizeReply(raw)
 assert.equal(reply.actions.length,1)
 assert.deepEqual(reply.actions[0].payload.stages,normalizeTimiPlanStages(stages))
 assert.equal(reply.actions[0].payload.stages.length,30)
 assert.equal(reply.actions[0].payload.stages.flatMap(stage=>stage.tasks).length,60)
 assert.ok(reply.message.length>4000)
 assert.match(reply.message,/30\. Контрольный результат направления 30/)
 assert.equal(hasTimiPlanBranching(reply.actions[0].payload.stages),true)
 assert.deepEqual(requestedTimiPlanCounts('Создай подробное дерево открытия кофейни из 30 этапов и 60 задач'),{stages:30,tasks:60})
 assert.equal(timiPlanMeetsCounts(reply.actions[0].payload.stages,{stages:30,tasks:60}),true)
 assert.equal(timiPlanMeetsCounts(reply.actions[0].payload.stages.slice(0,2),{stages:30,tasks:60}),false)
})
test('40-stage 120-task cap rejects overflow, duplicate, malformed and forward dependency atomically',()=>{
 const full=stagesOf(MAX_TIMI_PLAN_STAGES,3)
 assert.equal(full.flatMap(stage=>stage.tasks).length,MAX_TIMI_PLAN_TASKS)
 assert.ok(parseTimiResult(structured(full),'plan',false,true))
 assert.equal(normalizeTimiPlanStages([...full,{title:'Extra',tasks:['New task']}]),null)
 assert.equal(parseTimiResult(structured(stagesOf(MAX_TIMI_PLAN_STAGES+1,3)),'plan',false,true),null)
 const invalid=structuredClone(full)
 invalid[39].parent=39
 assert.equal(normalizeTimiPlanStages(invalid),null)
 assert.equal(normalizeReply(JSON.stringify({message:'Plan',actions:[{kind:'createBoardPlan',payload:{stages:invalid}},{kind:'createTask',payload:{title:'unrelated'}}]})),null)
 const duplicate=structuredClone(full);duplicate[39].tasks[2]=duplicate[0].tasks[0]
 assert.equal(normalizeTimiPlanStages(duplicate),null)
 const tooMany=structuredClone(full);tooMany[39].tasks.push('Additional task')
 assert.equal(normalizeTimiPlanStages(tooMany),null)
 const secret=structuredClone(full);secret[39].tasks[2]='Внести API_ключ доступа'
 assert.equal(parseTimiResult(structured(secret),'plan',false,true),null)
 const incomplete=structuredClone(full);incomplete[39].tasks=[]
 assert.equal(normalizeTimiPlanStages(incomplete),null)
})
test('full chat draft restores all 30 stages, tasks and dependencies, not just titles',()=>{
 const stages=stagesOf(30)
 const raw=parseTimiResult(structured(stages,'none'),'plan',false,false)
 const reply=normalizeReply(raw)
 assert.deepEqual(reply.actions,[])
 assert.deepEqual(parseRenderedTimiPlan(reply.message),normalizeTimiPlanStages(stages))
 const transferred=draftPlanFromHistory([{role:'user',content:'Составь план только в чате'},{role:'assistant',content:reply.message}])
 assert.equal(transferred.kind,'createBoardPlan')
 assert.deepEqual(transferred.payload.stages,normalizeTimiPlanStages(stages))
})
test('explicit complex tree rejects a pure sequential chain or flat list; request count ranges remain flexible',()=>{
 const chain=stagesOf(30).map((stage,index)=>({...stage,parent:index-1}))
 const flat=stagesOf(30).map(stage=>({...stage,parent:-1}))
 assert.equal(wantsTimiPlanTree('Составь большое дерево с параллельными ветками'),true)
 assert.equal(wantsTimiPlanTree('Составь линейный план строго последовательно'),false)
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(chain)),false)
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(flat)),false)
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(stagesOf(30))),true)
 assert.deepEqual(requestedTimiPlanCounts('Составь примерно 20–30 этапов'),{})
 assert.deepEqual(requestedTimiPlanCounts('Создай 30 этапов по 2 задачи'),{stages:30,tasksPerStage:2})
})
test('full 40-stage receipt verifies every required task and dependency, refuses missing final task',()=>{
 const normalized=normalizeTimiPlanStages(stagesOf(40,3))
 const base={branches:{boards:[{id:'b',name:'Board',branches:[],edges:[]}]},tasks:{tasks:[]}}
 const plan=buildTimiReceiptPlan([{kind:'createBoardPlan',payload:{boardId:'b',stages:normalized}}],base,{activeBoard:{id:'b'}},'fixed-test-salt')
 assert.equal(evaluateTimiReceipt(plan,base).status,'pending')
 const state=structuredClone(base)
 const board=state.branches.boards[0]
 const milestones=normalized.map((stage,index)=>({id:'m'+index,name:stage.title,description:stage.description,taskIds:stage.tasks.map((title,j)=>{const id='t'+index+'-'+j;state.tasks.tasks.push({id,title,type:'TASK_DAY'});return id})}))
 board.branches.push({id:'branch',displayName:'Plan',milestones})
 board.edges=normalized.map((stage,index)=>({source:stage.parent===undefined?'branch':'m'+stage.parent,target:'m'+index}))
 assert.equal(state.tasks.tasks.length,120)
 assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
 state.tasks.tasks.pop()
 assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
})

test('small explicit trees also reject a sequential chain and a flat list',()=>{
 const small=stagesOf(6)
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(small.map((stage,index)=>({...stage,parent:index-1})))),false)
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(small.map(stage=>({...stage,parent:-1})))),false)
 const parents=[-1,0,0,-1,3,3]
 assert.equal(hasTimiPlanBranching(normalizeTimiPlanStages(small.map((stage,index)=>({...stage,parent:parents[index]})))),true)
})
