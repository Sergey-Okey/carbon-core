import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createApp, createRouter, toNodeListener, defineEventHandler, createError } from 'h3'
import { createJiti } from 'jiti'

// Synthetic loopback HTTP only; never contact an AI provider or real workspace.
test('Timi route account claims are checked before private context access, with legacy and guest compatibility', async t => {
  const runtime = { runtimeMode:'local', databaseUrl:'', authSessionSecret:randomBytes(48).toString('hex'), public:{webAppUrl:'http://127.0.0.1'} }
  Object.assign(globalThis,{useRuntimeConfig:()=>runtime,createError,defineEventHandler})
  const root=fileURLToPath(new URL('../',import.meta.url)), jiti=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
  const oauth=await jiti.import('../server/utils/oauth.ts')
  const token=oauth.sessionTokenFor({id:'synthetic-a',email:'synthetic@example.invalid',name:'Synthetic',avatar:'',provider:'local'},0)
  const router=createRouter(), app=createApp()
  const routes=[
    ['post','/api/ai/act','act.post.ts'], ['post','/api/ai/regenerate','regenerate.post.ts'],
    ['get','/api/ai/chats','chats.get.ts'], ['get','/api/ai/chats/:id','chats/[id].get.ts'], ['delete','/api/ai/chats/:id','chats/[id].delete.ts'],
    ['get','/api/ai/progress','progress.get.ts'], ['get','/api/ai/demo-quota','demo-quota.get.ts'], ['post','/api/ai/receipt','receipt.post.ts'],
    ['get','/api/ai/vision','vision.get.ts'], ['post','/api/ai/vision','vision.post.ts'], ['get','/api/ai/voice','voice.get.ts'], ['post','/api/ai/voice','voice.post.ts'], ['post','/api/ai/speech','speech.post.ts'],
    ['get','/api/ai/attachments','attachments.get.ts'], ['post','/api/ai/attachments/init','attachments/init.post.ts'], ['post','/api/ai/attachments/analyze','attachments/analyze.post.ts'],
    ['get','/api/ai/attachments/:id','attachments/[id].get.ts'], ['patch','/api/ai/attachments/:id','attachments/[id].patch.ts'], ['delete','/api/ai/attachments/:id','attachments/[id].delete.ts'], ['post','/api/ai/attachments/:id/finalize','attachments/[id]/finalize.post.ts'],
    ['get','/api/friends','../friends/index.get.ts'],
  ]
  for(const [method,path,file] of routes) router[method](path,(await jiti.import('../server/api/ai/'+file)).default)
  app.use((await jiti.import('../server/middleware/cors.ts')).default);app.use(router)
  const server=createServer(toNodeListener(app));t.after(()=>new Promise(resolve=>server.close(resolve)))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+server.address().port
  const header='x-cof-expected-account', id='00000000-0000-4000-8000-000000000001'
  const call=(method,path,expected,auth)=>fetch(origin+path.replace(':id',id),{method:method.toUpperCase(),headers:{...(expected===undefined?{}:{[header]:expected}),...(auth?{authorization:'Bearer '+token}:{})}})
  for(const [method,path] of routes) {
    const mismatch=await call(method,path,'synthetic-b',true)
    assert.equal(mismatch.status,409,method+' '+path+' mismatched identity')
    assert.equal((await mismatch.json()).data?.reason,'account-mismatch')
    assert.equal((await call(method,path,'synthetic-a',false)).status,401,method+' '+path+' missing identity')
  }
  assert.equal((await call('get','/api/ai/chats','synthetic-a',true)).status,200)
  assert.equal((await call('get','/api/ai/chats',undefined,true)).status,200)
  assert.equal((await call('get','/api/ai/chats',undefined,false)).status,200)
  assert.equal((await call('get','/api/ai/chats','invalid identity',true)).status,400)
  assert.equal((await call('get','/api/ai/chats','synthetic-a, synthetic-a',true)).status,400)
  const old=process.env.SECURITY_ALLOWED_ORIGINS;process.env.SECURITY_ALLOWED_ORIGINS='https://fixture.invalid';t.after(()=>{if(old===undefined)delete process.env.SECURITY_ALLOWED_ORIGINS;else process.env.SECURITY_ALLOWED_ORIGINS=old})
  const preflight=path=>fetch(origin+path.replace(':id',id),{method:'OPTIONS',headers:{origin:'https://fixture.invalid','access-control-request-method':'POST','access-control-request-headers':header}})
  for(const [,path] of routes) {
    const response=await preflight(path)
    assert.equal(response.status,204,path)
    assert.ok(response.headers.get('access-control-allow-headers')?.includes(header),path)
  }
  assert.ok((await preflight('/api/ai/attachments/:id')).headers.get('access-control-allow-headers')?.includes('x-attachment-offset'))
  assert.ok(!(await preflight('/api/ai/landing')).headers.get('access-control-allow-headers')?.includes(header))
})
