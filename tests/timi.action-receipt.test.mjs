import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {createApp,toNodeListener} from 'h3'
import pg from 'pg'
import {createJiti} from 'jiti'
import {fileURLToPath} from 'node:url'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {buildTimiReceiptPlan,evaluateTimiReceipt,reserveTimiProposal,readTimiReceipt}=await jiti.import('../server/utils/timiActionReceipt.ts')
const {resetDatabasePool}=await jiti.import('../server/utils/database.ts')
const {resetSchemaOnceCache}=await jiti.import('../server/utils/schemaOnce.ts')
const newTask={kind:'createTask',payload:{title:'PRIVATE_TITLE',type:'TASK_DAY',boardId:'board-a'}}
const existing={id:'existing',title:'PRIVATE_TITLE',type:'TASK_DAY',done:false}
const base={tasks:{tasks:[existing],deletedTasks:[]},branches:{boards:[{id:'board-a',name:'Personal',shared:false,branches:[{id:'branch-a',displayName:'A',taskIds:['existing'],milestones:[]}],edges:[]}]}}
const snapshot={activeBoard:{id:'board-a'}}
function addTask(state,id='new-task',boardId='board-a'){
  state.tasks.tasks.push({...existing,id})
  state.branches.boards.find(board=>board.id===boardId).branches[0].taskIds.push(id)
  return state
}
test('creation requires a new persisted matching ID on the requested board, retains no plaintext',()=>{
  const plan=buildTimiReceiptPlan([newTask],base,snapshot,'salt')
  assert.doesNotMatch(JSON.stringify(plan),/PRIVATE_TITLE|existing|board-a/)
  assert.equal(evaluateTimiReceipt(plan,base).status,'pending')
  const wrong=structuredClone(base)
  wrong.branches.boards.push({id:'board-b',branches:[{id:'branch-b',taskIds:[],milestones:[]}]})
  addTask(wrong,'wrong-task','board-b')
  assert.equal(evaluateTimiReceipt(plan,wrong).status,'pending')
  assert.deepEqual(evaluateTimiReceipt(plan,addTask(structuredClone(base))),{status:'verified',verifiedCount:1,total:1})
})
test('already satisfied update or unsupported shared action never becomes successful',()=>{
  const action={kind:'updateTask',payload:{id:'existing',boardId:'board-a',newTitle:'PRIVATE_TITLE'}}
  assert.equal(evaluateTimiReceipt(buildTimiReceiptPlan([action],base,snapshot),base).status,'unverifiable')
  const changed=structuredClone(base)
  const update={...action,payload:{...action.payload,newTitle:'NEW_TITLE'}}
  const plan=buildTimiReceiptPlan([update],base,snapshot)
  assert.equal(evaluateTimiReceipt(plan,changed).status,'pending')
  changed.tasks.tasks[0].title='NEW_TITLE'
  assert.equal(evaluateTimiReceipt(plan,changed).status,'verified')
  changed.branches.boards[0].shared=true
  assert.notEqual(evaluateTimiReceipt(buildTimiReceiptPlan([newTask],changed,snapshot),changed).status,'verified')
})
test('delete receipt requires active target absent and matching trash record; empty sync not proof',()=>{
  const action={kind:'deleteTask',payload:{id:'existing',boardId:'board-a'}}
  const plan=buildTimiReceiptPlan([action],base,snapshot)
  assert.equal(evaluateTimiReceipt(plan,{}).status,'pending')
  const state=structuredClone(base)
  state.tasks.tasks=[]
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
  state.tasks.deletedTasks=[{...existing,deletedAt:Date.now()}]
  assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
})
test('concrete plan verifies every new stage, task and dependency, not just branch title',()=>{
  const action={kind:'createBoardPlan',payload:{boardId:'board-a',stages:[{title:'First',tasks:['Required']},{title:'Second',description:'Description',tasks:['Next'],parent:0}]}}
  const plan=buildTimiReceiptPlan([action],base,snapshot)
  assert.equal(evaluateTimiReceipt(plan,base).status,'pending')
  const state=structuredClone(base)
  const board=state.branches.boards[0]
  board.branches.push({id:'new-branch',displayName:'First',milestones:[{id:'s1',name:'First',taskIds:['t1']},{id:'s2',name:'Second',description:'Description',taskIds:['t2']}]})
  state.tasks.tasks.push({id:'t1',title:'Required',type:'TASK_WEEK'},{id:'t2',title:'Next',type:'TASK_WEEK'})
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
  board.edges=[{source:'new-branch',target:'s1'},{source:'s1',target:'s2'}]
  assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
  state.tasks.tasks.pop()
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
})
test('account-scoped unique reservation rejects concurrent replay; receipt checks actual persisted sync; terminal history append scoped',async t=>{
  const old=globalThis.useRuntimeConfig, oldQuery=pg.Pool.prototype.query
  const receipts=new Map(),states=new Map([['owner-a',structuredClone(base)],['owner-b',structuredClone(base)]])
  const historyUpdates=[]
  globalThis.useRuntimeConfig=()=>({databaseUrl:'postgresql://test:test@127.0.0.1:1/test'})
  pg.Pool.prototype.query=async function(sql,params=[]){
    const text=sql.replace(/\s+/g,' ')
    if(text.includes('SELECT payload FROM cof_sync_state'))return {rows:[{payload:structuredClone(states.get(params[0]))}]}
    if(text.includes('INSERT INTO cof_ai_action_receipts')){
      const [owner,key,assistant,plan,total]=params
      const slot=owner+':'+key
      if(receipts.has(slot))return {rows:[]}
      receipts.set(slot,{assistant_message_id:assistant,plan:JSON.parse(plan),status:'pending',total,verified_count:0,expired:false})
      return {rows:[{request_hash:key}]}
    }
    if(text.includes('SELECT plan,status,total'))return {rows:receipts.has(params[0]+':'+params[1])?[structuredClone(receipts.get(params[0]+':'+params[1]))]:[]}
    if(text.includes('UPDATE cof_ai_action_receipts SET status=$1')){
      const item=receipts.get(params[2]+':'+params[3])
      item.status=params[0];item.verified_count=params[1];item.plan={}
      return {rows:[{status:item.status}]}
    }
    if(text.includes('UPDATE cof_ai_messages'))historyUpdates.push(params)
    return {rows:[]}
  }
  t.after(()=>{pg.Pool.prototype.query=oldQuery;globalThis.useRuntimeConfig=old;resetDatabasePool();resetSchemaOnceCache()})
  const claims=await Promise.all([reserveTimiProposal('owner-a','chat-a','request-a',[newTask],snapshot),reserveTimiProposal('owner-a','chat-a','request-a',[newTask],snapshot)])
  assert.equal(claims.filter(Boolean).length,1)
  assert.equal(await readTimiReceipt('owner-b','request-a'),null)
  assert.equal((await readTimiReceipt('owner-a','request-a')).status,'pending')
  assert.equal(await reserveTimiProposal('owner-b','chat-b','request-a',[newTask],snapshot),true)
  addTask(states.get('owner-a'))
  assert.equal((await readTimiReceipt('owner-a','request-a')).status,'verified')
  assert.equal((await readTimiReceipt('owner-b','request-a')).status,'pending')
  assert.equal(await reserveTimiProposal('owner-a','other-chat','request-a',[newTask],snapshot),false)
  assert.equal(historyUpdates.length,1)
  assert.equal(historyUpdates[0][2],'owner-a')
  assert.equal(historyUpdates[0][3],createHash('sha256').update(JSON.stringify(['owner-a','chat-a','request-a','assistant'])).digest('hex'))
  assert.doesNotMatch(JSON.stringify([...receipts.values()]),/PRIVATE_TITLE/)
  const {workspaceFingerprint}=await jiti.import('../server/utils/timiSyncGuard.ts')
  const before=workspaceFingerprint(states.get('owner-b'))
  assert.equal(await reserveTimiProposal('owner-b','chat-b','guarded-request',[newTask],snapshot,before),true)
  addTask(states.get('owner-b'))
  // Mere matching sync data (for example a separate manual edit) cannot certify a guarded proposal.
  assert.equal((await readTimiReceipt('owner-b','guarded-request')).status,'pending')
  const guarded=receipts.get('owner-b:'+createHash('sha256').update('guarded-request').digest('hex'))
  guarded.plan.syncApplied=workspaceFingerprint(states.get('owner-b'))
  assert.equal((await readTimiReceipt('owner-b','guarded-request')).status,'verified')
})
test('receipt endpoint requires an authenticated session before reading account state',async t=>{
  const old=globalThis.useRuntimeConfig
  globalThis.useRuntimeConfig=()=>({databaseUrl:'',runtimeMode:'local',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  const {default:handler}=await jiti.import('../server/api/ai/receipt.post.ts')
  const app=createApp()
  app.use('/receipt',handler)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{globalThis.useRuntimeConfig=old;await new Promise(resolve=>server.close(resolve))})
  const result=await fetch('http://127.0.0.1:'+server.address().port+'/receipt',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId:'request-a'})})
  assert.equal(result.status,401)
})

