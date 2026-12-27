import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { createJiti } from 'jiti'

const databaseUrl=process.env.COF_TEST_POSTGRES_URL

test('real PostgreSQL and HTTP: a typed, confirmed last task moves exactly to trash without other losses', {skip:!databaseUrl}, async t=>{
  const url=new URL(databaseUrl)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  assert.match(url.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const originals={fetch:globalThis.fetch,cfg:globalThis.useRuntimeConfig,handler:globalThis.defineEventHandler,error:globalThis.createError}
  const runtime={runtimeMode:'production',databaseUrl,authSessionSecret:randomBytes(48).toString('hex'),subscriptionOwnerAccountId:'',public:{webAppUrl:'http://127.0.0.1'}}
  Object.assign(globalThis,{useRuntimeConfig:()=>runtime,defineEventHandler,createError})
  Object.assign(process.env,{TIMI_AI_PROVIDER:'polza',TIMI_POLZA_API_KEY:'synthetic-deletion-fixture',AI_NATIVE_TOOLS:'0',AI_RATE_LIMIT_USER:'50',TURNSTILE_SECRET_KEY:'',NUXT_PUBLIC_TURNSTILE_SITE_KEY:''})
  delete process.env.SYNC_ALLOW_LEGACY_WRITES
  const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
  const auth=await jiti.import('../server/utils/authStorage.ts')
  const db=await jiti.import('../server/utils/database.ts')
  const {workspaceFingerprint}=await jiti.import('../server/utils/timiSyncGuard.ts')
  const {reserveTimiProposal}=await jiti.import('../server/utils/timiActionReceipt.ts')
  const router=createRouter()
  for(const [method,path,module] of [
    ['post','/api/auth/login','../server/api/auth/login.post.ts'],
    ['get','/api/sync','../server/api/sync.get.ts'],
    ['post','/api/sync','../server/api/sync.post.ts'],
    ['post','/api/ai/act','../server/api/ai/act.post.ts'],
    ['post','/api/ai/receipt','../server/api/ai/receipt.post.ts'],
  ])router[method](path,(await jiti.import(module)).default)
  const app=createApp();app.use(router)
  const server=createServer(toNodeListener(app));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{globalThis.fetch=originals.fetch;globalThis.useRuntimeConfig=originals.cfg;globalThis.defineEventHandler=originals.handler;globalThis.createError=originals.error;db.resetDatabasePool();await new Promise(resolve=>server.close(resolve))})
  const origin='http://127.0.0.1:'+server.address().port
  let action
  globalThis.fetch=async (target)=>{
    assert.equal(String(target),'https://polza.ai/api/v1/chat/completions','only mocked model destination')
    assert.ok(action)
    return Response.json({choices:[{message:{content:JSON.stringify({message:'Удаление выбранной задачи требует подтверждения.',question:null,options:[],actions:[action]})}}]})
  }
  async function call(path,cookie,body){
    const response=await originals.fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
    return {status:response.status,data:await response.json(),cookie:response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')}
  }
  async function account(){
    const email='last-task-'+randomUUID()+'@example.invalid',password='Fixture-'+randomBytes(12).toString('hex')
    const pending=await auth.createPendingRegistration(email,password,'Fixture','test-terms')
    const user=await auth.verifyEmailCode(email,pending.code)
    const login=await call('/api/auth/login','',{email,password})
    assert.equal(login.status,200);assert.ok(login.cookie)
    return {id:user.id,cookie:login.cookie}
  }
  const owner=await account(),other=await account();runtime.subscriptionOwnerAccountId=owner.id
  const task={id:'last-task',title:'Последняя задача',type:'TASK_DAY',done:false,tagIds:[],description:'Сохраняется в корзине',createdAt:Date.now()-10000,updatedAt:Date.now()-10000}
  const priorTrash={id:'prior-trash',title:'Сохранить старую корзину',type:'TASK_WEEK',done:false,deletedAt:Date.now()-1000,deletedBoardLinks:[]}
  const board={id:'personal-board',name:'Личная',branches:[],edges:[]}
  const before={tasks:{tasks:[task],deletedTasks:[priorTrash],purgedTaskIds:['historic-id'],completedTasksHistory:[{id:'history'}]},branches:{boards:[board],activeBoardId:board.id,branches:[],edges:[]},calendarEvents:{events:[]},tags:{tags:[]},settings:{theme:'dark'},user:{leaguePoints:3},rewards:{rewards:[{id:'reward'}]}}
  const snapshot=(native=false,originalTask=task)=>({accountOnly:true,activeBoard:null,activeBoardOnly:false,boards:[{id:board.id,name:board.name,role:'owner',branchNodes:[],stages:[],taskIds:[]}],tasks:[{id:originalTask.id,title:originalTask.title,type:originalTask.type,done:false,updatedAt:originalTask.updatedAt,archived:Boolean(originalTask.archivedAt),onBoard:false,boardIds:[]}],habits:[],...(native?{mobile:true}:{})})
  async function seed(state=before){
    const read=await call('/api/sync?protocol=2',owner.cookie)
    assert.equal(read.status,200)
    const result=await call('/api/sync',owner.cookie,{userId:owner.id,...state,baseFingerprint:read.data.baseFingerprint})
    assert.equal(result.status,200,JSON.stringify(result.data));assert.equal(result.data.baseFingerprint,workspaceFingerprint(state))
  }
  async function confirm(native=false,originalTask=task){
    const chatId=randomUUID();action={kind:'deleteTask',payload:{id:task.id}}
    const scope=snapshot(native,originalTask),presentation=native?'cof-native-v1':'cof-web-v1'
    const proposal=await call('/api/ai/act',owner.cookie,{text:'Удали задачу Последняя задача',snapshot:scope,chatId,requestId:randomUUID(),presentation})
    assert.equal(proposal.status,200);assert.equal(proposal.data.reply.actions.length,0);assert.ok(proposal.data.reply.question,JSON.stringify(proposal.data.reply))
    assert.equal(proposal.data.actionReceipt,undefined)
    const spoken=await call('/api/ai/act',owner.cookie,{text:'Подтверждаю действие',snapshot:scope,chatId,requestId:randomUUID(),presentation,inputMode:'voice'})
    assert.equal(spoken.status,200);assert.equal(spoken.data.actionReceipt,undefined);assert.equal(spoken.data.reply.actions.length,0)
    const requestId=randomUUID()
    const confirmed=await call('/api/ai/act',owner.cookie,{text:'Подтверждаю действие',snapshot:scope,chatId,requestId,presentation})
    assert.equal(confirmed.status,200)
    assert.deepEqual(confirmed.data.reply.actions,[action])
    assert.equal(confirmed.data.actionReceipt?.requestId,requestId)
    const repeated=await call('/api/ai/act',owner.cookie,{text:'Подтверждаю действие',snapshot:scope,chatId,requestId:randomUUID(),presentation})
    assert.equal(repeated.data.actionReceipt,undefined)
    return requestId
  }
  const push=(id,state,cookie=owner.cookie,fp=workspaceFingerprint(before))=>call('/api/sync',cookie,{userId:owner.id,...state,timiRequestId:id,timiBaseFingerprint:fp})
  const read=async()=>{const result=await call('/api/sync',owner.cookie);assert.equal(result.status,200);return result.data}
  const web={...before,tasks:{...before.tasks,tasks:[],deletedTasks:[{...task,deletedAt:Date.now(),deletedBoardLinks:[],deletedBoardId:board.id},priorTrash]}}
  const native={...before,tasks:{...before.tasks,tasks:[],deletedTasks:[{...task,deletedAt:Date.now()},priorTrash]}}
  const oldNative={...before,tasks:{...before.tasks,tasks:[],deletedTasks:[priorTrash,{...task,archivedAt:Date.now()}]}}
  await seed()
  assert.equal((await push(randomUUID(),web)).status,409)
  assert.equal((await call('/api/sync',owner.cookie,{userId:owner.id,...web})).status,426)
  const unconfirmed=randomUUID()
  assert.equal(await reserveTimiProposal(owner.id,randomUUID(),unconfirmed,[{kind:'deleteTask',payload:{id:task.id}}],snapshot(),workspaceFingerprint(before)),true)
  assert.equal((await push(unconfirmed,web)).status,409,'a receipt without consumed confirmation is not sufficient')
  assert.equal((await push(unconfirmed,{...web,confirmedSingleTaskDeletion:true})).status,409,'client-supplied marker cannot authorize deletion')
  const otherAction=randomUUID()
  assert.equal(await reserveTimiProposal(owner.id,randomUUID(),otherAction,[{kind:'updateTask',payload:{id:task.id,newTitle:'Rename'}}],snapshot(),workspaceFingerprint(before)),true)
  assert.equal((await push(otherAction,web)).status,409,'non-deletion receipt cannot authorize an empty write')
  const webId=await confirm(false)
  for(const bad of [
    oldNative,
    {...web,tasks:{...web.tasks,deletedTasks:[{...web.tasks.deletedTasks[0],deletedAt:1},priorTrash]}},
    {...web,tasks:{...web.tasks,deletedTasks:[{...web.tasks.deletedTasks[0],deletedAt:Date.now()+10*60_000},priorTrash]}},
    {...web,tasks:{...web.tasks,deletedTasks:[{...web.tasks.deletedTasks[0],deletedBoardLinks:[{boardId:'foreign'}]},priorTrash]}},
    {...web,settings:{theme:'changed'}},
    {...web,rewards:{rewards:[]}},
    {...web,branches:{...web.branches,boards:[]}},
    {...web,tasks:{...web.tasks,deletedTasks:[priorTrash]}},
    {...web,tasks:{...web.tasks,deletedTasks:[web.tasks.deletedTasks[0]]}},
    {...web,tasks:{...web.tasks,deletedTasks:[{...web.tasks.deletedTasks[0],title:'changed'},priorTrash]}},
    {...web,tasks:{...web.tasks,deletedTasks:[{...web.tasks.deletedTasks[0],deletedBoardId:'other-board'},priorTrash]}},
    {...web,tasks:{...web.tasks,purgedTaskIds:[]}},
  ])assert.equal((await push(webId,bad)).status,409)
  assert.equal((await push(webId,web,other.cookie)).status,409)
  assert.deepEqual(await read(),before)
  const result=await push(webId,web)
  assert.equal(result.status,200,JSON.stringify(result.data));assert.equal(result.data.persisted,true)
  assert.deepEqual(await read(),web)
  const receipt=await call('/api/ai/receipt',owner.cookie,{requestId:webId})
  assert.equal(receipt.data.status,'verified')
  await seed()
  const replay=await push(webId,web);assert.equal(replay.status,200);assert.equal(replay.data.alreadyApplied,true)
  assert.deepEqual(await read(),before,'identical repeat never rewrites later cloud state')
  assert.equal((await push(webId,native)).status,409)
  const nativeId=await confirm(true)
  const later={...before,settings:{theme:'newer edit'}}
  assert.equal((await call('/api/sync',owner.cookie,{userId:owner.id,...later,baseFingerprint:workspaceFingerprint(before)})).status,200)
  assert.equal((await push(nativeId,native)).status,409)
  assert.deepEqual(await read(),later)
  await seed();const freshNative=await confirm(true)
  const mobileResult=await push(freshNative,native)
  assert.equal(mobileResult.status,200,JSON.stringify(mobileResult.data));assert.equal(mobileResult.data.persisted,true)
  assert.deepEqual(await read(),native)
  assert.equal((await call('/api/ai/receipt',owner.cookie,{requestId:freshNative})).data.status,'verified')
  // Corrected native tombstone adds deletedAt, keeping the original archive
  // metadata intact instead of repurposing it as a deletion timestamp.
  const archivedTask={...task,archivedAt:Date.now()-50_000}
  const archivedState={...before,tasks:{...before.tasks,tasks:[archivedTask]}}
  await seed(archivedState)
  const archivedId=await confirm(true,archivedTask)
  const archivedTrash={...archivedState,tasks:{...archivedState.tasks,tasks:[],deletedTasks:[{...archivedTask,deletedAt:Date.now()},priorTrash]}}
  const destructiveArchive={...archivedTrash,tasks:{...archivedTrash.tasks,deletedTasks:[{...archivedTrash.tasks.deletedTasks[0],archivedAt:Date.now()},priorTrash]}}
  const archivedFingerprint=workspaceFingerprint(archivedState)
  assert.equal((await push(archivedId,destructiveArchive,owner.cookie,archivedFingerprint)).status,409)
  assert.deepEqual(await read(),archivedState)
  assert.equal((await push(archivedId,archivedTrash,owner.cookie,archivedFingerprint)).status,200)
  assert.deepEqual(await read(),archivedTrash)
  assert.equal((await call('/api/ai/receipt',owner.cookie,{requestId:archivedId})).data.status,'verified')
  // Simulate an immutable first POST queued offline for one hour. The receipt
  // has not expired, the baseline has not changed, and the task went to trash
  // at confirmation time. Only fixture receipt time is adjusted.
  await seed();const delayedId=await confirm(true)
  const receiptKey=createHash('sha256').update(delayedId).digest('hex')
  const sql=db.getDatabase()
  const shifted=await sql`UPDATE cof_ai_action_receipts SET created_at=NOW()-INTERVAL '1 hour',expires_at=NOW()+INTERVAL '23 hours' WHERE user_id=${owner.id} AND request_hash=${receiptKey} RETURNING EXTRACT(EPOCH FROM created_at)*1000 AS created_ms`
  assert.equal(shifted.length,1)
  const deletedAt=Math.round(Number(shifted[0].created_ms))
  const delayed={...before,tasks:{...before.tasks,tasks:[],deletedTasks:[{...task,deletedAt},priorTrash]}}
  const preConfirm={...delayed,tasks:{...delayed.tasks,deletedTasks:[{...delayed.tasks.deletedTasks[0],deletedAt:deletedAt-10*60_000},priorTrash]}}
  assert.equal((await push(delayedId,preConfirm)).status,409)
  assert.deepEqual(await read(),before)
  assert.equal((await push(delayedId,delayed)).status,200,'valid queued first POST after one hour')
  assert.deepEqual(await read(),delayed)
  assert.equal((await call('/api/ai/receipt',owner.cookie,{requestId:delayedId})).data.status,'verified')
})
