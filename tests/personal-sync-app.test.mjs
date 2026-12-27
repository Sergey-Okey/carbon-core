import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { timiSyncFingerprintInput } from '../shared/timiSyncFingerprint.ts'
import { createPersonalSyncJournal, decidePersonalSync, isSyncFingerprint, personalSyncFingerprint } from '../shared/personalSyncPolicy.ts'

const source = await readFile(new URL('../app.vue', import.meta.url), 'utf8')
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
const compiled = ts.transpileModule(
  extract('type PersonalCloudRead =', 'function rememberCloudBaseline(') +
  extract('function getSyncErrorStatus(', '// Dedicated Timi publisher.') +
  extract('function rememberPendingPersonalDraft(', 'function autoBackupOnPageHide(') +
  '\nmodule.exports = {establishPersonalSync,pushToCloud,pollCloudSync,isPersonalBlocked,recoverPersonalSyncConflict}',
  {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}},
).outputText

const owner = 'owner-fixture'
const snapshot = title => ({
  tasks:{tasks:[{id:title,title}]},
  branches:{boards:[{id:'board',name:'Custom',branches:[],edges:[]}]},
  settings:{theme:'dark'},
})
const storage = () => {
  const values = new Map()
  return {get length(){return values.size},key:index=>[...values.keys()][index]??null,getItem:key=>values.get(key)??null,setItem:(key,val)=>values.set(key,val),removeItem:key=>values.delete(key)}
}
function cloud(initial) {
  let state = structuredClone(initial), posts = 0, available = true
  return {
    get posts(){return posts},
    get state(){return structuredClone(state)},
    set available(value){available=value},
    async fetch(_url, options) {
      if(!available)throw Object.assign(Error('offline'),{statusCode:503})
      if(options.method!=='POST'){
        assert.equal(options.query.protocol,'2')
        return {state:structuredClone(state),baseFingerprint:await personalSyncFingerprint(state)}
      }
      posts++
      // Compute current hash after all async input parsing, then commit
      // synchronously; actual SQL atomic CAS is separately tested on PG.
      const {userId,baseFingerprint,intent,...next}=options.body
      assert.equal(userId,owner)
      const current=await personalSyncFingerprint(state)
      if(current!==baseFingerprint && JSON.stringify(next)!==JSON.stringify(state))throw Object.assign(Error('conflict'),{statusCode:409})
      state=structuredClone(next)
      return {persisted:true,baseFingerprint:await personalSyncFingerprint(next)}
    },
  }
}
function app(server, initial, session=storage(), disk=storage()) {
  let local=structuredClone(initial), online=true, applyCount=0, status='local', backups=0, downloaded=0, confirmAllowed=true, sharedPaused=false, pauseCount=0, pauseFails=false, sharedStarts=0, syncAllowed=true, snapshotBuilds=0, parseCount=0, beforeVerify=async()=>{}
  const toasts=[]
  const journal=createPersonalSyncJournal(session,disk)
  const module={exports:{}}
  const context={
    module, createPersonalSyncJournal,decidePersonalSync,isSyncFingerprint,personalSyncFingerprint,timiSyncFingerprintInput,
    personalJournal:()=>journal, personalBlocked:new Set(), personalReadyOwner:undefined, personalBase:undefined,
    recoveringPersonalSync:false, lastSyncedFingerprint:'', syncBackoffUntil:0, syncInFlight:false,syncQueued:false,
    syncEndpoint:'/api/sync', backendFetch:server.fetch, getBackendFetchOptions:()=>({}),
    authStore:{currentUser:{id:owner},verifySessionIdentity:async id=>{await beforeVerify();return id===owner}},
    accessStore:{isDemo:false}, canSyncToCloud:()=>syncAllowed, timiSyncGate:{active:()=>false},
    stripDemoWorkspaceIfPresent:()=>false, buildCloudWorkspaceSnapshot:()=>{snapshotBuilds++;return structuredClone(local)},buildWorkspaceSnapshot:()=>structuredClone(local),
    workspaceFingerprint:JSON.stringify, persistWorkspaceStores:()=>{},
    sharedSync:{canTrackSharedBoards:()=>true,start:()=>{sharedStarts++},pauseForWorkspaceReplacement:()=>{
      if(pauseFails)throw Error('Shared draft storage unavailable')
      sharedPaused=true;pauseCount++;return ()=>{sharedPaused=false}
    }},
    applyCloudWorkspace: data=>{assert.equal(sharedPaused,true,'shared writes paused throughout personal replacement');applyCount++;local=structuredClone(data);return true},
    emptyWorkspaceStores:()=>{assert.equal(sharedPaused,true);local={}},rememberCloudBaseline:()=>{},
    tasksStore:{get tasks(){return local.tasks?.tasks||[]},deletedTasks:[],completedTasksHistory:[],completionLog:[]},
    calendarEventsStore:{events:[]},tagsStore:{tags:[]},rewardsStore:{rewards:[]},
    branchesStore:{get boards(){return local.branches?.boards||[]},branches:[],flushActiveBoard:()=>{}},
    syncStatus:{get state(){return{value:status}},setState:value=>{status=value}},
    navigator:{get onLine(){return online}}, mobileStartupRequired:{value:false},workspaceReady:{value:true},
    browserLog:{info:()=>{},warn:()=>{},error:()=>{}},workspaceCollapseGuard:{assess:()=>null,accept:()=>null},
    notifyWorkspaceCollapse:()=>{},syncToCloud:()=>{},useNotification:()=>({toast:value=>toasts.push(value)}),
    confirm:async()=>confirmAllowed,localStorage:{
      getItem:disk.getItem,setItem:(key,value)=>{disk.setItem(key,value);if(key.startsWith('cof-personal-conflict-backup:'))backups++}
    },
    document:{createElement:()=>({click:()=>{downloaded++}})},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:()=>{}},Blob,
    setTimeout:fn=>{fn();return 0},Date,JSON:{stringify:JSON.stringify,parse:value=>{parseCount++;return JSON.parse(value)}},
  }
  runInNewContext(compiled,context)
  return {
    ...module.exports,session,disk,journal,
    get local(){return structuredClone(local)},
    set local(value){local=structuredClone(value)},
    set online(value){online=value},
    get status(){return status},get applyCount(){return applyCount},
    get backups(){return backups},get downloaded(){return downloaded},get toasts(){return toasts},
    set confirmAllowed(value){confirmAllowed=value},
    set pauseFails(value){pauseFails=value},get pauseCount(){return pauseCount},get sharedPaused(){return sharedPaused},get sharedStarts(){return sharedStarts},set syncAllowed(value){syncAllowed=value},get snapshotBuilds(){return snapshotBuilds},get parseCount(){return parseCount},set beforeVerify(value){beforeVerify=value},
  }
}
test('real app sync functions: offline reload resumes unsent local work against the original baseline',async()=>{
  const base=snapshot('base'), dirty=snapshot('offline draft'), server=cloud(base)
  const first=app(server,base)
  assert.equal(await first.establishPersonalSync(owner),true)
  first.local=dirty
  first.online=false
  assert.equal(await first.pushToCloud(),false)
  assert.equal(server.posts,0)
  const reloaded=app(server,dirty,first.session,first.disk)
  assert.equal(await reloaded.establishPersonalSync(owner),true)
  assert.equal(reloaded.applyCount,0,'must not overwrite unsent local draft with older cloud')
  assert.equal(await reloaded.pushToCloud(),true)
  assert.deepEqual(server.state,dirty)
})
test('real app sync functions: two dirty clients conflict, retain draft, and retry only after explicit backup',async()=>{
  const base=snapshot('base'), editA=snapshot('edit A'), editB=snapshot('edit B'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  assert.equal(await A.establishPersonalSync(owner),true)
  assert.equal(await B.establishPersonalSync(owner),true)
  A.local=editA;B.local=editB
  assert.equal(await A.pushToCloud(),true)
  assert.equal(await B.pushToCloud(),false)
  assert.equal(B.isPersonalBlocked(owner),true)
  assert.deepEqual(B.local,editB)
  assert.deepEqual(server.state,editA)
  const count=server.posts
  assert.equal(await B.pushToCloud(),false)
  assert.equal(server.posts,count,'conflict must freeze ordinary background retries')
  const reloaded=app(server,editB,B.session,B.disk)
  assert.equal(await reloaded.establishPersonalSync(owner),false)
  assert.deepEqual(reloaded.local,editB)
  await reloaded.recoverPersonalSyncConflict()
  assert.equal(reloaded.backups,1)
  assert.equal(reloaded.downloaded,1)
  assert.equal(reloaded.isPersonalBlocked(owner),false)
  assert.deepEqual(reloaded.local,editA)
  assert.equal(await reloaded.pushToCloud(),true)
  assert.equal(server.posts,count,'recovery does not re-send stale edits')
})
test('real app sync functions: ambiguous first startup cannot upload dirty unknown local data',async()=>{
  const server=cloud(snapshot('remote'))
  const client=app(server,snapshot('unproven local'))
  assert.equal(await client.establishPersonalSync(owner),false)
  assert.equal(client.isPersonalBlocked(owner),true)
  assert.equal(client.applyCount,0)
  assert.equal(await client.pushToCloud(),false)
  assert.equal(server.posts,0)
})
test('account switch quarantines the previous owner data without uploading or downloading it into the new account',async()=>{
  const old=snapshot('previous account draft'), current=snapshot('new account cloud'), server=cloud(current)
  const disk=storage(), previousSession=storage()
  const previous=createPersonalSyncJournal(previousSession,disk)
  previous.acknowledge('previous-owner',{cloud:await personalSyncFingerprint(old),local:await personalSyncFingerprint(old)})
  const client=app(server,old,storage(),disk)
  assert.equal(await client.establishPersonalSync(owner),false)
  assert.equal(server.posts,0)
  assert.equal(client.isPersonalBlocked(owner),true)
  await client.recoverPersonalSyncConflict()
  assert.equal(client.downloaded,0,'must not expose previous owner backup to new account')
  assert.deepEqual(client.local,current)
  assert.deepEqual(JSON.parse(client.journal.quarantined('previous-owner')).workspace,old)
  assert.equal(client.journal.owner(),owner)
  assert.equal(client.journal.quarantined(owner),undefined)
  assert.equal(server.posts,0)
})
test('reload detects another tab overwriting local storage and retains the original unsent tab draft',async()=>{
  const base=snapshot('base'), dirty=snapshot('offline draft'), staleDisk=snapshot('other tab cache'), server=cloud(base)
  const A=app(server,base)
  assert.equal(await A.establishPersonalSync(owner),true)
  A.local=dirty;A.online=false
  await A.pushToCloud()
  const B=app(server,staleDisk,A.session,A.disk)
  assert.equal(await B.establishPersonalSync(owner),false)
  assert.deepEqual(B.journal.readDraft(owner),dirty)
  assert.equal(B.applyCount,0)
  assert.equal(server.posts,0)
  await B.recoverPersonalSyncConflict()
  assert.equal(B.downloaded,2)
  assert.deepEqual(B.local,base)
})
test('an explicit reset captures its original baseline and cannot erase a later peer edit',async()=>{
  const base=snapshot('base'), changed=snapshot('peer edit'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner);await B.establishPersonalSync(owner)
  A.journal.markReset(owner)
  A.local={}
  B.local=changed
  assert.equal(await B.pushToCloud(),true)
  assert.equal(await A.pushToCloud(),false)
  assert.equal(A.isPersonalBlocked(owner),true)
  assert.deepEqual(server.state,changed)
  assert.equal(A.journal.resetPending(owner),true)
})
test('closing a tab cannot orphan its unsent draft when another tab has replaced shared localStorage',async()=>{
  const base=snapshot('base'), dirty=snapshot('closed tab pending'), server=cloud(base)
  const A=app(server,base)
  assert.equal(await A.establishPersonalSync(owner),true)
  A.local=dirty;A.online=false
  await A.pushToCloud()
  // Simulate tab closure: new sessionStorage, shared disk contains only the acknowledged workspace.
  const reopened=app(server,base,storage(),A.disk)
  assert.equal(await reopened.establishPersonalSync(owner),false)
  assert.equal(server.posts,0)
  assert.equal(reopened.journal.archives(owner).some(entry=>JSON.parse(entry.backup).workspace.tasks.tasks[0].id==='closed tab pending'),true)
  await reopened.recoverPersonalSyncConflict()
  assert.equal(reopened.downloaded,2)
  assert.deepEqual(reopened.local,base)
  assert.equal(reopened.journal.archives(owner).length,0)
})
test('conflict UI offers reconciliation, cancellation and full storage never replace the local workspace',async()=>{
  const base=snapshot('remote'), dirty=snapshot('unsynced'), server=cloud(base)
  const underlying=storage()
  const disk={
    get length(){return underlying.length},
    key:underlying.key,getItem:underlying.getItem,removeItem:underlying.removeItem,
    setItem(key,value){
      if(key.startsWith('cof-personal-conflict-backup:') || key.includes(':recovery:')) {
        throw new DOMException('Storage is full','QuotaExceededError')
      }
      underlying.setItem(key,value)
    },
  }
  const client=app(server,dirty,storage(),disk)
  assert.equal(await client.establishPersonalSync(owner),false)
  assert.equal(client.status,'error')
  assert.match(client.toasts.at(-1).message,/Синхронизация приостановлена/)
  assert.equal(client.toasts.at(-1).action.label,'Сверить с облаком')
  client.confirmAllowed=false
  await client.recoverPersonalSyncConflict()
  assert.deepEqual(client.local,dirty)
  assert.equal(client.applyCount,0)
  client.confirmAllowed=true
  await client.recoverPersonalSyncConflict()
  assert.equal(client.isPersonalBlocked(owner),true)
  assert.equal(client.status,'error')
  assert.deepEqual(client.local,dirty)
  assert.deepEqual(server.state,base)
  assert.equal(client.applyCount,0)
  assert.equal(client.downloaded,0)
  assert.equal(server.posts,0)
})
test('personal reconciliation cannot replace workspace when shared draft preservation fails',async()=>{
  const base=snapshot('remote'), dirty=snapshot('unsynced'), server=cloud(base)
  const client=app(server,dirty)
  assert.equal(await client.establishPersonalSync(owner),false)
  client.pauseFails=true
  await client.recoverPersonalSyncConflict()
  assert.equal(client.isPersonalBlocked(owner),true)
  assert.equal(client.applyCount,0)
  assert.deepEqual(client.local,dirty)
  assert.deepEqual(server.state,base)
  assert.equal(client.sharedPaused,false)
  client.pauseFails=false
  await client.recoverPersonalSyncConflict()
  assert.deepEqual(client.local,base)
  assert.equal(client.pauseCount,1)
  assert.equal(client.sharedPaused,false)
})
test('shared synchronization starts only after the current personal workspace owner is acknowledged',async()=>{
  const cloudState=snapshot('new owner cloud'), old=snapshot('old local'), server=cloud(cloudState)
  const disk=storage()
  createPersonalSyncJournal(storage(),disk).acknowledge('old-owner',{cloud:await personalSyncFingerprint(old),local:await personalSyncFingerprint(old)})
  const client=app(server,old,storage(),disk)
  assert.equal(await client.establishPersonalSync(owner),false)
  assert.equal(client.sharedStarts,0)
  await client.recoverPersonalSyncConflict()
  assert.equal(client.journal.owner(),owner)
  assert.equal(client.sharedStarts,1)
  assert.equal(client.sharedPaused,false)
})

test('watchdog skips signed-out/local/demo sessions and clean authenticated ticks avoid parsing a workspace',async()=>{
  const base=snapshot('base'), server=cloud(base), client=app(server,base)
  client.syncAllowed=false
  assert.equal(await client.pollCloudSync(),false)
  assert.equal(client.snapshotBuilds,0)
  assert.equal(client.parseCount,0)
  client.syncAllowed=true
  assert.equal(await client.establishPersonalSync(owner),true)
  const builds=client.snapshotBuilds, parses=client.parseCount, posts=server.posts
  for(let i=0;i<5;i++)assert.equal(await client.pollCloudSync(),true)
  assert.equal(client.snapshotBuilds,builds+5,'watchdog still catches unsubscribed changes')
  assert.equal(client.parseCount,parses,'clean snapshots never need the JSON roundtrip')
  assert.equal(server.posts,posts)
  client.local={...base,settings:{theme:'light'}}
  assert.equal(await client.pollCloudSync(),true)
  assert.equal(client.parseCount,parses+1)
  assert.equal(server.posts,posts+1)
  assert.equal(server.state.settings.theme,'light')
})

test('watchdog freezes dirty bytes before async verification, preserving JSON semantics and subsequent edits',async()=>{
  const base=snapshot('base'), server=cloud(base), client=app(server,base)
  assert.equal(await client.establishPersonalSync(owner),true)
  const dirty={...snapshot('first'),settings:{theme:'light',recordedAt:new Date('2026-01-01T00:00:00Z'),missing:undefined}}
  const frozen=JSON.parse(JSON.stringify(dirty))
  const later=snapshot('later local edit')
  client.local=dirty
  let entered, release
  const verifying=new Promise(resolve=>{entered=resolve})
  const resume=new Promise(resolve=>{release=resolve})
  client.beforeVerify=async()=>{entered();await resume}
  const pending=client.pollCloudSync()
  await verifying
  client.local=later
  client.beforeVerify=async()=>{}
  release()
  assert.equal(await pending,true)
  assert.deepEqual(server.state,frozen)
  assert.equal(await client.pollCloudSync(),true)
  assert.deepEqual(server.state,later)
})
