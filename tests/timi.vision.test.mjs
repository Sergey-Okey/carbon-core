import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
function mod(path,mocks){const slot={exports:{}};vm.runInNewContext(ts.transpile(fs.readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),{module:slot,exports:slot.exports,require:id=>mocks[id],Buffer,Number});return slot.exports}
const vision=mod('server/utils/timiVision.ts',{});
const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(24)]).toString('base64');
assert.equal(vision.timiImageMime(image),'image/png');assert.equal(vision.timiImageMime('abcd'.repeat(10)),null);assert.equal(vision.timiImageMime('data:image/png;base64,'+image),null);assert.equal(vision.timiImageMime(image.repeat(100000)),null);
const mock={
'h3':{createError:({statusCode,statusMessage})=>Object.assign(Error(statusMessage),{statusCode}),defineEventHandler:x=>x,getHeader:(e,k)=>e.len,getRequestWebStream:e=>e.body,setResponseHeader:()=>{}},
'../../utils/oauth':{readOAuthSession:e=>e.user},'../../utils/aiConfig':{readAiVisionConfig:()=>config},'../../utils/rateLimit':{enforceRateLimit:()=>{}},'../../utils/timiVision':vision,
'../../utils/subscriptionEntitlement':{requireActorSubscription:async id=>{if(!paid||id!=='fixture')throw Object.assign(Error('Subscription required'),{statusCode:403})}},
'../../utils/aiProvider':{AiProviderError:class extends Error{},requestOnce:async (c,m)=>{sent=m;return JSON.stringify({message:'На фото список задач.'})}}};
let config={model:'vision-fixture'};let sent;let paid=false;
const route=mod('server/api/ai/vision.post.ts',mock).default;
function stream(value){return new ReadableStream({start(c){c.enqueue(Buffer.from(value));c.close()}})}
(async()=>{
 await assert.rejects(()=>route({user:null}),e=>e.statusCode===401);
 const user={id:'fixture'};
 await assert.rejects(()=>route({user}),e=>e.statusCode===403);
 assert.equal(sent,undefined);paid=true;
 config=null;await assert.rejects(()=>route({user}),e=>e.statusCode===503);config={model:'vision-fixture'};
 await assert.rejects(()=>route({user,len:8e6}),e=>e.statusCode===413);
 await assert.rejects(()=>route({user,body:stream('x'.repeat(2_020_000))}),e=>e.statusCode===413);
 await assert.rejects(()=>route({user,body:stream(JSON.stringify({image:'abcd'.repeat(10)}))}),e=>e.statusCode===400);
 const out=await route({user,body:stream(JSON.stringify({image,text:'Что изображено?'}))});
 assert.equal(out.message,'На фото список задач.');
 assert.equal(sent[1].content[0].text,'Что изображено?');
 assert.equal(sent[1].content[1].image_url.url,'data:image/png;base64,'+image);
 assert.equal(JSON.stringify(out).includes(image),false);
 console.log('Photo analysis: authorization, opt-in config, streaming cap, magic bytes, model payload and no response image passed');
})().catch(e=>{console.error(e);process.exitCode=1;});