test('changing board privacy or moving a target into shared data cannot masquerade as deletion',()=>{
  const action={kind:'deleteBoard',payload:{id:'board-a'}}
  const plan=buildTimiReceiptPlan([action],base,snapshot)
  const state=structuredClone(base)
  state.branches.boards[0].shared=true
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
})
test('receipt speech is authenticated, status-bound, strict and signed without calling TTS',async t=>{
  const old=globalThis.useRuntimeConfig, oldQuery=pg.Pool.prototype.query,oldEnv={...process.env}
  globalThis.useRuntimeConfig=()=>({databaseUrl:'postgresql://test:test@127.0.0.1:1/test',runtimeMode:'local',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  Object.assign(process.env,{TIMI_TTS_PROVIDER:'minimax',TIMI_MINIMAX_API_KEY:'synthetic-not-real',TIMI_MINIMAX_VOICE_ID:'fixture-voice'})
  let status='verified'
  pg.Pool.prototype.query=async function(sql,params=[]){
    if(sql.includes('SELECT plan,status,total')&&params[0]==='owner-speech'){
      return {rows:[{status,total:2,verified_count:status==='verified'?2:1,expired:false,assistant_message_id:'fixture'}]}
    }
    return {rows:[]}
  }
  const {sessionTokenFor}=await jiti.import('../server/utils/oauth.ts')
  const {verifyTimiSpeech}=await jiti.import('../server/utils/timiSpeech.ts')
  const {default:handler}=await jiti.import('../server/api/ai/receipt.post.ts')
  const app=createApp()
  app.use('/receipt',handler)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    globalThis.useRuntimeConfig=old;pg.Pool.prototype.query=oldQuery;resetDatabasePool();resetSchemaOnceCache()
    for(const key of Object.keys(process.env))if(!(key in oldEnv))delete process.env[key]
    Object.assign(process.env,oldEnv)
    await new Promise(resolve=>server.close(resolve))
  })
  const token=owner=>'Bearer '+sessionTokenFor({id:owner,email:'fixture@example.test',name:'Fixture',avatar:'',provider:'google'})
  const send=(body,owner='owner-speech')=>fetch('http://127.0.0.1:'+server.address().port+'/receipt',{method:'POST',headers:{'content-type':'application/json',...(owner?{authorization:token(owner)}:{})},body:JSON.stringify(body)})
  assert.equal((await send({requestId:'request-a',speak:true},null)).status,401)
  assert.equal((await send({requestId:'request-a',speak:'true'})).status,400)
  assert.equal((await send({requestId:'request-a',speak:true,text:'fake success'})).status,400)
  assert.equal((await send({requestId:'request-a',speak:true},'other-owner')).status,404)
  const plain=await (await send({requestId:'request-a',speak:false})).json()
  assert.equal(plain.speech,undefined)
  const spoken=await (await send({requestId:'request-a',speak:true})).json()
  assert.equal(spoken.status,'verified')
  assert.match(spoken.speech.text,/2 из 2/)
  assert.equal(verifyTimiSpeech('owner-speech',spoken.speech.text,spoken.speech.grant),true)
  assert.equal(verifyTimiSpeech('other-owner',spoken.speech.text,spoken.speech.grant),false)
  status='unverifiable'
  const partial=await (await send({requestId:'request-a',speak:true})).json()
  assert.match(partial.speech.text,/1 из 2/)
  assert.match(partial.speech.text,/не удалось проверить/)
  status='expired'
  const expired=await (await send({requestId:'request-a',speak:true})).json()
  assert.match(expired.speech.text,/Срок проверки истёк/)
})

