import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { createServer } from 'node:http'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const url = process.env.COF_TEST_POSTGRES_URL
delete process.env.SYNC_ALLOW_LEGACY_WRITES
test('real PostgreSQL: ordinary clients never overwrite each other, exact retry and explicit reset CAS', { skip: !url }, async () => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must be a dedicated fixture')
  globalThis.createError = createError
  globalThis.useRuntimeConfig = () => ({databaseUrl:url})
  const jiti = createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url))}})
  const db = await jiti.import('../server/utils/database.ts')
  const { readSyncStateStrict, writeSyncState } = await jiti.import('../server/utils/syncStorage.ts')
  const { getAccountById } = await jiti.import('../server/utils/authStorage.ts')
  const { workspaceFingerprint } = await jiti.import('../server/utils/timiSyncGuard.ts')
  const owner = 'test-'+randomUUID(), other = 'test-'+randomUUID()
  const initial = {tasks:{tasks:[{id:'one',title:'Original'}]}, branches:{boards:[]}}
  const edit = title => ({...initial,tasks:{tasks:[{id:'one',title},{id:title,title}]}})
  const send = (state, baseFingerprint, intent='sync') => writeSyncState({userId:owner, ...state, baseFingerprint,intent})
  try {
    await assert.rejects(getAccountById(owner), error => error.statusCode === 404)
    const sql = db.getDatabase()
    await sql`INSERT INTO cof_users(id,email,name,provider)
      VALUES (${owner},${owner+'@example.invalid'},'Owner fixture','local'),
             (${other},${other+'@example.invalid'},'Other fixture','local')`
    assert.deepEqual(await readSyncStateStrict(owner), {})
    const seeded = await send(initial, workspaceFingerprint({}))
    assert.equal(seeded.persisted,true)
    assert.equal(seeded.baseFingerprint,workspaceFingerprint(initial))
    const [clientA,clientB] = await Promise.all([readSyncStateStrict(owner),readSyncStateStrict(owner)])
    const [a,b] = await Promise.all([
      send(edit('A'),workspaceFingerprint(clientA)),
      send(edit('B'),workspaceFingerprint(clientB)),
    ])
    assert.equal([a,b].filter(result=>result.persisted).length,1)
    assert.equal([a,b].find(result=>!result.persisted).reason,'personal-write-conflict')
    const winner = a.persisted ? edit('A') : edit('B')
    const winnerHash = workspaceFingerprint(winner)
    assert.deepEqual(await readSyncStateStrict(owner),winner)
    assert.equal((await send(winner,workspaceFingerprint(initial))).baseFingerprint,winnerHash)
    const subsequent = edit('later edit')
    assert.equal((await send(subsequent,winnerHash)).persisted,true)
    assert.equal((await send(winner,workspaceFingerprint(initial))).persisted,false,'late transport replay cannot overwrite newer edit')
    const subsequentHash = workspaceFingerprint(subsequent)
    assert.deepEqual(await send({},winnerHash,'reset'),{persisted:false,reason:'personal-write-conflict'})
    assert.equal((await send({},subsequentHash)).reason,'blocked-empty-overwrite')
    assert.equal((await send({},subsequentHash,'reset')).persisted,true)
    assert.deepEqual(await readSyncStateStrict(owner),{})
    // No DB caller may bypass the guard by omitting the client's baseline.
    assert.equal((await writeSyncState({userId:owner,...initial})).reason,'sync-update-required')
    assert.deepEqual(await readSyncStateStrict(owner),{})
    assert.equal((await send(initial,workspaceFingerprint({}))).persisted,true)
    assert.deepEqual(await readSyncStateStrict(owner),initial)
    assert.deepEqual(await readSyncStateStrict(other),{})
    assert.equal((await send(edit('offline resumption'),workspaceFingerprint(initial))).persisted,true)
    assert.deepEqual(await readSyncStateStrict(owner),edit('offline resumption'))
    // A deleting transaction holding the exclusive account lock must win
    // over a stale in-flight sync. Another owner's state remains untouched.
    const otherResult = await writeSyncState({userId:other,...initial,baseFingerprint:workspaceFingerprint({})})
    assert.equal(otherResult.persisted,true)
    let release, locked
    const hold=new Promise(resolve=>{release=resolve})
    const acquired=new Promise(resolve=>{locked=resolve})
    const deletion=db.withDatabaseTransaction(async tx=>{
      await tx`SELECT id FROM cof_users WHERE id=${owner} FOR UPDATE`
      locked()
      await hold
      await tx`DELETE FROM cof_sync_state WHERE user_id=${owner}`
      await tx`DELETE FROM cof_user_backups WHERE user_id=${owner}`
      await tx`DELETE FROM cof_users WHERE id=${owner}`
    })
    await acquired
    const racing=send(edit('must not resurrect'),workspaceFingerprint(edit('offline resumption')))
    await new Promise(resolve=>setTimeout(resolve,30))
    release()
    await deletion
    assert.equal((await racing).persisted,false)
    assert.deepEqual(await readSyncStateStrict(owner),{})
    assert.deepEqual(await readSyncStateStrict(other),initial)
    assert.equal((await send(initial,workspaceFingerprint({}))).reason,'account-unavailable')
    assert.equal((await writeSyncState({userId:owner,...initial})).reason,'sync-update-required')
  } finally { db.resetDatabasePool() }
})

