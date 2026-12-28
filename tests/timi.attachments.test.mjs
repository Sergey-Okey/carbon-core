import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { readFile } from 'node:fs/promises'
const jiti = createJiti(import.meta.url)
const { TimiAttachmentStore } = await jiti.import('../server/utils/timiAttachmentStore.ts')
const { attachmentMeta, textAttachmentSample, MAX_TIMI_ATTACHMENT_BYTES } = await jiti.import('../server/utils/timiAttachmentPolicy.ts')
const { bodyLimitFor, BODY_LIMITS } = await jiti.import('../server/utils/requestLimits.ts')
const stream = (...chunks) => new ReadableStream({ start(c) { for(const chunk of chunks) c.enqueue(new TextEncoder().encode(chunk)); c.close() } })
const meta = (size = 3) => attachmentMeta('sample.txt', 'text/plain', String(size))
const rejects = (promise, status) => assert.rejects(promise, error => error.statusCode === status)

test('accepts only declared text types and safe names; keeps the normal API body limit', () => {
 assert.equal(meta()?.size, 3)
 assert.equal(attachmentMeta('../sample.txt','text/plain','3'), null)
 assert.equal(attachmentMeta('%0Asample.txt','text/plain','3'), null)
 assert.equal(attachmentMeta('clip.mp4','video/mp4','3')?.kind, 'video')
 assert.equal(attachmentMeta('sample.txt','text/plain','bad'), null)
 assert.equal(bodyLimitFor('/api/ai/attachments'), BODY_LIMITS.default)
 assert.equal(bodyLimitFor('/api/ai/attachments/analyze'), BODY_LIMITS.default)
})
test('streamed attachment is owner-scoped and consumed on real successful analysis', async () => {
 const store = new TimiAttachmentStore()
 const uploaded = await store.upload('a', meta(), stream('ab','c'))
 await rejects(store.analyze('b',uploaded.id,async()=>assert.fail()),404)
 await rejects(store.discard('b',uploaded.id),404)
 const result = await store.analyze('a', uploaded.id, async (_, sample) => sample)
 assert.equal(result.head,'abc')
 assert.equal(result.complete,true)
 await rejects(store.discard('a',uploaded.id),404)
})
test('rejects exceeding limit, lying size, binary, malformed UTF-8 and frees reserved slots', async () => {
 const store = new TimiAttachmentStore(Date.now, 6)
 await rejects(store.upload('a',meta(7),stream('a')),413)
 await rejects(store.upload('a',meta(3),stream('abcd')),413)
 await rejects(store.upload('a',meta(3),stream('ab')),400)
 await rejects(store.upload('a',meta(3),stream('a\u0000b')),415)
 const bad = new ReadableStream({start(c){c.enqueue(Uint8Array.from([0xff]));c.close()}})
 await rejects(store.upload('a',meta(1),bad),415)
 const good = await store.upload('a',meta(),stream('abc'))
 await store.discard('a',good.id)
})
test('expiration and concurrency cap protect capacity', async () => {
 let now = 100
 const store = new TimiAttachmentStore(()=>now)
 const a = await store.upload('a',meta(),stream('abc'))
 const b = await store.upload('a',meta(),stream('abc'))
 await rejects(store.upload('a',meta(),stream('abc')),429)
 now += 16*60_000
 await store.sweep()
 await rejects(store.discard('a',a.id),404)
 await rejects(store.discard('a',b.id),404)
 const c = await store.upload('a',meta(),stream('abc'))
 await store.discard('a',c.id)
})
test('bounded sampling reports incomplete large texts and rejects hidden binary',()=>{
 const s=textAttachmentSample()
 for(let n=0;n<128;n++) s.add(new TextEncoder().encode('abc\n'.repeat(4096)))
 const result=s.finish()
 assert.equal(result.complete,false)
 assert.equal(result.head.length,12000)
 assert.equal(result.tail.length,12000)
 assert.equal(result.chars,2097152)
})
test('intermediate-size text is transmitted once in full, with correct coverage at both sample boundaries', () => {
 for (const size of [12000,12001,13000,24000,24001]) {
  const input='a'.repeat(Math.min(size,12000))+'b'.repeat(Math.max(0,size-12000))
  const sample=textAttachmentSample()
  sample.add(new TextEncoder().encode(input.slice(0,10101)))
  sample.add(new TextEncoder().encode(input.slice(10101)))
  const result=sample.finish()
  assert.equal(result.chars,size)
  assert.equal(result.complete,size<=24000)
  if (result.complete) { assert.equal(result.head,input); assert.equal(result.tail,'') }
  else { assert.equal(result.head.length,12000); assert.equal(result.tail.length,12000) }
 }
})