test('continuation receipt proves new descendants and the exact selected stage edge',()=>{
  const prior=structuredClone(base)
  const branch=prior.branches.boards[0].branches[0]
  branch.milestones.push({id:'selected',name:'Selected',taskIds:[]},{id:'before',name:'First',taskIds:[]})
  const action={kind:'createBoardPlan',payload:{boardId:'board-a',sourceStageId:'selected',stages:[{title:'First',tasks:['Required']},{title:'Second',tasks:['Next'],parent:0}]}}
  const plan=buildTimiReceiptPlan([action],prior,snapshot)
  assert.equal(evaluateTimiReceipt(plan,prior).status,'pending')
  const state=structuredClone(prior), board=state.branches.boards[0]
  board.branches[0].milestones.push({id:'s1',name:'First',taskIds:['t1']},{id:'s2',name:'Second',taskIds:['t2']})
  state.tasks.tasks.push({id:'t1',title:'Required',type:'TASK_WEEK'},{id:'t2',title:'Next',type:'TASK_WEEK'})
  board.edges=[{source:'before',target:'s1'},{source:'s1',target:'s2'}]
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
  board.edges[0].source='selected'
  assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
})

test('existing branch continuation receipt requires new roots linked to exact branch, not another stage',()=>{
  const prior=structuredClone(base)
  const branch=prior.branches.boards[0].branches[0]
  branch.milestones.push({id:'s-old',name:'Existing',taskIds:[]})
  const action={kind:'createBoardPlan',payload:{boardId:'board-a',sourceBranchId:'branch-a',stages:[{title:'New root',tasks:['Required']}]}}
  const plan=buildTimiReceiptPlan([action],prior,snapshot)
  assert.equal(evaluateTimiReceipt(plan,prior).status,'pending')
  const state=structuredClone(prior), board=state.branches.boards[0]
  board.branches[0].milestones.push({id:'s-new',name:'New root',taskIds:['t-new']})
  state.tasks.tasks.push({id:'t-new',title:'Required',type:'TASK_WEEK'})
  board.edges=[{source:'s-old',target:'s-new'}]
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
  board.edges[0].source='branch-a'
  assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
})