test('real loopback HTTP + PostgreSQL: authenticated ordinary clients get CAS conflict, not silently successful overwrite', { skip: !url }, async t => {
  const parsed = new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname), 'test DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/, 'test DB must be a dedicated fixture')
  const runtime = {runtimeMode:'production',databaseUrl:url,authSessionSecret:randomBytes(48).toString('hex'),subscriptionOwnerAccountId:'',public:{webAppUrl:'http://127.0.0.1'}}
  Object.assign(globalThis,{useRuntimeConfig:()=>runtime,createError,defineEventHandler})
  const jiti = createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url))}})
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const db = await jiti.import('../server/utils/database.ts')
  const {workspaceFingerprint} = await jiti.import('../server/utils/timiSyncGuard.ts')
  const router = createRouter()
  for (const [method,path,source] of [
    ['post','/api/auth/login','../server/api/auth/login.post.ts'],
    ['post','/api/auth/mobile-login','../server/api/auth/mobile-login.post.ts'],
    ['get','/api/sync','../server/api/sync.get.ts'],
    ['post','/api/sync','../server/api/sync.post.ts'],
    ['post','/api/backup/restore','../server/api/backup/restore.post.ts'],
    ['get','/api/backup','../server/api/backup.get.ts'],
    ['post','/api/backup','../server/api/backup.post.ts'],
  ]) router[method](path,(await jiti.import(source)).default)
  const app=createApp()
  const previousAllowedOrigin=process.env.SECURITY_ALLOWED_ORIGINS
  const allowedOrigin='https://cof-backup-fixture.example.invalid'
  process.env.SECURITY_ALLOWED_ORIGINS=allowedOrigin
  t.after(()=>{if(previousAllowedOrigin===undefined)delete process.env.SECURITY_ALLOWED_ORIGINS;else process.env.SECURITY_ALLOWED_ORIGINS=previousAllowedOrigin})
  app.use((await jiti.import('../server/middleware/cors.ts')).default)
  app.use(router)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{db.resetDatabasePool();await new Promise(resolve=>server.close(resolve))})
  const origin='http://127.0.0.1:'+server.address().port
  const email='sync-fixture-'+randomUUID()+'@example.invalid',password='Test-'+randomBytes(16).toString('hex')
  const registration=await auth.createPendingRegistration(email,password,'CAS fixture','test-terms')
  const user=await auth.verifyEmailCode(email,registration.code)
  async function call(path,cookie,body,expectedAccount=user.id) {
    const response=await fetch(origin+path,{
      method:body===undefined?'GET':'POST',
      headers:{'content-type':'application/json',...(cookie?.startsWith('Bearer ')?{authorization:cookie}:cookie?{cookie,...(path.startsWith('/api/backup')&&expectedAccount!==null?{'X-COF-Expected-Account':expectedAccount}:{})}:{})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
    })
    return {status:response.status,data:await response.json(),cookie:response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')}
  }
  async function login() {
    const result=await call('/api/auth/login','',{email,password})
    assert.equal(result.status,200)
    assert.equal(result.data.user.id,user.id)
    assert.ok(result.cookie)
    return result.cookie
  }
  const cookieA=await login(),cookieB=await login()
  for (const pathname of ['/api/backup','/api/backup/restore','/api/ai/act','/api/ai/landing']) {
    const preflight=await fetch(origin+pathname,{method:'OPTIONS',headers:{origin:allowedOrigin,'access-control-request-method':'POST','access-control-request-headers':'x-cof-expected-account'}})
    assert.equal(preflight.status,204)
    const headers=preflight.headers.get('access-control-allow-headers')||''
    if(pathname.startsWith('/api/backup') || pathname === '/api/ai/act') assert.match(headers,/x-cof-expected-account/)
    else assert.doesNotMatch(headers,/x-cof-expected-account/)
  }
  const a=await call('/api/sync?protocol=2',cookieA), b=await call('/api/sync?protocol=2',cookieB)
  assert.equal(a.status,200);assert.equal(b.status,200)
  assert.deepEqual(a.data,{state:{},baseFingerprint:workspaceFingerprint({})})
  assert.deepEqual(b.data,a.data)
  const edit = title => ({tasks:{tasks:[{id:title,title}]}})
  const [sendA,sendB] = await Promise.all([
    call('/api/sync',cookieA,{userId:user.id,...edit('A'),baseFingerprint:a.data.baseFingerprint}),
    call('/api/sync',cookieB,{userId:user.id,...edit('B'),baseFingerprint:b.data.baseFingerprint}),
  ])
  assert.deepEqual([sendA.status,sendB.status].sort(),[200,409])
  const winner=sendA.status===200?edit('A'):edit('B')
  const ack=sendA.status===200?sendA:sendB
  assert.equal(ack.data.baseFingerprint,workspaceFingerprint(winner))
  const observed=await call('/api/sync?protocol=2',cookieA)
  assert.deepEqual(observed.data,{state:winner,baseFingerprint:ack.data.baseFingerprint})
  const largerBackup={tasks:{tasks:[{id:'one',title:'Fixture one'},{id:'two',title:'Fixture two'}]}}
  const olderExport='2026-12-01T00:00:00.000Z'
  const initialBackup=await call('/api/backup',cookieA,{workspace:largerBackup,exportedAt:olderExport})
  assert.equal(initialBackup.status,200)
  const laterSmaller=await call('/api/backup',cookieA,{workspace:winner,exportedAt:'2026-12-02T00:00:00.000Z'})
  assert.equal(laterSmaller.status,200)
  assert.equal(laterSmaller.data.kept,true)
  assert.equal(laterSmaller.data.exportedAt,olderExport,'retained copy, not submitted snapshot date, is acknowledged')
  assert.equal((await call('/api/backup',cookieA,undefined,null)).status,409)
  assert.equal((await call('/api/backup?metadata=1',cookieA,undefined,'different-account')).status,409)
  assert.equal((await call('/api/backup',cookieA,{workspace:winner},'different-account')).status,409)
  assert.equal((await call('/api/backup/restore',cookieA,{userId:user.id,baseFingerprint:ack.data.baseFingerprint},'different-account')).status,409)
  assert.equal((await call('/api/backup',cookieA,{userId:'different-account',workspace:winner})).status,409)
  assert.equal((await call('/api/backup?metadata=1&userId=different-account',cookieA)).status,409)
  assert.deepEqual((await call('/api/backup',cookieA)).data.workspace,largerBackup)
  // Malformed explicit imports must not fall through to latest backup or empty reset.
  for (const workspace of [null, [], {}, {unknown:{value:'fixture'}}]) {
    const malformed=await call('/api/backup/restore',cookieA,{userId:user.id,workspace,baseFingerprint:ack.data.baseFingerprint})
    assert.equal(malformed.status,400)
    assert.deepEqual((await call('/api/sync?protocol=2',cookieA)).data.state,winner)
  }
  const calendarOnly={calendarEvents:{events:[{id:'fixture-event',title:'Synthetic calendar'}]}}
  const calendarImport=await call('/api/backup/restore',cookieA,{userId:user.id,...calendarOnly,baseFingerprint:ack.data.baseFingerprint})
  assert.equal(calendarImport.status,200)
  assert.deepEqual(calendarImport.data.workspace,calendarOnly)
  const back=await call('/api/backup/restore',cookieA,{userId:user.id,workspace:winner,baseFingerprint:calendarImport.data.baseFingerprint})
  assert.equal(back.status,200)
  assert.deepEqual((await call('/api/sync?protocol=2',cookieA)).data.state,winner)
  const staleRestore=await call('/api/backup/restore',cookieB,{userId:user.id,workspace:edit('stale restore'),baseFingerprint:b.data.baseFingerprint})
  assert.equal(staleRestore.status,409)
  const legacyRead=await call('/api/sync',cookieA)
  assert.deepEqual(legacyRead.data,winner)
  const replay=await call('/api/sync',cookieB,{userId:user.id,...winner,baseFingerprint:b.data.baseFingerprint})
  assert.equal(replay.status,200)
  assert.equal(replay.data.baseFingerprint,ack.data.baseFingerprint)
  const final=await call('/api/sync?protocol=2',cookieB)
  assert.deepEqual(final.data.state,winner)
  // The old bearer auth and bare-state read remain compatible. Writes with
  // no acknowledged baseline must fail closed even when sequential.
  async function mobileLogin() {
    const result=await call('/api/auth/mobile-login','',{email,password,turnstileToken:''})
    assert.equal(result.status,200)
    assert.equal(result.data.user.id,user.id)
    assert.ok(result.data.session)
    return 'Bearer '+result.data.session
  }
  const nativeA=await mobileLogin(), nativeB=await mobileLogin()
  const oldNativeBackup=await call('/api/backup',nativeA)
  assert.equal(oldNativeBackup.status,200,'legacy signed bearer does not need browser account header')
  const raw=await call('/api/sync',nativeA)
  assert.deepEqual(raw.data,winner)
  const legacyEdit=title=>({
    userId:user.id,
    user:{leaguePoints:3,completedTasksCount:0,profile:{name:'Fixture'}},
    tasks:{tasks:[{id:title,title}]},
    branches:{boards:[{id:'board',name:'Native',branches:[]}]},
    calendarEvents:{events:[]}, rewards:{rewards:[]},tags:{tags:[]},
    ui:{activeNav:'tasks'},settings:{theme:'dark'},
  })
  const newBaseline=await call('/api/sync?protocol=2',nativeA)
  assert.equal(newBaseline.status,200)
  assert.deepEqual(newBaseline.data.state,winner)
  const newer=edit('saved newer workspace')
  const newerWrite=await call('/api/sync',nativeA,{userId:user.id,...newer,baseFingerprint:newBaseline.data.baseFingerprint})
  assert.equal(newerWrite.status,200)
  assert.equal(newerWrite.data.baseFingerprint,workspaceFingerprint(newer))
  const updateRequired = result => {
    assert.equal(result.status,426)
    assert.deepEqual(result.data.data,{reason:'sync-update-required',requiredProtocol:2})
  }
  // The other old client still has the raw state from before the v2 write.
  updateRequired(await call('/api/sync',nativeB,{userId:user.id,...raw.data}))
  updateRequired(await call('/api/sync',nativeB,{userId:user.id,intent:'reset'}))
  updateRequired(await call('/api/backup/restore',nativeB,{userId:user.id,workspace:raw.data}))
  updateRequired(await call('/api/backup/restore',nativeB,{userId:user.id,...raw.data}))
  updateRequired(await call('/api/backup/restore',nativeB,{userId:user.id}))
  assert.equal((await call('/api/sync',nativeB,{userId:'other-fixture',...raw.data})).status,409)
  assert.equal((await call('/api/backup/restore',nativeB,{userId:'other-fixture',workspace:raw.data})).status,409)
  assert.equal((await call('/api/sync',nativeB,{userId:user.id,...raw.data,baseFingerprint:'invalid'})).status,400)
  assert.deepEqual((await call('/api/sync',nativeB)).data,newer)
  assert.equal((await call('/api/sync',nativeB,{userId:user.id,...raw.data,baseFingerprint:newBaseline.data.baseFingerprint})).status,409)
  assert.deepEqual((await call('/api/sync',nativeB)).data,newer)
  const restored=await call('/api/backup/restore',nativeA,{userId:user.id,workspace:winner,baseFingerprint:newerWrite.data.baseFingerprint})
  assert.equal(restored.status,200)
  assert.deepEqual(restored.data.workspace,winner)
  assert.equal(restored.data.baseFingerprint,workspaceFingerprint(winner))
  const reset=await call('/api/sync',nativeA,{userId:user.id,intent:'reset',baseFingerprint:restored.data.baseFingerprint})
  assert.equal(reset.status,200)
  assert.equal(reset.data.baseFingerprint,workspaceFingerprint({}))
  assert.deepEqual((await call('/api/sync',nativeA)).data,{})
  const reseed=await call('/api/sync',nativeA,{userId:user.id,...newer,baseFingerprint:reset.data.baseFingerprint})
  assert.equal(reseed.status,200)
  process.env.SYNC_ALLOW_LEGACY_WRITES='true' // only exact '1' is an opt-in
  updateRequired(await call('/api/sync',nativeB,legacyEdit('still blocked')))
  // Explicit migration exception: old overlapping writes still have the
  // server-side CAS, but sequential stale packets cannot be distinguished.
  process.env.SYNC_ALLOW_LEGACY_WRITES='1'
  try {
  let releaseRow, rowLocked
  const releaseGate=new Promise(resolve=>{releaseRow=resolve})
  const lockGate=new Promise(resolve=>{rowLocked=resolve})
  const rowLock=db.withDatabaseTransaction(async tx=>{
    await tx`SELECT user_id FROM cof_sync_state WHERE user_id=${user.id} FOR UPDATE`
    rowLocked()
    await releaseGate
  })
  await lockGate
  const first=call('/api/sync',nativeA,legacyEdit('legacy-A'))
  const second=call('/api/sync',nativeB,legacyEdit('legacy-B'))
  let bothWaiting=false
  try {
    const sql=db.getDatabase()
    for(let i=0;i<100;i++){
      const rows=await sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock'
          AND query LIKE '%INSERT INTO cof_sync_state%'`
      if(Number(rows[0]?.count)>=2){bothWaiting=true;break}
      await new Promise(resolve=>setTimeout(resolve,20))
    }
  } finally {releaseRow();await rowLock}
  const [legacyA,legacyB]=await Promise.all([first,second])
  assert.equal(bothWaiting,true,'both legacy writes must use the same old row before competing')
  assert.deepEqual([legacyA.status,legacyB.status].sort(),[200,409])
  const legacyWinner=legacyA.status===200?legacyEdit('legacy-A'):legacyEdit('legacy-B')
  const {userId:_,...legacyState}=legacyWinner
  const nativeRead=await call('/api/sync',nativeA)
  assert.equal(nativeRead.status,200)
  assert.deepEqual(nativeRead.data,legacyState,'no server-side rebase of the losing legacy packet')
  } finally { delete process.env.SYNC_ALLOW_LEGACY_WRITES }
  updateRequired(await call('/api/sync',nativeA,legacyEdit('disabled again')))
  // Configured but unavailable DB must be an error in the original raw
  // protocol too. Missing fixture DB, same loopback server, never production.
  const missing=new URL(url)
  missing.pathname='/cof_test_missing_'+randomUUID().replaceAll('-','')
  runtime.databaseUrl=missing.toString()
  try {
    const unavailable=await call('/api/sync',nativeA)
    assert.equal(unavailable.status,503)
  } finally {runtime.databaseUrl=url;db.resetDatabasePool()}

})
