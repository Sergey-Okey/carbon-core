import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
const fixtureConfig={runtimeMode:'production',authSessionSecret:randomBytes(48).toString('hex'),
  googleClientId:'fixture-google',googleClientSecret:'fixture-google-secret',
  yandexClientId:'fixture-yandex',yandexClientSecret:'fixture-yandex-secret',
  public:{webAppUrl:'https://auth-fixture.example.invalid'}}
const root=fileURLToPath(new URL('../',import.meta.url))
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}})
function setup(t){
  const original={fetch:globalThis.fetch,config:globalThis.useRuntimeConfig,error:globalThis.createError,handler:globalThis.defineEventHandler,timeout:AbortSignal.timeout}
  Object.assign(globalThis,{useRuntimeConfig:()=>fixtureConfig,createError,defineEventHandler})
  t.after(()=>{globalThis.fetch=original.fetch;globalThis.useRuntimeConfig=original.config;globalThis.createError=original.error;globalThis.defineEventHandler=original.handler;AbortSignal.timeout=original.timeout})
  const jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  return {jiti,original}
}
test('OAuth exchange and userinfo have independent bounded signals; healthy Google/Yandex mocked profiles remain valid',async t=>{
  const {jiti,original}=setup(t),calls=[],timeouts=[]
  AbortSignal.timeout=ms=>{timeouts.push(ms);return original.timeout(ms)}
  globalThis.fetch=async (url,options)=>{
    calls.push({url:String(url),signal:options.signal})
    if(String(url).includes('/token')) return json({access_token:'synthetic-token'})
    if(String(url).includes('googleapis')) return json({sub:'fixture-google-user',email:'google@example.invalid',email_verified:true,name:'Google fixture'})
    return json({id:'fixture-yandex-user',default_email:'yandex@example.invalid',display_name:'Yandex fixture'})
  }
  const {exchangeOAuthCode}=await jiti.import('../server/utils/oauth.ts')
  const google=await exchangeOAuthCode({},'google','synthetic-code')
  const yandex=await exchangeOAuthCode({},'yandex','synthetic-code')
  assert.equal(google.email,'google@example.invalid')
  assert.equal(yandex.email,'yandex@example.invalid')
  assert.deepEqual(timeouts,[10000,10000,10000,10000])
  assert.equal(new Set(calls.map(x=>x.signal)).size,4)
  assert.ok(calls.every(call=>call.signal instanceof AbortSignal))
})
test('non-success provider status is rejected before profile JSON can be consumed; timeout signal is forwarded',async t=>{
  const {jiti}=setup(t)
  const {exchangeOAuthCode}=await jiti.import('../server/utils/oauth.ts')
  for(const provider of ['google','yandex']){
    let calls=0
    globalThis.fetch=async()=> ++calls===1?json({access_token:'synthetic-token'}):{
      ok:false,json(){throw Error('must not parse failed response')}
    }
    await assert.rejects(exchangeOAuthCode({},provider,'synthetic-code'),e=>e.statusCode===401)
  }
  AbortSignal.timeout=ms=>{
    assert.equal(ms,10000)
    const controller=new AbortController()
    queueMicrotask(()=>controller.abort(new DOMException('fixture timeout','TimeoutError')))
    return controller.signal
  }
  globalThis.fetch=(_url,{signal})=>new Promise((resolve,reject)=>{
    if(signal.aborted)reject(signal.reason)
    else signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
  })
  await assert.rejects(exchangeOAuthCode({},'google','synthetic-code'),e=>e.name==='TimeoutError')
})
test('actual loopback callback failure redirects without logging raw provider error payload',async t=>{
  const {jiti,original}=setup(t)
  const oldLog=console.error,logs=[]
  console.error=(...args)=>{logs.push(args)}
  t.after(()=>{console.error=oldLog})
  globalThis.fetch=async()=>{throw Object.assign(new Error('synthetic-sensitive-error-payload'),{details:'synthetic-provider-secret-marker'})}
  const app=createApp(),router=createRouter()
  router.get('/api/auth/:provider/callback',(await jiti.import('../server/api/auth/[provider]/callback.get.ts')).default)
  app.use(router)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const response=await original.fetch('http://127.0.0.1:'+server.address().port+'/api/auth/google/callback?code=fixture&state=state-fixture',{
    redirect:'manual',headers:{cookie:'cof_oauth_state='+encodeURIComponent('google:state-fixture::web')},
  })
  assert.equal(response.status,302)
  assert.equal(response.headers.get('location'),'/auth?oauthError=failed')
  assert.equal(logs.length,1)
  assert.equal(logs[0][0],'[auth] oauth callback failed')
  assert.deepEqual(logs[0][1],{provider:'google',statusCode:500})
  assert.doesNotMatch(JSON.stringify(logs),/synthetic-sensitive|synthetic-provider-secret/)
})