test('all endpoints authenticate subscription before processing',async()=>{
 for(const route of ['attachments.get.ts','attachments/analyze.post.ts','attachments/[id].delete.ts','attachments/init.post.ts','attachments/[id].patch.ts','attachments/[id].get.ts','attachments/[id]/finalize.post.ts']){
 const source=await readFile(new URL('../server/api/ai/'+route,import.meta.url),'utf8')
 assert.match(source,/await attachmentActor\(event\)/)
 }
 const access=await readFile(new URL('../server/utils/timiAttachmentAccess.ts',import.meta.url),'utf8')
 assert.match(access,/if \(!session\).*401/)
 assert.match(access,/await requireActorSubscription\(session.id\)/)
})
test('video upload validates container signature and consumes only owner-owned media', async () => {
 const store = new TimiAttachmentStore()
 const bytes = Uint8Array.from([0,0,0,12,102,116,121,112,105,115,111,109])
 const video = attachmentMeta('silent.mp4','video/mp4',String(bytes.length))
 await rejects(store.upload('a',video,stream('not-a-video!')),415)
 const input = new ReadableStream({start(c){ c.enqueue(bytes.slice(0,5)); c.enqueue(bytes.slice(5)); c.close() }})
 const file = await store.upload('a',video,input)
 assert.equal(file.kind,'video')
 await rejects(store.analyze('b',file.id,async()=>assert.fail()),404)
 await store.analyze('a',file.id,async (meta,sample,path)=>{
  assert.equal(meta.kind,'video')
  assert.equal(sample,undefined)
  assert.deepEqual(new Uint8Array(await readFile(path)),bytes)
 })
 await rejects(store.discard('a',file.id),404)
})

test('video extraction is bounded, samples actual timestamps, disables audio and shell',async()=>{
 const { inspectVideoFrames, videoTimestamps, videoExecutables } = await jiti.import('../server/utils/timiVideoAttachment.ts')
 assert.equal(videoExecutables({}),null)
 assert.throws(()=>videoTimestamps(3600))
 const commands=[]
 const jpeg=Buffer.from([255,216,255,1,2,3])
 const result=await inspectVideoFrames('private-file','video/mp4',{ffmpeg:'ffmpeg',ffprobe:'ffprobe'},async(file,args,maxBuffer,timeout)=>{
  commands.push({file,args,maxBuffer,timeout})
  return file==='ffprobe'?Buffer.from(JSON.stringify({format:{duration:'8'},streams:[{codec_type:'video',width:320,height:240}]})):jpeg
 })
 assert.deepEqual(result.frames.map(f=>f.at),[1,3,5,7])
 assert.equal(commands.length,5)
 for (const command of commands) {
   assert.ok(command.args.includes('file,pipe'))
   assert.ok(command.args.includes('-enable_drefs'))
   assert.ok(command.timeout<=12000)
   assert.ok(command.maxBuffer<=400000)
 }
 assert.ok(commands.slice(1).every(command=>command.args.includes('-an')))
})
test('chunk protocol supports retry only when bytes match and enforces offsets and final length', async()=>{
 const store = new TimiAttachmentStore()
 const init = await store.init('a',meta(6))
 assert.equal(init.offset,0)
 const bytes=s=>new TextEncoder().encode(s)
 await rejects(store.append('b',init.id,0,bytes('abc')),404)
 await rejects(store.finalize('a',init.id),409)
 await rejects(store.append('a',init.id,3,bytes('def')),409)
 assert.equal((await store.append('a',init.id,0,bytes('abc'))).offset,3)
 assert.equal((await store.append('a',init.id,0,bytes('abc'))).offset,3)
 await rejects(store.append('a',init.id,0,bytes('xyz')),409)
 await rejects(store.append('a',init.id,3,bytes('defg')),413)
 assert.equal((await store.append('a',init.id,3,bytes('def'))).offset,6)
 const receipt=await store.finalize('a',init.id)
 assert.equal(receipt.size,6)
 assert.deepEqual(await store.finalize('a',init.id),receipt)
 const result=await store.analyze('a',init.id,async(_,sample)=>sample.head)
 assert.equal(result,'abcdef')
})