test('anchored branch receipt cannot reuse an old matching stage with a newly linked task',()=>{
  const prior=structuredClone(base)
  const board=prior.branches.boards[0]
  board.branches[0].milestones.push({id:'s-old',name:'Existing root',taskIds:[]})
  board.edges=[{source:'branch-a',target:'s-old'}]
  const action={kind:'createBoardPlan',payload:{boardId:'board-a',sourceBranchId:'branch-a',stages:[{title:'Existing root',tasks:['Required']}]}}
  const plan=buildTimiReceiptPlan([action],prior,snapshot)
  const wrong=structuredClone(prior)
  wrong.tasks.tasks.push({id:'t-new',title:'Required',type:'TASK_WEEK'})
  wrong.branches.boards[0].branches[0].milestones[0].taskIds=['t-new']
  assert.equal(evaluateTimiReceipt(plan,wrong).status,'pending')
  const correct=structuredClone(prior)
  correct.tasks.tasks.push({id:'t-new',title:'Required',type:'TASK_WEEK'})
  correct.branches.boards[0].branches[0].milestones.push({id:'s-new',name:'Existing root',taskIds:['t-new']})
  correct.branches.boards[0].edges.push({source:'branch-a',target:'s-new'})
  assert.equal(evaluateTimiReceipt(plan,correct).status,'verified')
})

test('new stage receipt proves new linked task IDs, not matching tasks that predated authorization',()=>{
  const prior=structuredClone(base)
  const board=prior.branches.boards[0]
  board.branches[0].milestones.push({id:'selected',name:'Selected',taskIds:[]})
  const action={kind:'createMilestone',payload:{boardId:'board-a',sourceStageId:'selected',title:'New stage',tasks:['PRIVATE_TITLE']}}
  const plan=buildTimiReceiptPlan([action],prior,snapshot)
  const state=structuredClone(prior)
  const target=state.branches.boards[0]
  target.branches[0].milestones.push({id:'new-stage',name:'New stage',taskIds:['existing']})
  target.edges=[{source:'selected',target:'new-stage'}]
  assert.equal(evaluateTimiReceipt(plan,state).status,'pending')
  state.tasks.tasks.push({id:'new-task',title:'PRIVATE_TITLE',type:'TASK_WEEK'})
  target.branches[0].milestones.at(-1).taskIds=['new-task']
  assert.equal(evaluateTimiReceipt(plan,state).status,'verified')
})
