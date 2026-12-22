import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import test from 'node:test'
import { createApp, createError, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {boardManagementIntent,isBoardConfirmation,requestedTaskObject}=await jiti.import('../shared/timiWorkspaceIntent.ts')
const {authorizeWorkspaceActions,workspaceBoardIntent}=await jiti.import('../server/utils/timiWorkspaceActions.ts')
const {prepareConfirmation,bulkArchiveActions,needsActionConfirmation}=await jiti.import('../server/utils/timiConfirm.ts')
const scope={activeBoard:{id:'b',name:'Основная'},nowLocal:'2026-12-22T23:59',activeBoardOnly:false,boards:[{id:'b',name:'Основная',role:'owner',shared:false},{id:'test',name:'Тестовая',role:'owner',shared:false},{id:'shared',name:'Общая',role:'viewer',shared:true}],tasks:[{id:'t',title:'Зарядка',type:'TASK_WEEK',onBoard:true}],habits:[{id:'h',title:'Зарядка'}]}
const action=(kind,payload)=>({kind,payload})
test('board management scope and task type/horizon are precise',()=>{
  assert.equal(boardManagementIntent('Тими, создай мне новую доску «Работа»'),'create')
  assert.equal(boardManagementIntent('Переименуй доску Тестовая в Проект'),'rename')
  assert.equal(boardManagementIntent('Удали этап на доске'),null)
  assert.equal(isBoardConfirmation('Подтверждаю действие','Удали доску Тестовая','Удалить доску «Тестовая». Подтверди?'),true)
  assert.equal(requestedTaskObject('Создай привычку зарядка'),'habit')
  const rename=workspaceBoardIntent('Переименуй доску Тестовая в Проект',[])
  assert.deepEqual(authorizeWorkspaceActions('',[action('updateBoard',{id:'test',name:'Проект'})],scope,rename),[action('updateBoard',{id:'test',name:'Проект'})])
  assert.deepEqual(authorizeWorkspaceActions('',[action('updateBoard',{id:'b',name:'Проект'})],scope,rename),[])
  const del=workspaceBoardIntent('Удали доску Общая',[])
  assert.deepEqual(authorizeWorkspaceActions('',[action('deleteBoard',{id:'shared'})],scope,del),[])
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'shared'})],scope),null)
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'test'})],{...scope,activeBoardOnly:true}),null)
  const viewerScope={...scope,activeBoard:{id:'shared',name:'Общая'},readOnly:true}
  assert.ok(prepareConfirmation([action('deleteBoard',{id:'test'})],viewerScope))
  for(const kind of ['archiveTask','deleteTask','deleteTasks','deleteMilestone','resetAnalytics'])assert.equal(prepareConfirmation([action(kind,{id:'t'})],viewerScope),null,kind)
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'shared'})],viewerScope),null)
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'test'}),action('deleteBoard',{id:'b'})],viewerScope),null)
  assert.deepEqual(bulkArchiveActions(viewerScope),[])
  assert.deepEqual(authorizeWorkspaceActions('Добавь задачу на неделю зарядка',[action('createHabit',{title:'Зарядка'})],scope,null),[action('createTask',{title:'Зарядка',type:'TASK_WEEK'})])
  assert.deepEqual(authorizeWorkspaceActions('Создай привычку зарядка ежедневно',[action('createTask',{title:'Зарядка',type:'HABIT'})],scope,null),[action('createHabit',{title:'Зарядка',frequency:'daily'})])
  assert.deepEqual(authorizeWorkspaceActions('Создай привычку зарядка еженедельно',[action('createHabit',{title:'Зарядка'})],scope,null),[])
  assert.equal(authorizeWorkspaceActions('Перенеси задачу на завтра',[action('updateTask',{id:'t',type:'TASK_YEAR',dueDate:'2026-12-24'})],scope,null)[0].payload.dueDate,'2026-12-23')
  assert.deepEqual(authorizeWorkspaceActions('Отметь привычку зарядка',[action('completeTask',{id:'t'})],scope,null),[])
})
test('authenticated H3 mocked provider and DB: real board action, confirmation bound to scope and no replay',async t=>{
  const oldEnv={...process.env}, oldFetch=globalThis.fetch, oldConfig=globalThis.useRuntimeConfig, oldError=globalThis.createError, oldQuery=pg.Pool.prototype.query
  t.after(()=>{globalThis.fetch=oldFetch;globalThis.useRuntimeConfig=oldConfig;globalThis.createError=oldError;pg.Pool.prototype.query=oldQuery;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv)})
  globalThis.createError=createError;globalThis.useRuntimeConfig=()=>({databaseUrl:'postgresql://test:test@127.0.0.1:1/test',authSessionSecret:'test-fixture-not-a-production-credential-for-signing',runtimeMode:'production'})
  Object.assign(process.env,{AI_API_KEY:'fixture',AI_MODEL:'fixture',AI_BASE_URL:'https://api.openai.com/v1',AI_NATIVE_TOOLS:'0',AI_RATE_LIMIT_USER:'50',TIMI_AI_PROVIDER:''})
  let pending=null
  pg.Pool.prototype.query=async function(sql,params=[]){const q=sql.replace(/\s+/g,' ')
    if(q.includes('FROM cof_users WHERE id =')&&q.includes('public_code, created_at'))return {rows:[{id:params[0],email:'test@example.test',provider:'google',name:'Test',public_code:'123456',created_at:'2026-01-01T00:00:00Z'}]}
    if(q.includes('SELECT expires_at FROM cof_subscriptions'))return {rows:[{expires_at:new Date(Date.now()+86400000)}]}
    if(q.includes('INSERT INTO cof_ai_pending_actions'))pending={id:params[0],chat:params[1],scope:params[2],actions:JSON.parse(params[3])}
    if(q.includes('DELETE FROM cof_ai_pending_actions') && q.includes('RETURNING actions')){if(!pending||pending.id!==params[0]||pending.chat!==params[1]||pending.scope!==params[2])return {rows:[]};const actions=pending.actions;pending=null;return {rows:[{actions}]}}
    if(q.includes('DELETE FROM cof_ai_pending_actions')&&!q.includes('RETURNING actions'))pending=null
    return {rows:[]}
  }
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts');const {sessionTokenFor}=await jiti.import('../server/utils/oauth.ts');const {resetDatabasePool}=await jiti.import('../server/utils/database.ts');t.after(resetDatabasePool)
  const token=sessionTokenFor({id:'google:test',email:'test@example.test',name:'Test',avatar:'',provider:'google'})
  const app=createApp();app.use('/act',handler);const server=createServer(toNodeListener(app));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
  const queue=[action('createBoard',{name:'Работа'}),action('updateBoard',{id:'test',name:'Проект'}),action('deleteBoard',{id:'test'}),action('deleteBoard',{id:'shared'}),action('createTask',{title:'Зарядка',type:'HABIT'}),action('createHabit',{title:'Отчёт'})]
  globalThis.fetch=async (target,options)=>{assert.equal(new URL(String(target)).hostname,'api.openai.com');const result=queue.shift();assert.ok(result,'unexpected model call');return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({message:'Предлагаю указанное изменение.',actions:[result]})}}]})}
  const send=async (text,snapshot=scope)=>{const response=await oldFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({text,snapshot,chatId:'workspace-test'})});const value=await response.json();assert.equal(response.status,200,JSON.stringify(value));return value.reply}
  assert.equal((await send('Создай доску Работа')).actions[0].kind,'createBoard')
  assert.equal((await send('Переименуй доску Тестовая в Проект')).actions[0].kind,'updateBoard')
  const proposed=await send('Удали доску Тестовая');assert.equal(proposed.actions.length,0);assert.ok(proposed.question);assert.ok(pending)
  assert.equal((await send('Подтверждаю действие')).actions[0].payload.id,'test');assert.equal(pending,null)
  assert.deepEqual((await send('Подтверждаю действие')).actions,[])
  assert.deepEqual((await send('Удали доску Общая')).actions,[])
  assert.deepEqual((await send('Создай доску Работа',{...scope,activeBoardOnly:true})).actions,[])
  assert.equal((await send('Создай привычку зарядка ежедневно')).actions[0].kind,'createHabit')
  assert.equal((await send('Создай задачу отчёт на месяц')).actions[0].payload.type,'TASK_MONTH')
  assert.deepEqual((await send('Создай привычку зарядка еженедельно')).actions,[])
  const viewerScope={...scope,activeBoard:{id:'shared',name:'Общая'},readOnly:true}
  queue.push(action('deleteBoard',{id:'test'}))
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  assert.equal((await send('Подтверждаю действие',viewerScope)).actions[0].payload.id,'test')
  queue.push(action('deleteBoard',{id:'test'}))
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  pending.actions=[action('archiveTask',{id:'t'})] // tampered stored record must never pass the viewer exception
  assert.deepEqual((await send('Подтверждаю действие',viewerScope)).actions,[])
  const personalScope={...scope,activeBoard:null,activeBoardOnly:false,accountOnly:true,boards:[],activeBoardBranches:[]}
  queue.push(action('resetAnalytics',{}))
  const reset=await send('Обнули всю аналитику',personalScope)
  assert.ok(reset.question)
  assert.equal(reset.actions.length,0)
  assert.ok(pending)
  assert.deepEqual((await send('Подтверждаю действие',personalScope)).actions,[action('resetAnalytics',{})])
  assert.deepEqual((await send('Подтверждаю действие',personalScope)).actions,[])
  queue.push(action('deleteTask',{id:'h'}))
  assert.deepEqual((await send('Удали привычку Зарядка',personalScope)).actions,[action('deleteTask',{id:'h'})])
  assert.equal(queue.length,0)
})
test('account tools work without a board, keep task and habit IDs separate, and protect shared graphs', async () => {
  const {accountWorkspaceIntent,isAccountWorkspaceConfirmation}=await jiti.import('../shared/timiWorkspaceIntent.ts')
  const {executeTimiTool}=await jiti.import('../server/utils/timiTools.ts')
  const account={...scope,activeBoard:null,activeBoardOnly:false,accountOnly:true,boards:[],activeBoardBranches:[]}
  assert.equal(accountWorkspaceIntent('Удали привычку Зарядка'),'habit')
  assert.equal(accountWorkspaceIntent('Удалить привычку Зарядка'),null)
  assert.equal(accountWorkspaceIntent('Обнули всю аналитику'),'analytics')
  assert.equal(accountWorkspaceIntent('Удали задачу Зарядка на текущей доске'),null)
  assert.equal(isAccountWorkspaceConfirmation('Подтверждаю действие','Обнули всю аналитику','Подтверди эти изменения?'),true)
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTask',{id:'h'})],account,null),[action('deleteTask',{id:'h'})])
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTask',{id:'t'})],account,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTasks',{})],account,null),[])
  const habitBulk=authorizeWorkspaceActions('Удали все привычки',[action('deleteTasks',{})],account,null)
  assert.deepEqual(prepareConfirmation(habitBulk,account).actions[0].payload.ids,['h'])
  assert.deepEqual(authorizeWorkspaceActions('Обнули всю аналитику',[action('updateTask',{id:'t',newTitle:'Wrong'})],account,null),[])
  assert.ok(prepareConfirmation([action('resetAnalytics',{})],account))
  assert.equal(prepareConfirmation([action('resetAnalytics',{})],{...account,activeBoardOnly:true}),null)
  const graph={...scope,activeBoardOnly:true,activeBoardBranches:[{id:'branch',name:'Проект'}],boards:[{id:'b',name:'Основная',role:'owner',shared:false,stages:[{id:'stage',title:'Этап'}]}]}
  assert.deepEqual(authorizeWorkspaceActions('Удали ветку Проект',[action('deleteBranch',{id:'other'})],graph,null),[])
  assert.ok(prepareConfirmation([action('deleteBranch',{id:'branch'})],graph))
  assert.deepEqual(authorizeWorkspaceActions('Удали этап',[action('deleteMilestone',{id:'other'})],graph,null),[])
  assert.equal(needsActionConfirmation([action('deleteMilestone',{id:'stage'})],'Удали этап'),true)
  assert.ok(prepareConfirmation([action('deleteMilestone',{id:'stage'})],graph))
  assert.equal(needsActionConfirmation([action('deleteTask',{id:'h'})],'Удали привычку'),false)
  const transferScope={...graph,activeBoardOnly:false,boards:[...graph.boards,{id:'dest',name:'Работа',role:'owner',shared:false}]}
  const transfer=action('moveBranchToBoard',{id:'branch',targetBoardId:'dest'})
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],transferScope,null),[transfer])
  assert.ok(prepareConfirmation([transfer],transferScope))
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],{...transferScope,activeBoardOnly:true},null),[])
  const sharedDestination={...transferScope,boards:transferScope.boards.map(board=>board.id==='dest'?{...board,shared:true}:board)}
  assert.equal(prepareConfirmation([transfer],sharedDestination),null)
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],sharedDestination,null),[])
  const restoredScope={...account,deletedTasks:[{id:'trash',title:'Старое дело',type:'TASK_DAY'}],tasks:[{id:'a',title:'Архив',type:'TASK_DAY',archived:true},{id:'d',title:'Готовая',type:'TASK_DAY',done:true}]}
  assert.deepEqual(authorizeWorkspaceActions('Восстанови задачу Старое дело из корзины',[action('restoreTask',{id:'trash'})],restoredScope,null),[action('restoreTask',{id:'trash'})])
  assert.deepEqual(authorizeWorkspaceActions('Восстанови задачу Старое дело из корзины',[action('restoreTask',{id:'outside'})],restoredScope,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Верни задачу Архив из архива',[action('unarchiveTask',{id:'a'})],restoredScope,null),[action('unarchiveTask',{id:'a'})])
  assert.deepEqual(authorizeWorkspaceActions('Верни задачу Готовая в работу',[action('reopenTask',{id:'d'})],restoredScope,null),[action('reopenTask',{id:'d'})])
  const invoke=(name,args,input,snapshot)=>executeTimiTool({id:'tool-test',type:'function',function:{name,arguments:JSON.stringify(args)}},{input,snapshot,lifeProfile:[],memory:[],readOnly:false})
  assert.deepEqual((await invoke('delete_task',{task_id:'h'},'Удали привычку Зарядка',account)).action,action('deleteTask',{id:'h'}))
  assert.deepEqual((await invoke('reset_analytics',{},'Обнули всю аналитику',account)).action,action('resetAnalytics',{scope:'completion'}))
  assert.deepEqual((await invoke('move_milestone',{stage_id:'stage',branch:'branch'},'Перенеси этап',graph)).action,action('moveMilestone',{id:'stage',branch:'branch'}))
  assert.equal((await invoke('delete_task',{task_id:'outside'},'Удали задачу',account)).action,undefined)
})
