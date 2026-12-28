import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),vm=require('node:vm');
function mod(path,mocks){const slot={exports:{}};vm.runInNewContext(ts.transpile(fs.readFileSync(path,'utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}),{module:slot,exports:slot.exports,require:id=>mocks[id],Buffer,Number});return slot.exports}
const vision=mod('server/utils/timiVision.ts',{});
const image=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),Buffer.alloc(24)]).toString('base64');
assert.equal(vision.timiImageMime(image),'image/png');assert.equal(vision.timiImageMime('abcd'.repeat(10)),null);assert.equal(vision.timiImageMime('data:image/png;base64,'+image),null);assert.equal(vision.timiImageMime(image.repeat(100000)),null);
const h3={createError:({statusCode,statusMessage,data})=>Object.assign(Error(statusMessage),{statusCode,data}),defineEventHandler:x=>x,getHeader:(e,k)=>k.toLowerCase()==='content-length'?e.len:e.headers?.[k.toLowerCase()],getRequestWebStream:e=>e.body,setResponseHeader:()=>{}};
const sharedBinding=mod('shared/sharedAccountBinding.ts',{});
const binding=mod('server/utils/accountMutationBinding.ts',{'h3':h3,'../../shared/sharedAccountBinding':sharedBinding});
const mock={
'h3':h3,'../../utils/accountMutationBinding':binding,
'../../utils/oauth':{readOAuthSession:e=>e.user},'../../utils/aiConfig':{readAiVisionConfig:()=>config},'../../utils/rateLimit':{enforceRateLimit:()=>{}},'../../utils/timiVision':vision,
'../../utils/subscriptionEntitlement':{requireActorSubscription:async id=>{if(!paid||id!=='fixture')throw Object.assign(Error('Subscription required'),{statusCode:403})}},
'../../utils/aiProvider':{AiProviderError:class extends Error{},requestOnce:async (c,m)=>{sent=m;return JSON.stringify({message:'На фото список задач.'})}}};
let config={model:'vision-fixture'};let sent;let paid=false;
const handler=mod('server/api/ai/vision.post.ts',mock).default;
const route=event=>handler({...event,node:{req:{rawHeaders:Object.entries(event.headers||{}).flat()}}});
function stream(value){return new ReadableStream({start(c){c.enqueue(Buffer.from(value));c.close()}})}
(async()=>{
 await assert.rejects(()=>route({user:null}),e=>e.statusCode===401);
 const user={id:'fixture'};
 const expected=sharedBinding.SHARED_EXPECTED_ACCOUNT_HEADER;
 await assert.rejects(()=>route({user:null,headers:{[expected]:'fixture'}}),e=>e.statusCode===401);
 await assert.rejects(()=>route({user,headers:{[expected]:'other-fixture'}}),e=>e.statusCode===409&&e.data?.reason==='account-mismatch');
 await assert.rejects(()=>route({user}),e=>e.statusCode===403);
 assert.equal(sent,undefined);paid=true;
 config=null;await assert.rejects(()=>route({user}),e=>e.statusCode===503);config={model:'vision-fixture'};
 await assert.rejects(()=>route({user,len:8e6}),e=>e.statusCode===413);
 await assert.rejects(()=>route({user,body:stream('x'.repeat(2_020_000))}),e=>e.statusCode===413);
 await assert.rejects(()=>route({user,body:stream(JSON.stringify({image:'abcd'.repeat(10)}))}),e=>e.statusCode===400);
 const out=await route({user,headers:{[expected]:'fixture'},body:stream(JSON.stringify({image,text:'Что изображено?'}))});
 const legacy=await route({user,body:stream(JSON.stringify({image,text:'Что изображено?'}))});
 assert.equal(legacy.message,out.message);
 assert.equal(out.message,'На фото список задач.');
 assert.equal(sent[1].content[0].text,'Что изображено?');
 assert.equal(sent[1].content[1].image_url.url,'data:image/png;base64,'+image);
 assert.equal(JSON.stringify(out).includes(image),false);
 console.log('Photo analysis: authorization, opt-in config, streaming cap, magic bytes, model payload and no response image passed');
})().catch(e=>{console.error(e);process.exitCode=1;});