import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { createError } from 'h3'
const databaseUrl=process.env.COF_TEST_POSTGRES_URL

test('real PostgreSQL receipt: a stale local copy must not lose unrelated data; ordinary tag, deletion and exact retry work',{skip:!databaseUrl},async t=>{
  const url=new URL(databaseUrl)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname))
  assert.match(url.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const config=globalThis.useRuntimeConfig, oldError=globalThis.createError
  globalThis.createError=createError;globalThis.useRuntimeConfig=()=>({databaseUrl})
  const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
  const db=await jiti.import('../server/utils/database.ts')
  const auth=await jiti.import('../server/utils/authStorage.ts')
  // Use only the dedicated local database; initialize users by its normal path.
  await assert.rejects(auth.getAccountById('unknown-removal-fixture'),{statusCode:404})
  const {ensureAllSchemas}=await jiti.import('../server/utils/ensureSchema.ts');await ensureAllSchemas()
  const {readSyncStateStrict,writeSyncState}=await jiti.import('../server/utils/syncStorage.ts')
  const {workspaceFingerprint}=await jiti.import('../server/utils/timiSyncGuard.ts')
  const {reserveTimiProposal,readTimiReceipt}=await jiti.import('../server/utils/timiActionReceipt.ts')
  const user='removal-'+randomUUID(),sql=db.getDatabase()
  t.after(async()=>{
    await sql`DELETE FROM cof_sync_state WHERE user_id=${user}`
    await sql`DELETE FROM cof_user_backups WHERE user_id=${user}`
    await sql`DELETE FROM cof_users WHERE id=${user}`
    db.resetDatabasePool();globalThis.useRuntimeConfig=config;globalThis.createError=oldError
  })
  await sql`INSERT INTO cof_users(id,email,name,provider) VALUES (${user},${user+'@example.invalid'},'Isolated removal fixture','local')`
  const task=id=>({id,title:id,type:'TASK_DAY',done:false})
  const base={tasks:{tasks:[task('one'),task('two'),task('three')],deletedTasks:[]},calendarEvents:{events:[{id:'preserve-event'}]}}
  await sql`INSERT INTO cof_sync_state(user_id,payload) VALUES (${user},${JSON.stringify(base)}::jsonb)`
  const chat=randomUUID(),request=randomUUID(),snapshot={accountOnly:true,tasks:base.tasks.tasks,habits:[],boards:[]}
  const proposal=[{kind:'updateTask',payload:{id:'one',newTitle:'Renamed'}}]
  const fingerprint=workspaceFingerprint(base)
  assert.equal(await reserveTimiProposal(user,chat,request,proposal,snapshot,fingerprint),true)
  const send=(state,id=request,baseline=fingerprint)=>writeSyncState({userId:user,timiRequestId:id,timiBaseFingerprint:baseline,...state})
  const renamed=structuredClone(base);renamed.tasks.tasks[0].title='Renamed'
  // Simulate a normal stale client snapshot accidentally missing an unrelated task.
  const incomplete=structuredClone(renamed);incomplete.tasks.tasks.pop()
  assert.deepEqual(await send(incomplete),{persisted:false,reason:'timi-write-conflict'})
  assert.deepEqual(await readSyncStateStrict(user),base)
  assert.equal((await readTimiReceipt(user,request)).status,'pending')
  assert.equal((await sql`SELECT user_id FROM cof_user_backups WHERE user_id=${user}`).length,0,'refusal precedes backup/write')
  assert.equal((await send(renamed)).persisted,true)
  assert.equal((await readTimiReceipt(user,request)).status,'verified')
  assert.deepEqual(await readSyncStateStrict(user),renamed)
  const removeRequest=randomUUID(),deleteBase=workspaceFingerprint(renamed)
  const deleteAction=[{kind:'deleteTask',payload:{id:'two'}}]
  assert.equal(await reserveTimiProposal(user,chat,removeRequest,deleteAction,{...snapshot,tasks:renamed.tasks.tasks},deleteBase,true),true)
  const deleted=structuredClone(renamed);deleted.tasks.deletedTasks.push({...deleted.tasks.tasks.splice(1,1)[0],deletedAt:Date.now()})
  const missingEvent=structuredClone(deleted);missingEvent.calendarEvents.events=[]
  assert.deepEqual(await send(missingEvent,removeRequest,deleteBase),{persisted:false,reason:'timi-write-conflict'})
  assert.deepEqual(await readSyncStateStrict(user),renamed)
  assert.equal((await send(deleted,removeRequest,deleteBase)).persisted,true)
  assert.equal((await readTimiReceipt(user,removeRequest)).status,'verified')
  assert.deepEqual(await readSyncStateStrict(user),deleted)
  assert.equal((await send(deleted,removeRequest,deleteBase)).alreadyApplied,true)
  assert.deepEqual(await send(missingEvent,removeRequest,deleteBase),{persisted:false,reason:'timi-write-conflict'})
  assert.deepEqual(await readSyncStateStrict(user),deleted)
})
