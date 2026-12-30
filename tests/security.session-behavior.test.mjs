import { createHmac, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import { createJiti } from 'jiti'
import { createApp, toNodeListener, createError, defineEventHandler } from 'h3'
import { matchesSessionVersion, validSessionVersion } from '../server/utils/sessionTokenPolicy.ts'

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8')
const error = details => Object.assign(new Error(details.statusMessage), details)
const user = {id:'fixture-account',email:'fixture@example.test',name:'Fixture',avatar:'',provider:'local'}
async function load(path, modules) {
  const exports = {}
  const {outputText} = ts.transpileModule(await read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  runInNewContext(outputText, {exports, require: name=>{assert.ok(Object.hasOwn(modules,name), `unmocked import ${name}`);return modules[name]}, defineEventHandler:handler=>handler, createError:error})
  return exports
}

test('real signed bearer tokens reject expired, legacy, malformed, tampered and handoff claims', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const jiti = createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const secret = randomBytes(48).toString('hex')
  let configuredSecret = secret
  const prev = {runtime:globalThis.useRuntimeConfig,error:globalThis.createError}
  globalThis.createError=createError
  globalThis.useRuntimeConfig=()=>({authSessionSecret:configuredSecret, public:{webAppUrl:'http://127.0.0.1'}})
  t.after(()=>{globalThis.useRuntimeConfig=prev.runtime;globalThis.createError=prev.error})
  const oauth=await jiti.import('../server/utils/oauth.ts')
  const app=createApp()
  app.use('/read', defineEventHandler(event=>({id:oauth.readOAuthSession(event)?.id??null})))
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const request = async token => (await (await fetch('http://127.0.0.1:'+server.address().port+'/read',{headers:{authorization:'Bearer '+token}})).json()).id
  const issue = payload => { const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');return encoded+'.'+createHmac('sha256',secret).update(encoded).digest('base64url') }
  const now=Math.floor(Date.now()/1000)
  const valid=oauth.sessionTokenFor(user,4)
  assert.equal(await request(valid),user.id)
  assert.equal(await request(valid+'.extra'),null)
  assert.equal(await request(valid.slice(0,-2)+'xx'),null)
  assert.equal(await request(issue({...user,sv:4})),null,'legacy indefinitely valid token must not survive upgrade')
  assert.equal(await request(issue({...user,sv:4,purpose:'cof-session-v1',expiresAt:now-1})),null)
  assert.equal(await request(issue({...user,sv:'4',purpose:'cof-session-v1',expiresAt:now+60})),null)
  const handoff=oauth.createMobileHandoffToken(user,4)
  assert.equal(oauth.readMobileHandoffToken(handoff)?.sv,4)
  assert.equal(await request(handoff),null,'mobile handoff is not an API session')
  configuredSecret='replace-with-known-placeholder-long-enough-to-pass-length-only'
  assert.equal(await request(valid),null)
  assert.throws(()=>oauth.sessionTokenFor(user,4),{statusCode:503})
})

test('Google OAuth refuses unverified email before account linking; verified fixture accepted',async t=>{
  const root=fileURLToPath(new URL('../',import.meta.url)),jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const original={fetch:globalThis.fetch, cfg:globalThis.useRuntimeConfig,error:globalThis.createError}
  globalThis.createError=createError
  globalThis.useRuntimeConfig=()=>({authSessionSecret:randomBytes(48).toString('hex'),googleClientId:'fixture',googleClientSecret:'fixture-secret',public:{webAppUrl:'https://cof.example.test'}})
  let verified=false, pending=[]
  globalThis.fetch=async input=>{
    const url=new URL(String(input));pending.push(url.hostname)
    if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'synthetic'})
    assert.equal(url.hostname,'openidconnect.googleapis.com')
    return Response.json({sub:'identity-fixture',email:'fixture@example.test',email_verified:verified,name:'Fixture',picture:''})
  }
  t.after(()=>{globalThis.fetch=original.fetch;globalThis.useRuntimeConfig=original.cfg;globalThis.createError=original.error})
  const {exchangeOAuthCode}=await jiti.import('../server/utils/oauth.ts')
  await assert.rejects(()=>exchangeOAuthCode({},'google','fixture-code'),{statusCode:401})
  verified=true
  assert.equal((await exchangeOAuthCode({},'google','fixture-code')).email,'fixture@example.test')
  assert.deepEqual(pending,['oauth2.googleapis.com','openidconnect.googleapis.com','oauth2.googleapis.com','openidconnect.googleapis.com'])
})