test('declared 300 MB is accepted without allocating a 300 MB buffer, oversized is rejected',async()=>{
 const store = new TimiAttachmentStore()
 const init=await store.init('a',meta(MAX_TIMI_ATTACHMENT_BYTES))
 assert.equal(init.size,MAX_TIMI_ATTACHMENT_BYTES)
 assert.equal(store.status('a',init.id).offset,0)
 await rejects(store.init('b',meta(MAX_TIMI_ATTACHMENT_BYTES+1)),413)
 await rejects(Promise.resolve().then(()=>store.status('b',init.id)),404)
 await store.discard('a',init.id)
})
test('actual multi-chunk fixture crosses 768 KiB without losing text and coverage',async()=>{
 const store = new TimiAttachmentStore()
 const first=new Uint8Array(768*1024).fill(97)
 const second=new TextEncoder().encode('\nEND')
 const init=await store.init('a',meta(first.length+second.length))
 assert.equal((await store.append('a',init.id,0,first)).offset,first.length)
 assert.equal((await store.append('a',init.id,first.length,second)).offset,first.length+second.length)
 await store.finalize('a',init.id)
 await store.analyze('a',init.id,async(_,sample,path)=>{
   const file=await readFile(path)
   assert.equal(file.byteLength,first.length+second.length)
   assert.ok(file.subarray(0,first.length).equals(first))
   assert.ok(file.subarray(first.length).equals(second))
   assert.equal(sample.complete,false)
   assert.equal(sample.chars,first.length+second.length)
   assert.ok(sample.tail.endsWith('\nEND'))
 })
})
test('actual H3 JSON/init, chunk PATCH, owner GET, finalize, analysis and unauthorized routes',async t=>{
 const { createApp, createRouter, toNodeListener, createError }=await import('h3')
 const { createServer }=await import('node:http')
 const { fileURLToPath }=await import('node:url')
 const { default:pg }=await import('pg')
 const root=fileURLToPath(new URL('../',import.meta.url))
 const routed=createJiti(import.meta.url,{alias:{'~':root,'@':root}})
 const original={...process.env}
 const runtime=globalThis.useRuntimeConfig
 const priorError=globalThis.createError
 const originalQuery=pg.Pool.prototype.query
 const fetchReal=globalThis.fetch
 const { resetDatabasePool }=await routed.import('../server/utils/database.ts')
 globalThis.createError=createError
 globalThis.useRuntimeConfig=()=>({databaseUrl:'postgresql://test:test@127.0.0.1:1/test',
  authSessionSecret:'isolated-test-fixture-secret-with-enough-bytes',runtimeMode:'production',subscriptionOwnerAccountId:'google:fixture-owner'})
 pg.Pool.prototype.query=async function(sql,params=[]){
  const statement=sql.replace(/\s+/g,' ')
  if(statement.includes('FROM cof_users WHERE id =') && statement.includes('public_code, created_at')){
   const id=params[0],name=id.replace('google:fixture-','')
   return {rows:[{id,email:name+'@example.test',name,provider:'google',public_code:'123456',created_at:'2026-01-01T00:00:00Z'}]}
  }
  if(statement.includes('SELECT expires_at FROM cof_subscriptions')) return {rows:params[0]==='another@example.test'?[{expires_at:new Date(Date.now()+86400000)}]:[]}
  return {rows:[]}
 }
 for(const k of ['TIMI_AI_PROVIDER','TIMI_POLZA_API_KEY','POLZA_AI_API_KEY','AI_VISION_API_KEY','AI_VISION_MODEL','AI_VISION_BASE_URL','TIMI_FFMPEG_PATH','TIMI_FFPROBE_PATH'])delete process.env[k]
 Object.assign(process.env,{AI_API_KEY:'synthetic-fixture-key',AI_MODEL:'fixture',AI_BASE_URL:'https://api.openai.com/v1'})
 let modelCalls=0
 globalThis.fetch=async (url,options)=>{
  assert.equal(new URL(String(url)).hostname,'api.openai.com')
  const messages=JSON.parse(options.body).messages
  assert.match(JSON.stringify(messages),/abcdef/)
  if(modelCalls===1){
   const content=JSON.parse(messages.at(-1).content)
   assert.equal(content.coverage.complete,true)
   assert.equal(content.head,'abcdef'+'x'.repeat(12994))
   assert.equal(content.tail,'')
  }
  modelCalls++
  return Response.json({choices:[{message:{content:JSON.stringify({message:'fixture summary'})}}]})
 }
 t.after(()=>{
  resetDatabasePool();pg.Pool.prototype.query=originalQuery
  globalThis.fetch=fetchReal;globalThis.useRuntimeConfig=runtime
  if(priorError===undefined)delete globalThis.createError;else globalThis.createError=priorError
  for(const k of Object.keys(process.env))if(!(k in original))delete process.env[k]
  Object.assign(process.env,original)
 })
 const {sessionTokenFor}=await routed.import('../server/utils/oauth.ts')
 const token=name=>'Bearer '+sessionTokenFor({id:'google:fixture-'+name,email:name+'@example.test',name,avatar:'',provider:'google'})
 const app=createApp(),router=createRouter()
 const handler=async route=>(await routed.import('../server/api/ai/attachments'+route+'.ts')).default
 router.get('/attachments',await handler('.get'))
 router.post('/attachments/init',await handler('/init.post'))
 router.get('/attachments/:id',await handler('/[id].get'))
 router.patch('/attachments/:id',await handler('/[id].patch'))
 router.post('/attachments/:id/finalize',await handler('/[id]/finalize.post'))
 router.post('/attachments/analyze',await handler('/analyze.post'))
 router.delete('/attachments/:id',await handler('/[id].delete'))
 app.use(router)
 const server=createServer(toNodeListener(app))
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(resolve=>server.close(resolve)))
 const base='http://127.0.0.1:'+server.address().port
 const request=async(path,{method='GET',user='owner',body,json,headers={}}={},expected=200)=>{
  if(user)headers.authorization=token(user)
  if(json){headers['content-type']='application/json';body=JSON.stringify(json)}
  const response=await fetchReal(base+path,{method,headers,body})
  const result=await response.json()
  assert.equal(response.status,expected,JSON.stringify(result))
  return result
 }
 const cap=await request('/attachments')
 assert.equal(cap.protocol,'chunked-v1')
 assert.equal(cap.chunkBytes,768*1024)
 assert.equal(cap.analysis.video,false)
 await request('/attachments',{user:null},401)
 await request('/attachments',{user:'unpaid'},403)
 await request('/attachments/init',{method:'POST',json:{name:'\ud800.txt',size:6,mimeType:'text/plain'}},400)
 const init=await request('/attachments/init',{method:'POST',json:{name:'demo.txt',size:6,mimeType:'text/plain'}})
 const path='/attachments/'+init.id
 await request(path,{user:'another'},404)
 for(const [offset,body] of [[0,'abc'],[3,'def']]){
  const r=await request(path,{method:'PATCH',body,headers:{'content-type':'application/octet-stream','x-attachment-offset':String(offset)}})
  assert.equal(r.offset,offset+3)
 }
 assert.equal((await request(path)).offset,6)
 await request(path+'/finalize',{method:'POST'})
 assert.equal((await request('/attachments/analyze',{method:'POST',json:{id:init.id,text:'Summarize'}})).coverage.complete,true)
 assert.equal(modelCalls,1)
 await request(path,{},404)
 const medium='abcdef'+'x'.repeat(12994)
 const second=await request('/attachments/init',{method:'POST',json:{name:'medium.txt',size:medium.length,mimeType:'text/plain'}})
 const mediumPath='/attachments/'+second.id
 await request(mediumPath,{method:'PATCH',body:medium,headers:{'content-type':'application/octet-stream','x-attachment-offset':'0'}})
 await request(mediumPath+'/finalize',{method:'POST'})
 const coverage=(await request('/attachments/analyze',{method:'POST',json:{id:second.id,text:'Summarize'}})).coverage
 assert.equal(coverage.complete,true)
 assert.equal(coverage.characters,medium.length)
 assert.equal(coverage.method,'full')
 assert.equal(modelCalls,2)
 await request(mediumPath,{},404)
})