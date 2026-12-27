import { createECDH, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import { createPinnedPushAgent, validPushEndpoint, validPushKeys, isPublicPushAddress } from '../server/utils/pushEndpointPolicy.ts'

const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic'
const keys = ()=>{const key=createECDH('prime256v1');key.generateKeys();return {p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}}

test('push endpoint only accepts standard providers or explicitly configured exact public HTTPS origins',()=>{
  const supported=[endpoint,'https://updates.push.services.mozilla.com/wpush/v2/synthetic','https://web.push.apple.com/synthetic','https://sg2p.notify.windows.com/w/?synthetic','https://android.googleapis.com/gcm/send/synthetic']
  for(const url of supported) assert.equal(validPushEndpoint(url,''),true,url)
  for(const url of ['https://localhost/a','https://127.0.0.1/a','https://[::1]/a','https://fcm.googleapis.com.evil.example.com/a','http://fcm.googleapis.com/a','https://user:pass@fcm.googleapis.com/a','https://fcm.googleapis.com:444/a','https://fcm.googleapis.com/a#token','https://unapproved.example.com/a']) assert.equal(validPushEndpoint(url,''),false,url)
  assert.equal(validPushEndpoint('https://custom-push.example.com/path','https://custom-push.example.com'),true)
  assert.equal(validPushEndpoint('https://127.0.0.1/path','https://127.0.0.1'),false)
  assert.equal(validPushEndpoint('https://custom-push.example.com/path','https://*.example.com'),false)
})

test('push keys require actual P-256 point and 16-byte auth secret',()=>{
  const fixture=keys()
  assert.equal(validPushKeys(fixture.p256dh,fixture.auth),true)
  const bogus=Buffer.alloc(65,1);bogus[0]=4
  assert.equal(validPushKeys(bogus.toString('base64url'),fixture.auth),false)
  assert.equal(validPushKeys(fixture.p256dh,Buffer.alloc(17).toString('base64url')),false)
})

test('send-time DNS pin rejects private, loopback, mixed and rebinding destinations without contacting them',async()=>{
  for(const address of ['127.0.0.1','10.0.0.1','169.254.169.254','100.64.0.1','192.0.2.1','::1','::ffff:7f00:1','fc00::1','fe80::1','2002:7f00:1::1']) assert.equal(isPublicPushAddress(address),false,address)
  let calls=0
  await assert.rejects(()=>createPinnedPushAgent(endpoint,async()=>[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}],''),/Non-public/)
  await assert.rejects(()=>createPinnedPushAgent(endpoint,async()=>[{address:'::ffff:7f00:1',family:6}],''),/Non-public/)
  const agent=await createPinnedPushAgent(endpoint,async host=>{assert.equal(host,'fcm.googleapis.com');calls++;return [{address:'8.8.8.8',family:4},{address:'2606:4700:4700::1111',family:6}]},'')
  try {
    const lookup=agent.options.lookup
    await new Promise((resolve,reject)=>lookup('fcm.googleapis.com',{all:true},(error,rows)=>{if(error)return reject(error);assert.deepEqual(rows,[{address:'8.8.8.8',family:4},{address:'2606:4700:4700::1111',family:6}]);resolve()}))
    await new Promise((resolve,reject)=>lookup('fcm.googleapis.com',{all:false,family:4},(error,address,family)=>{if(error)return reject(error);assert.equal(address,'8.8.8.8');assert.equal(family,4);resolve()}))
    await new Promise(resolve=>lookup('foreign.example.com',{all:false},error=>{assert.ok(error);resolve()}))
    assert.equal(calls,1,'connection lookup uses exactly the checked DNS snapshot')
  } finally { agent.destroy() }
})

test('stored endpoints are revalidated on send, including legacy rows, and cleanup is owner scoped',async()=>{
  const src=await readFile(new URL('../server/utils/pushSender.ts',import.meta.url),'utf8')
  const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const sent=[], errors=[], dropped=[];let destroyed=0
  const valid=keys()
  class WebPushError extends Error{constructor(statusCode){super('fixture');this.statusCode=statusCode}}
  const modules={
    'node:crypto':await import('node:crypto'),
    'web-push':{WebPushError,setVapidDetails:()=>{},sendNotification:async(subscription,_payload,options)=>{sent.push({subscription,options});if(subscription.endpoint.includes('expired'))throw new WebPushError(410)}},
    './notificationsStorage':{listPushSubscriptions:async()=>[{endpoint:'https://legacy.example.com/x',...valid},{endpoint,...valid},{endpoint:endpoint+'-expired',...valid}],removePushSubscription:async(...a)=>dropped.push(a),markPushSent:async()=>{},markSubscriptionError:async(...a)=>errors.push(a)},
    './notificationPolicy':{pushPresentationFor:()=>({title:'fixture',body:'body',tag:'fixture'})},
    './pushEndpointPolicy':{validPushKeys,createPinnedPushAgent:async url=>{if(!validPushEndpoint(url,''))throw Error('blocked');return{destroy:()=>destroyed++}}},
  }
  const exports={}
  runInNewContext(outputText,{exports,require:name=>modules[name],Buffer,process:{env:{NUXT_PUSH_VAPID_PUBLIC_KEY:'synthetic',NUXT_PUSH_VAPID_PRIVATE_KEY:'synthetic',NUXT_PUSH_VAPID_SUBJECT:'mailto:fixture@example.test'}}})
  const result=await exports.sendPushSignal('owner-fixture',1)
  assert.equal(result.sent,1);assert.equal(result.failed,1);assert.equal(result.dropped,1)
  assert.equal(sent.length,2);assert.ok(sent.every(x=>x.options.agent));assert.equal(destroyed,2)
  assert.deepEqual(errors,[['owner-fixture','https://legacy.example.com/x']]);assert.deepEqual(dropped,[['owner-fixture',endpoint+'-expired']])
})
