import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {workspaceFingerprint,writeGuardedTimiSync}=await jiti.import('../server/utils/timiSyncGuard.ts')
const {parseSyncPayload}=await jiti.import('../server/utils/syncPayload.ts')
const {timiSyncFingerprintInput}=await jiti.import('../shared/timiSyncFingerprint.ts')
const {timiTouchesSharedWorkspace,verifyTimiWorkspaceBatch}=await jiti.import('../server/utils/timiAuthority.ts')
const userId='owner-1234', requestId='request-a'
const hash=value=>createHash('sha256').update(value).digest('hex')
const initial={tasks:{tasks:[{id:'one',title:'Original',type:'TASK_DAY'}]},branches:{boards:[{id:'b',name:'Board',branches:[]}]}}
const changed={...initial,tasks:{tasks:[{id:'one',title:'Changed',type:'TASK_DAY'}]}}
const external={...initial,tasks:{tasks:[{id:'one',title:'Concurrent',type:'TASK_DAY'}]}}
function fixture({race=false,expired=false,baseline=workspaceFingerprint(initial)}={}){
 let state=structuredClone(initial),writes=0,attempts=0
 const receipts=new Map([[userId+':'+hash(requestId),{plan:{syncBaseline:baseline},status:'pending',expired}]])
 async function sql(parts,...args){
   const q=parts.join('?')
   if(q.includes('SELECT plan,status')) {
     const item=receipts.get(args[0]+':'+args[1])
     return item?[structuredClone(item)]:[]
   }
   if(q.includes('locked_receipt AS')) {
     attempts++
     // emulate a concurrent independent writer after the optimistic read;
     // the SQL equality predicate must refuse the stale incoming packet.
     if(race)state=structuredClone(external)
     const [activeOwner,owner,key,expected,receiptPlan,json,prior,digest,finalKey]=args
     assert.equal(activeOwner,owner)
     assert.match(q,/FOR KEY SHARE/)
     const item=receipts.get(owner+':'+key)
     assert.equal(key,finalKey)
     assert.match(q,/FOR UPDATE/)
     assert.match(q,/WHERE cof_sync_state.payload=/)
     if(!item||item.status!=='pending'||item.expired||item.plan.syncApplied||item.plan.syncBaseline!==expected||
       workspaceFingerprint(JSON.parse(receiptPlan))!==workspaceFingerprint(item.plan)||
       workspaceFingerprint(JSON.parse(prior))!==workspaceFingerprint(state))return []
     state=JSON.parse(json);item.plan.syncApplied=digest;writes++
     return [{request_hash:key}]
   }
   throw Error('unexpected SQL '+q)
 }
 const backup=async()=>({persisted:true})
 return {sql,backup,receipts,get state(){return state},set state(v){state=v},get writes(){return writes},get attempts(){return attempts}}
}
const apply=(fixture,previous=initial,incoming=changed,owner=userId,id=requestId)=>writeGuardedTimiSync(fixture.sql,owner,id,workspaceFingerprint(initial),previous,JSON.stringify(incoming),fixture.backup)
test('fingerprint canonicalizes JSONB object order but preserves array order',()=>{
 assert.equal(workspaceFingerprint({b:2,a:1}),workspaceFingerprint({a:1,b:2}))
 assert.notEqual(workspaceFingerprint([1,2]),workspaceFingerprint([2,1]))
 assert.equal(hash(timiSyncFingerprintInput({userId,intent:'sync',focus:{ignored:true},...initial})),workspaceFingerprint(initial))
 const timiBaseFingerprint=workspaceFingerprint(initial)
 assert.deepEqual(parseSyncPayload({userId,timiRequestId:requestId,timiBaseFingerprint,tasks:{}}),{userId,timiRequestId:requestId,timiBaseFingerprint,tasks:{}})
 assert.throws(()=>parseSyncPayload({userId,timiRequestId:'bad id'}))
 assert.throws(()=>parseSyncPayload({userId,timiRequestId:requestId}))
 assert.throws(()=>parseSyncPayload({userId,timiRequestId:requestId,timiBaseFingerprint,intent:'reset'}))
})
test('guarded CAS denies stale, missing, expired and foreign receipts without writing',async()=>{
 const earlyStale=fixture()
 assert.equal((await writeGuardedTimiSync(earlyStale.sql,userId,requestId,workspaceFingerprint(external),initial,JSON.stringify(changed),earlyStale.backup)).persisted,false)
 assert.equal(earlyStale.attempts,0)
 const stale=fixture({baseline:workspaceFingerprint(external)})
 assert.deepEqual(await apply(stale),{persisted:false,reason:'timi-write-conflict'})
 assert.equal(stale.attempts,0)
 const expired=fixture({expired:true})
 assert.equal((await apply(expired)).persisted,false)
 assert.equal((await apply(fixture(),initial,changed,'owner-other')).persisted,false)
 assert.equal((await apply(fixture(),initial,changed,userId,'missing')).persisted,false)
})
test('parallel writer between receipt validation and atomic CAS is preserved; no retry on fresh state',async()=>{
 const f=fixture({race:true})
 assert.deepEqual(await apply(f),{persisted:false,reason:'timi-write-conflict'})
 assert.deepEqual(f.state,external)
 assert.equal(f.writes,0)
 assert.equal(f.attempts,1)
})
test('same request and exact body retries are idempotent and preserve later updates',async()=>{
 const f=fixture()
 assert.deepEqual(await apply(f),{persisted:true,mode:'database',timiRequestId:requestId})
 f.state=external
 assert.deepEqual(await apply(f,external),{persisted:true,mode:'database',timiRequestId:requestId,alreadyApplied:true})
 assert.deepEqual(f.state,external)
 assert.equal(f.writes,1)
 assert.equal((await apply(f,external,initial)).persisted,false)
})
test('guarded Timi scope refuses all shared roles, even when legacy authorization allows editor/owner',()=>{
 for(const role of ['owner','editor','viewer','copy']){
  const shared=[{id:'shared',role,branches:[{id:'branch',directTaskIds:['one'],milestones:[]}],tasks:[{id:'one',title:'Original',type:'TASK_DAY'}]}]
  const action={kind:'updateTask',payload:{id:'one',boardId:'shared',newTitle:'Renamed'}}
  const snapshot={activeBoard:{id:'shared',name:'Shared'},boards:[{id:'shared',name:'Shared',shared:true,role}],tasks:[{id:'one',title:'Original',type:'TASK_DAY',boardIds:['shared']}]}
  assert.equal(timiTouchesSharedWorkspace([action],initial,shared,snapshot),true)
  assert.equal(verifyTimiWorkspaceBatch([action],snapshot,{state:initial,shared}),role==='owner'||role==='editor')
 }
 assert.equal(timiTouchesSharedWorkspace([{kind:'updateTask',payload:{id:'one',newTitle:'Renamed'}}],initial,[],null),false)
})