test('OAuth exchange cannot send code to provider with untrusted production callback origin', async t=>{
  const root=fileURLToPath(new URL('../',import.meta.url)),jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const old={fetch:globalThis.fetch,cfg:globalThis.useRuntimeConfig,error:globalThis.createError,env:process.env.NODE_ENV}
  process.env.NODE_ENV='production';globalThis.createError=createError
  let appUrl='',calls=0
  globalThis.useRuntimeConfig=()=>({authSessionSecret:randomBytes(48).toString('hex'),googleClientId:'fixture',googleClientSecret:'fixture-secret',public:{webAppUrl:appUrl}})
  globalThis.fetch=async (input, options)=>{
    calls++
    const url=new URL(String(input))
    if(url.hostname==='oauth2.googleapis.com'){
      assert.equal(new URLSearchParams(options.body).get('redirect_uri'),'https://cof.example.test/api/auth/google/callback')
      return Response.json({access_token:'synthetic'})
    }
    assert.equal(url.hostname,'openidconnect.googleapis.com')
    return Response.json({sub:'identity-fixture',email:'fixture@example.test',email_verified:true,name:'Fixture',picture:''})
  }
  t.after(()=>{globalThis.fetch=old.fetch;globalThis.useRuntimeConfig=old.cfg;globalThis.createError=old.error;if(old.env===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=old.env})
  const {exchangeOAuthCode}=await jiti.import('../server/utils/oauth.ts')
  for(const unsafe of ['', 'http://cof.example.test', 'https://cof.example.test/other']){
    appUrl=unsafe
    await assert.rejects(()=>exchangeOAuthCode({},'google','fixture-code'),{statusCode:503})
  }
  assert.equal(calls,0)
  appUrl='https://cof.example.test/'
  await exchangeOAuthCode({},'google','fixture-code')
  assert.equal(calls,2)
})

test('session guard checks live version despite cache and denies on lookup outage', async ()=> {
  let actual=0, outage=false, checks=0
  const guard=await load('server/utils/sessionGuard.ts',{
    './authStorage':{getAccountSessionVersion:async()=>{checks++;if(outage)throw Error('offline');return actual}},
    './sessionTokenPolicy':{matchesSessionVersion},
  })
  assert.equal(await guard.isSessionCurrent({...user,sv:0}),true)
  actual=1
  assert.equal(await guard.isSessionCurrent({...user,sv:0},true),false)
  assert.equal(checks,2)
  let clears=0
  const middleware=(await load('server/middleware/04-session-guard.ts', {
    h3:{createError:error},'../utils/authStorage':{isAuthDatabaseConfigured:()=>true},
    '../utils/oauth':{readOAuthSession:event=>event.session??null,clearOAuthSession:()=>clears++},
    '../utils/sessionGuard':guard,
  })).default
  await assert.rejects(()=>middleware({path:'/api/auth/logout-all',method:'POST',session:{...user,sv:0}}),{statusCode:401})
  assert.equal(clears,1)
  outage=true
  await assert.rejects(()=>middleware({path:'/api/sync',method:'GET',session:{...user,sv:1}}),{statusCode:503})
  await middleware({path:'/api/auth/login',method:'POST',session:{...user,sv:1}})
  await middleware({path:'/api/ai/act',method:'POST'}) // intentional unauthenticated Timi demo
})

test('session refresh cannot elevate a stale token to the latest revocation version', async ()=> {
  let version=8, issued=[]
  const handler=(await load('server/api/auth/session.get.ts',{
    '../../utils/oauth':{readOAuthSession:()=>({...user,sv:7}),clearOAuthSession:()=>{},setOAuthSession:(_e,_u,v)=>issued.push(v)},
    '../../utils/authStorage':{getAccountById:async()=>user,getAccountSessionVersion:async()=>version,touchAccountLastLogin:async()=>{}},
    '../../utils/subscriptionStorage':{getWorkspaceAccessSnapshot:async()=>({active:true,expiresAt:''})},
    '../../utils/sessionTokenPolicy':{matchesSessionVersion},
  })).default
  await assert.rejects(()=>handler({}),{statusCode:401})
  assert.deepEqual(issued,[])
  version=7
  await handler({})
  assert.deepEqual(issued,[7])
})

test('temporary profile lookup failure must preserve the session and be retryable', async ()=> {
  // The middleware has already verified the live session version. A separate
  // account read can still fail while the database reconnects.
  let profileStatus=503, versionFails=false, cleared=0
  const issued=[]
  const handler=(await load('server/api/auth/session.get.ts',{
    '../../utils/oauth':{readOAuthSession:()=>({...user,sv:7}),clearOAuthSession:()=>cleared++,setOAuthSession:(_e,_u,v)=>issued.push(v)},
    '../../utils/authStorage':{
      getAccountById:async()=>{if(profileStatus)throw error({statusCode:profileStatus,statusMessage:'fixture profile read'});return user},
      getAccountSessionVersion:async()=>{if(versionFails)throw Error('fixture transient read');return 7},
      touchAccountLastLogin:async()=>{},
    },
    '../../utils/subscriptionStorage':{getWorkspaceAccessSnapshot:async()=>({active:true,expiresAt:''})},
    '../../utils/sessionTokenPolicy':{matchesSessionVersion},
  })).default
  await assert.rejects(()=>handler({}),{statusCode:503})
  assert.equal(cleared,0)
  assert.deepEqual(issued,[])
  profileStatus=0;versionFails=true
  await assert.rejects(()=>handler({}),{statusCode:503})
  assert.equal(cleared,0)
  assert.deepEqual(issued,[])
  versionFails=false
  assert.equal((await handler({})).user.id,user.id)
  assert.deepEqual(issued,[7])
  profileStatus=404
  assert.equal((await handler({})).user,null)
  assert.equal(cleared,1,'confirmed missing account still clears the session')
  assert.deepEqual(issued,[7])
})

test('mobile handoff exchange rejects a revoked version without issuing a bearer token', async ()=> {
  let actual=5,calls=0
  const handler=(await load('server/api/auth/mobile-oauth.post.ts',{
    h3:{readBody:async()=>({handoff:'fixture'})},
    '../../utils/authStorage':{isAuthDatabaseConfigured:()=>true,getAccountById:async()=>user,getAccountSessionVersion:async()=>actual},
    '../../utils/oauth':{readMobileHandoffToken:()=>({...user,sv:4}),sessionTokenFor:()=>{calls++;return 'fixture-session'}},
    '../../utils/rateLimit':{enforceRateLimit:()=>{}},
    '../../utils/subscriptionStorage':{getWorkspaceAccessSnapshot:async()=>({active:true,expiresAt:''})},
    '../../utils/sessionTokenPolicy':{matchesSessionVersion},
  })).default
  await assert.rejects(()=>handler({}),{statusCode:401})
  assert.equal(calls,0)
  actual=4
  assert.equal((await handler({})).session,'fixture-session')
})

test('logout-all performs compare-and-increment using presented session version', async ()=> {
  let args=[]
  const handler=(await load('server/api/auth/logout-all.post.ts',{
    h3:{createError:error},
    '../../utils/authStorage':{bumpAccountSessionVersion:async(...a)=>{args=a;return 5}},
    '../../utils/oauth':{readOAuthSession:()=>({...user,sv:4}),clearOAuthSession:()=>{}},
    '../../utils/sessionGuard':{forgetSessionVersion:()=>{}}, '../../utils/sessionTokenPolicy':{validSessionVersion},
  })).default
  assert.equal((await handler({})).sessionVersion,5)
  assert.deepEqual(args,[user.id,4])
})

test('cloud sync rejects insecure DB configuration before touching either state or caller-selected IDs; no-DB mode intact', async ()=> {
  let db=true,configured=false,reads=0,writes=0,schemaWrites=0,requestBody={userId:user.id},protocol,strictFailure=false,session=null
  const responseHeaders=[]
  const base={
    h3:{createError:error,getQuery:()=>({userId:user.id,protocol}),readBody:async()=>requestBody,setResponseHeader:(_event,name,value)=>responseHeaders.push([name,value])},
    '../utils/authStorage':{isAuthDatabaseConfigured:()=>configured},'../utils/database':{isDatabaseConfigured:()=>db},
    '../utils/oauth':{readOAuthSession:()=>session},'../utils/rateLimit':{enforceRateLimit:()=>{}},
    '../utils/syncPayload':{isValidUserId:()=>true,parseSyncPayload:body=>body},
    '../utils/timiSyncGuard':{workspaceFingerprint:()=> 'f'.repeat(64)},
    '../utils/syncStorage':{readSyncState:async()=>{reads++;return{}},readSyncStateStrict:async()=>{reads++;if(strictFailure)throw Error('offline');return{}},writeSyncState:async()=>{writes++;return{persisted:true}}},
    '../utils/ensureSchema':{ensureAllSchemas:async()=>{schemaWrites++}},'../utils/timiActionReceipt':{ensureTimiReceiptSchema:async()=>{}},
    '../utils/syncWritePolicy':{requiresSyncUpdate:body=>body.baseFingerprint===undefined&&body.timiRequestId===undefined,syncUpdateRequiredError:()=>error({statusCode:426})},
  }
  for(const name of ['get','post']) {
    const handler=(await load('server/api/sync.'+name+'.ts',base)).default
    await assert.rejects(()=>handler({}),{statusCode:503})
    configured=true
    await assert.rejects(()=>handler({}),{statusCode:401})
    configured=false
  }
  assert.equal(reads+writes,0)
  db=false
  const local=(await load('server/api/sync.get.ts',base)).default
  await local({})
  assert.equal(reads,1)
  protocol='2'
  assert.deepEqual(JSON.parse(JSON.stringify(await local({}))),{state:{},baseFingerprint:'f'.repeat(64)})
  strictFailure=true
  await assert.rejects(()=>local({}),{statusCode:503})
  // The legacy raw shape is retained, but a configured cloud outage is no
  // longer indistinguishable from an empty successful native workspace.
  db=true
  configured=true
  session={...user,sv:4}
  protocol=undefined
  await assert.rejects(()=>local({}),{statusCode:503})
  strictFailure=false
  assert.deepEqual(JSON.parse(JSON.stringify(await local({}))),{})
  const post=(await load('server/api/sync.post.ts',base)).default
  await assert.rejects(()=>post({}),{statusCode:426})
  assert.equal(schemaWrites+writes,0,'legacy protocol rejected before schema or state work')
  requestBody={userId:user.id,baseFingerprint:'f'.repeat(64)}
  await post({})
  assert.equal(schemaWrites,1)
  assert.equal(writes,1)
  assert.deepEqual(responseHeaders,Array.from({length:7},()=>['Cache-Control','private, no-store']), 'every sync GET, including errors, must disable caching')

})
