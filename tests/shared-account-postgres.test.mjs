import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { createServer, request as httpRequest } from 'node:http'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError, setHeader } from 'h3'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const url=process.env.COF_TEST_POSTGRES_URL
test('real PostgreSQL and HTTP: a stale web tab cannot read or mutate shared boards with another account cookie', {skip:!url}, async t=>{
  const parsed=new URL(url)
  assert.ok(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname),'fixture DB must be loopback')
  assert.match(parsed.pathname,/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const runtime={runtimeMode:'production',databaseUrl:url,authSessionSecret:randomBytes(48).toString('hex'),subscriptionOwnerAccountId:'',public:{webAppUrl:'http://127.0.0.1'}}
  Object.assign(globalThis,{useRuntimeConfig:()=>runtime,createError,defineEventHandler,setHeader})
  const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url))}})
  const auth=await jiti.import('../server/utils/authStorage.ts')
  const db=await jiti.import('../server/utils/database.ts')
  const boards=await jiti.import('../server/utils/boardStorage.ts')
  const previousOrigin=process.env.SECURITY_ALLOWED_ORIGINS
  const allowedOrigin='https://cof-identity-fixture.example.invalid'
  process.env.SECURITY_ALLOWED_ORIGINS=allowedOrigin
  t.after(()=>{if(previousOrigin===undefined)delete process.env.SECURITY_ALLOWED_ORIGINS;else process.env.SECURITY_ALLOWED_ORIGINS=previousOrigin})
  const router=createRouter()
  for(const [method,path,module] of [
    ['post','/api/auth/login','../server/api/auth/login.post.ts'],
    ['get','/api/boards','../server/api/boards/index.get.ts'],
    ['get','/api/boards/:id','../server/api/boards/[id].get.ts'],
    ['put','/api/boards/:id','../server/api/boards/[id].put.ts'],
    ['post','/api/boards/join','../server/api/boards/join.post.ts'],
    ['get','/api/boards/:id/live','../server/api/boards/[id]/live.get.ts'],
  ])router[method](path,(await jiti.import(module)).default)
  const app=createApp()
  app.use((await jiti.import('../server/middleware/cors.ts')).default)
  app.use(router)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{db.resetDatabasePool();await new Promise(resolve=>server.close(resolve))})
  const origin='http://127.0.0.1:'+server.address().port
  async function account(name){
    const email='shared-identity-'+randomUUID()+'@example.invalid',password='Test-'+randomBytes(16).toString('hex')
    const registration=await auth.createPendingRegistration(email,password,name,'test-terms')
    const user=await auth.verifyEmailCode(email,registration.code)
    return {user,email,password}
  }
  async function request(path,{method='GET',cookie='',expected,body,signal,webOrigin}={}){
    const response=await fetch(origin+path,{
      method,signal,
      headers:{'content-type':'application/json',...(cookie?{cookie}:{}),...(webOrigin?{origin:webOrigin}:{}),...(expected!==undefined?{'X-COF-Expected-Account':expected}:{})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
    })
    return {status:response.status,headers:response.headers,data:await response.json(),cookie:response.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')}
  }
  async function login(account){
    const result=await request('/api/auth/login',{method:'POST',body:{email:account.email,password:account.password}})
    assert.equal(result.status,200);assert.equal(result.data.user.id,account.user.id);assert.ok(result.cookie)
    return result.cookie
  }
  const A=await account('A'),B=await account('B')
  runtime.subscriptionOwnerAccountId=B.user.id
  const cookieA=await login(A),cookieB=await login(B)
  const shared=boards.normalizeBoardPayload({id:randomUUID(),name:'Original',icon:'folder-kanban',branches:[],edges:[]})
  const bOnly=boards.normalizeBoardPayload({id:randomUUID(),name:'B-only private board',icon:'folder-kanban',branches:[],edges:[]})
  await boards.createSharedBoard(A.user.id,shared)
  await boards.createSharedBoard(B.user.id,bOnly)
  const sql=db.getDatabase()
  await sql`INSERT INTO cof_shared_board_members(board_id,user_id,role,invite_status)
    VALUES (${shared.id},${B.user.id},'editor','accepted')`
  const path='/api/boards/'+shared.id
  const original=await request(path,{cookie:cookieA,expected:A.user.id})
  assert.equal(original.status,200)
  assert.equal(original.data.board.role,'owner')
  assert.ok(original.data.board.inviteCode)
  // Browser's shared cookie changed to B, but stale tab still believes it
  // is A and sends A's board snapshot. B happens to have editor rights.
  const stale=await request(path,{method:'PUT',cookie:cookieB,expected:A.user.id,webOrigin:allowedOrigin,
    body:{board:{...shared,name:'Must not write as B',revision:0}}})
  assert.equal(stale.status,409,'expected A identity cannot be used with B cookie, even when B is editor')
  assert.equal(stale.data.data.reason,'shared-account-mismatch')
  assert.equal(stale.headers.get('access-control-allow-origin'),allowedOrigin)
  assert.equal((await boards.getSharedBoardForUser(shared.id,A.user.id)).name,'Original')
  assert.equal((await request('/api/boards',{cookie:cookieB,expected:A.user.id})).status,409)
  assert.equal((await request('/api/boards/'+bOnly.id,{cookie:cookieB,expected:A.user.id})).status,409)
  assert.equal((await request(path,{cookie:cookieB,expected:''})).status,400)
  assert.equal((await request(path,{cookie:cookieB,expected:B.user.id+','+B.user.id})).status,400)
  assert.equal((await request(path,{expected:A.user.id})).status,401)
  assert.equal((await request('/api/boards?expectedUserId='+encodeURIComponent(B.user.id),{cookie:cookieB})).status,400)
  const rawDuplicate=await new Promise((resolve,reject)=>{
    const req=httpRequest(origin+path,{
      headers:['Cookie',cookieB,'X-COF-Expected-Account',B.user.id,'X-COF-Expected-Account',B.user.id],
    },res=>{res.resume();res.once('end',()=>resolve(res.statusCode))})
    req.once('error',reject);req.end()
  })
  assert.equal(rawDuplicate,400)
  const preflight=async(path,webOrigin)=>fetch(origin+path,{
    method:'OPTIONS',
    headers:{origin:webOrigin,'access-control-request-method':'PUT','access-control-request-headers':'x-cof-expected-account'},
  })
  const boardCors=await preflight('/api/boards',allowedOrigin)
  assert.equal(boardCors.status,204)
  assert.equal(boardCors.headers.get('access-control-allow-origin'),allowedOrigin)
  assert.match(boardCors.headers.get('access-control-allow-headers'),/x-cof-expected-account/)
  const aiCors=await preflight('/api/ai/act',allowedOrigin)
  assert.equal(aiCors.status,204)
  assert.match(aiCors.headers.get('access-control-allow-headers'),/x-cof-expected-account/)
  const landingCors=await preflight('/api/ai/landing',allowedOrigin)
  assert.equal(landingCors.status,204)
  assert.doesNotMatch(landingCors.headers.get('access-control-allow-headers')||'',/x-cof-expected-account/)
  const deniedCors=await preflight('/api/boards','https://untrusted-fixture.example.invalid')
  assert.equal(deniedCors.headers.get('access-control-allow-origin'),null)
  assert.doesNotMatch(deniedCors.headers.get('access-control-allow-headers')||'',/x-cof-expected-account/)

  const foreignSse=await request(path+'/live?expectedUserId='+encodeURIComponent(A.user.id),{cookie:cookieB})
  assert.equal(foreignSse.status,409)
  const conflictSse=await request(path+'/live?expectedUserId='+encodeURIComponent(A.user.id),{cookie:cookieB,expected:B.user.id})
  assert.equal(conflictSse.status,400)
  assert.equal((await request(path+'/live?expectedUserId='+encodeURIComponent(B.user.id)+'&expectedUserId='+encodeURIComponent(B.user.id),{cookie:cookieB})).status,400)
  // Matching expected identity and legacy caller without the header both
  // retain their actual role and normal write behavior.
  const matched=await request(path,{cookie:cookieB,expected:B.user.id})
  assert.equal(matched.status,200)
  assert.equal(matched.data.board.role,'editor')
  assert.equal(matched.data.board.inviteCode,undefined)
  const legacy=await request(path,{method:'PUT',cookie:cookieB,body:{board:{...shared,name:'Legacy accepted',revision:0}}})
  assert.equal(legacy.status,200)
  assert.equal(legacy.data.board.revision,1)
  const valid=await request(path,{method:'PUT',cookie:cookieB,expected:B.user.id,body:{board:{...shared,name:'Bound accepted',revision:1}}})
  assert.equal(valid.status,200)
  const controller=new AbortController()
  try {
    const live=await fetch(origin+path+'/live?expectedUserId='+encodeURIComponent(B.user.id),{headers:{cookie:cookieB},signal:controller.signal})
    assert.equal(live.status,200)
    assert.match(live.headers.get('content-type'),/text\/event-stream/)
    const reader=live.body.getReader()
    const first=await reader.read()
    assert.match(new TextDecoder().decode(first.value),/event: hello/)
    await reader.cancel()
  } finally {controller.abort()}
  const collab=await jiti.import('../server/utils/collabStorage.ts')
  const code=original.data.board.inviteCode
  // Explicit owner-assigned access cannot be upgraded by reusing a valid code.
  for(const role of ['viewer','copy']) {
    await collab.updateBoardMemberRole(A.user.id,shared.id,B.user.id,role)
    const rejoin=await request('/api/boards/join',{method:'POST',cookie:cookieB,body:{code}})
    assert.equal(rejoin.status,200)
    assert.equal(rejoin.data.board.role,role)
    assert.equal(rejoin.data.board.inviteCode,undefined)
    const denied=await request(path,{method:'PUT',cookie:cookieB,body:{board:{...shared,name:'Must not upgrade role',revision:2}}})
    assert.equal(denied.status,403)
    assert.equal((await boards.getSharedBoardForUser(shared.id,A.user.id)).name,'Bound accepted')
  }
  const rotated=await boards.regenerateInviteCode(A.user.id,shared.id)
  assert.notEqual(rotated.inviteCode,code)
  assert.equal((await request('/api/boards/join',{method:'POST',cookie:cookieB,body:{code}})).status,404)
  assert.equal((await request('/api/boards/join',{method:'POST',cookie:cookieB,body:{code:rotated.inviteCode}})).data.board.role,'copy')
  await collab.updateBoardMemberRole(A.user.id,shared.id,B.user.id,'editor')
  assert.equal((await request('/api/boards/join',{method:'POST',cookie:cookieB,body:{code:rotated.inviteCode}})).data.board.role,'editor')
  // Owner rejoin and new first-time member semantics retain their existing contract.
  assert.equal((await boards.joinSharedBoardByCode(A.user.id,rotated.inviteCode)).role,'owner')
  const C=await account('C')
  assert.equal((await boards.joinSharedBoardByCode(C.user.id,rotated.inviteCode)).role,'editor')
})
