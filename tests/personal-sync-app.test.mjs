import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { createTimiSyncGate } from '../shared/timiSyncGuard.ts'
import { timiSyncFingerprintInput } from '../shared/timiSyncFingerprint.ts'
import { mergePersonalWorkspace, samePersonalWorkspace } from '../shared/personalSyncMerge.ts'
import { createPersonalSyncJournal, personalRecoveryKeys, decidePersonalSync, equivalentLegacyWorkspace, isSyncFingerprint, personalSyncFingerprint } from '../shared/personalSyncPolicy.ts'

const source = await readFile(new URL('../app.vue', import.meta.url), 'utf8')
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
const compiled = ts.transpileModule(
  extract('type PersonalCloudRead =', 'function rememberCloudBaseline(') +
  extract('function getSyncErrorStatus(', '// Dedicated Timi publisher.') +
  extract('function rememberPendingPersonalDraft(', 'function autoBackupOnPageHide(') +
  extract('async function captureTimiBaseline(', 'async function publishTimiWorkspace(') +
  extract('async function recoverTimiSyncConflict(', 'const unregisterTimiPublisher') +
  '\nmodule.exports = {establishPersonalSync,pushToCloud,pollCloudSync,isPersonalBlocked,captureTimiBaseline}',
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
  let state = structuredClone(initial), posts = 0, gets = 0, available = true, beforeRead = async () => {}
  return {
    get posts(){return posts},
    get gets(){return gets},
    get state(){return structuredClone(state)},
    set available(value){available=value},
    set beforeRead(value){beforeRead=value},
    async fetch(_url, options) {
      if(!available)throw Object.assign(Error('offline'),{statusCode:503})
      if(options.method!=='POST'){
        gets++
        await beforeRead()
        assert.equal(options.query.protocol,'2'); assert.equal(options.cache,'no-store')
        return {state:structuredClone(state),baseFingerprint:await personalSyncFingerprint(state)}
      }
      posts++
      // Compute current hash after all async input parsing, then commit
      // synchronously; actual SQL atomic CAS is separately tested on PG.
      const {userId,baseFingerprint,intent,...next}=options.body
      assert.equal(userId,owner)
      assert.ok(intent==='sync' || intent==='reset')
      const current=await personalSyncFingerprint(state)
      if(current!==baseFingerprint && JSON.stringify(next)!==JSON.stringify(state))throw Object.assign(Error('conflict'),{statusCode:409})
      state=structuredClone(next)
      return {persisted:true,baseFingerprint:await personalSyncFingerprint(next)}
    },
  }
}
function app(server, initial, session=storage(), disk=storage()) {
  let local=structuredClone(initial), online=true, applyCount=0, status='local', downloaded=0, confirmations=0, sharedPaused=false, pauseCount=0, pauseFails=false, sharedStarts=0, syncAllowed=true, snapshotBuilds=0, parseCount=0, beforeVerify=async()=>{}
  const timiSyncGate=createTimiSyncGate(()=>disk)
  let now=Date.now()
  const toasts=[]
  const journal=createPersonalSyncJournal(session,disk)
  const module={exports:{}}
  const context={
    module, mergePersonalWorkspace,samePersonalWorkspace,createPersonalSyncJournal,decidePersonalSync,equivalentLegacyWorkspace,isSyncFingerprint,personalSyncFingerprint,timiSyncFingerprintInput,
    personalJournal:()=>journal, personalBlocked:new Set(), personalReadyOwner:undefined, personalBase:undefined, personalMigrationBase:undefined,
    recoveringPersonalSync:false, lastSyncedFingerprint:'', syncBackoffUntil:0, syncInFlight:false,syncQueued:false,
    syncEndpoint:'/api/sync', backendFetch:server.fetch, getBackendFetchOptions:()=>({}),
    authStore:{currentUser:{id:owner},verifySessionIdentity:async id=>{await beforeVerify();return id===owner}},
    accessStore:{isDemo:false}, canSyncToCloud:()=>syncAllowed, timiSyncGate,recoveringTimiSync:false, crypto:globalThis.crypto, TextEncoder,
    stripDemoWorkspaceIfPresent:()=>false, buildCloudWorkspaceSnapshot:()=>{snapshotBuilds++;return structuredClone(local)},buildWorkspaceSnapshot:()=>structuredClone(local),
    workspaceFingerprint:JSON.stringify, persistWorkspaceStores:()=>{},
    sharedSync:{canTrackSharedBoards:()=>true,start:()=>{sharedStarts++},pauseForWorkspaceReplacement:()=>{
      if(pauseFails)throw Error('Shared draft storage unavailable')
      sharedPaused=true;pauseCount++;return ()=>{sharedPaused=false}
    }},
    applyCloudWorkspace: data=>{assert.equal(sharedPaused,true,'shared writes paused throughout personal replacement');applyCount++;local=structuredClone(data);return true},
    emptyWorkspaceStores:()=>{assert.equal(sharedPaused,true);local={}},rememberCloudBaseline:()=>{},
    userStore:{get leaguePoints(){return local.user?.leaguePoints??0},get completedTasksCount(){return local.user?.completedTasksCount??0}},
    tasksStore:{get tasks(){return local.tasks?.tasks||[]},get deletedTasks(){return local.tasks?.deletedTasks||[]},get completedTasksHistory(){return local.tasks?.completedTasksHistory||[]},get completionLog(){return local.tasks?.completionLog||[]},get purgedTaskIds(){return local.tasks?.purgedTaskIds||[]}},
    calendarEventsStore:{get events(){return local.calendarEvents?.events||[]},get calendarReminderLinks(){return local.calendarEvents?.calendarReminderLinks||[]}},tagsStore:{get tags(){return local.tags?.tags||[]}},rewardsStore:{get rewards(){return local.rewards?.rewards||[]}},
    branchesStore:{get boards(){return local.branches?.boards||[]},get branches(){return local.branches?.branches||[]},get edges(){return local.branches?.edges||[]},flushActiveBoard:()=>{}},
    syncStatus:{get state(){return{value:status}},setState:value=>{status=value}},
    navigator:{get onLine(){return online}}, mobileStartupRequired:{value:false},workspaceReady:{value:true},
    browserLog:{info:()=>{},warn:()=>{},error:()=>{}},workspaceCollapseGuard:{assess:()=>null,accept:()=>null},
    notifyWorkspaceCollapse:()=>{},syncToCloud:()=>{},useNotification:()=>({toast:value=>toasts.push(value)}),
    confirm:async()=>{confirmations++;return false},localStorage:disk,
    document:{createElement:()=>({click:()=>{downloaded++}})},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:()=>{}},Blob,
    setTimeout:fn=>{fn();return 0},Date:class extends Date { static now(){return now} },JSON:{stringify:JSON.stringify,parse:value=>{parseCount++;return JSON.parse(value)}},
  }
  runInNewContext(compiled,context)
  return {
    ...module.exports,session,disk,journal,
    get local(){return structuredClone(local)},
    set local(value){local=structuredClone(value)},
    set online(value){online=value},
    advance(ms){now+=ms},
    timiSyncGate,
    get status(){return status},get applyCount(){return applyCount},
    get downloaded(){return downloaded},
    assertSilent(){
      assert.deepEqual(toasts,[])
      assert.equal(confirmations,0)
      assert.equal(downloaded,0)
    },
    assertArchived(workspace){
      const copies=personalRecoveryKeys(owner,disk)
      assert.ok(copies.some(key=>samePersonalWorkspace(JSON.parse(disk.getItem(key)).workspace,workspace)), 'owner-scoped recovery copy is missing')
    },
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
test('real app sync functions: two dirty clients conflict, retain draft, and resume automatically after verified backup',async()=>{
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
  B.assertSilent()
  const reloaded=app(server,editB,B.session,B.disk)
  assert.equal(await reloaded.establishPersonalSync(owner),false)
  assert.deepEqual(reloaded.local,editB)
  await reloaded.pollCloudSync()
  reloaded.assertSilent()
  reloaded.assertArchived(editB)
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
  await client.pollCloudSync()
  client.assertSilent()
  client.assertArchived(snapshot('unproven local'))
  assert.deepEqual(client.local,server.state)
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
  client.advance(60000)
  await client.pollCloudSync()
  client.assertSilent()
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
  await B.pollCloudSync()
  B.assertSilent()
  B.assertArchived(dirty)
  B.assertArchived(staleDisk)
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
  await reopened.pollCloudSync()
  reopened.assertSilent()
  reopened.assertArchived(dirty)
  reopened.assertArchived(base)
  assert.deepEqual(reopened.local,base)
  assert.equal(reopened.journal.archives(owner).length,0)
})
test('a full disk prevents automatic replacement without prompting, downloading or stale writes',async()=>{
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
  await client.pollCloudSync()
  client.assertSilent()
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
  client.advance(60000)
  await client.pollCloudSync()
  client.assertSilent()
  assert.equal(client.isPersonalBlocked(owner),true)
  assert.equal(client.applyCount,0)
  assert.deepEqual(client.local,dirty)
  assert.deepEqual(server.state,base)
  assert.equal(client.sharedPaused,false)
  client.pauseFails=false
  client.advance(60000)
  await client.pollCloudSync()
  client.assertSilent()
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
  client.advance(60000)
  await client.pollCloudSync()
  client.assertSilent()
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
  assert.equal(client.parseCount,parses+2, "dirty snapshot and immutable merge ancestor are each copied once")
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

const migrationPair = () => {
  const remote = snapshot('kept task')
  remote.branches.graphRevision = 1
  remote.settings.lastBackupDate = '2026-12-25T10:00:00.000Z'
  const local = structuredClone(remote)
  local.branches.graphRevision = 4
  local.settings.lastBackupDate = '2026-12-27T23:59:00.000Z'
  return { remote, local }
}

test('safe legacy metadata migration keeps local, no POST, subsequent edit CAS', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  assert.equal(await client.establishPersonalSync(owner), true)
  assert.equal(client.applyCount, 0)
  assert.equal(client.status, 'synced')
  assert.deepEqual(client.local, local)
  assert.equal(await client.pushToCloud(), true)
  assert.equal(server.posts, 0)
  assert.equal(client.journal.tab(owner).cloud, await personalSyncFingerprint(remote))
  assert.equal(client.journal.tab(owner).local, await personalSyncFingerprint(local))
  const peer = app(server, remote)
  assert.equal(await peer.establishPersonalSync(owner), true)
  peer.local = snapshot('peer edit')
  assert.equal(await peer.pushToCloud(), true)
  client.local = snapshot('local edit')
  assert.equal(await client.pushToCloud(), false)
  assert.equal(client.isPersonalBlocked(owner), true)
  assert.deepEqual(server.state, peer.local)
  assert.deepEqual(client.local, snapshot('local edit'))
})

test('already false-blocked first upgrade recovers only equivalent original and latest', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  const older = { ...local, branches: { ...local.branches, graphRevision: 3 } }
  client.journal.block(owner)
  client.journal.saveDraft(owner, older)
  assert.equal(await client.establishPersonalSync(owner), true)
  assert.equal(client.isPersonalBlocked(owner), false)
  assert.equal(client.journal.readDraft(owner), undefined)
  assert.equal(client.applyCount, 0)
  assert.equal(await client.pushToCloud(), true)
  assert.equal(server.posts, 0)
  assert.deepEqual(client.local, local)
})

test('first upgrade rejects business edits and a divergent original draft', async () => {
  for (const modify of [
    v => v.tasks.tasks[0].title = 'different',
    v => v.tasks.tasks[0].done = true,
    v => v.settings.theme = 'light',
    v => v.branches.boards[0].revision = 2,
    v => v.tasks.extra = 'unknown',
    v => v.user = { leaguePoints: 99 },
    v => v.tasks.deletedTasks = [{ id: 'deleted' }],
    v => v.calendarEvents = { events: [{ id: 'event' }] },
  ]) {
    const { remote, local } = migrationPair()
    modify(local)
    const server = cloud(remote), client = app(server, local)
    assert.equal(await client.establishPersonalSync(owner), false)
    assert.equal(client.isPersonalBlocked(owner), true)
    assert.equal(client.applyCount, 0)
    assert.equal(server.posts, 0)
    assert.deepEqual(client.local, local)
  }
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  client.journal.block(owner)
  client.journal.saveDraft(owner, snapshot('earlier real edit'))
  client.journal.saveDraft(owner, local)
  assert.equal(await client.establishPersonalSync(owner), false)
  assert.equal(server.posts, 0)
  assert.equal(client.journal.readDraft(owner).tasks.tasks[0].title, 'earlier real edit')
})

test('foreign legacy hint never authorizes or uploads personal workspace', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  client.journal.noteLegacyOwner('previous-owner')
  assert.equal(client.journal.owner(), null)
  assert.equal(await client.establishPersonalSync(owner), false)
  assert.equal(client.isPersonalBlocked(owner), true)
  assert.equal(client.journal.readDraft(owner), undefined)
  assert.equal(server.posts, 0)
  assert.deepEqual(client.local, local)
})

test('storage ACK failure keeps equivalent frozen draft and block', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), disk = storage(), set = disk.setItem
  let fail = false
  disk.setItem = (key, val) => { if (fail && key === 'cof-personal-sync-v2:' + owner) throw Error('fixture storage unavailable'); set(key, val) }
  const client = app(server, local, storage(), disk)
  client.journal.block(owner)
  client.journal.saveDraft(owner, local)
  fail = true
  await assert.rejects(client.establishPersonalSync(owner), /fixture storage unavailable/)
  assert.equal(client.isPersonalBlocked(owner), true)
  assert.deepEqual(client.journal.readDraft(owner), local)
  assert.equal(client.applyCount, 0)
  assert.equal(client.sharedStarts, 0)
  assert.equal(server.posts, 0)
  assert.deepEqual(client.local, local)
})

test('a previously acknowledged v2 conflict is never silently unblocked', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  client.journal.acknowledge(owner, { cloud: await personalSyncFingerprint(remote), local: await personalSyncFingerprint(local) })
  client.journal.block(owner)
  client.journal.saveDraft(owner, local)
  assert.equal(await client.establishPersonalSync(owner), false)
  assert.equal(client.isPersonalBlocked(owner), true)
  assert.equal(server.posts, 0)
  assert.deepEqual(client.journal.readDraft(owner), local)
})

test('first-upgrade comparison does not authorize an edit during identity verification', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  client.beforeVerify = async () => { const changed = structuredClone(local); changed.tasks.tasks[0].title = 'late edit'; client.local = changed }
  assert.equal(await client.establishPersonalSync(owner), false)
  assert.equal(client.journal.acknowledged(owner), undefined)
  assert.equal(server.posts, 0)
  assert.equal(client.local.tasks.tasks[0].title, 'late edit')
})

test('unblocked equivalent old draft is cleared after durable exact cloud ACK', async () => {
  const { remote, local } = migrationPair(), server = cloud(local), client = app(server, local)
  client.journal.saveDraft(owner, remote)
  assert.equal(await client.establishPersonalSync(owner), true)
  assert.equal(client.journal.readDraft(owner), undefined)
  assert.equal(await client.pushToCloud(), true)
  assert.equal(server.posts, 0)
})

test('Timi receives raw verified remote baseline only for exact unchanged migrated workspace', async () => {
  const { remote, local } = migrationPair(), server = cloud(remote), client = app(server, local)
  assert.equal(await client.establishPersonalSync(owner), true)
  assert.ok(client.timiSyncGate.begin(owner,'timi-fixture'))
  const baseline = await client.captureTimiBaseline(owner, 'timi-fixture')
  assert.equal(baseline, await personalSyncFingerprint(remote))
  assert.notEqual(baseline, await personalSyncFingerprint(local))
  assert.equal(server.posts, 0)
  const changed = structuredClone(local)
  changed.tasks.tasks[0].title = 'unsynced edit'
  client.local = changed
  // The proof cannot be reused for a different local business snapshot.
  assert.equal(await client.captureTimiBaseline(owner, 'timi-fixture'), await personalSyncFingerprint(changed))
  assert.notEqual(await client.captureTimiBaseline(owner, 'timi-fixture'), baseline)
  assert.equal(await client.captureTimiBaseline('foreign-owner', 'timi-fixture'), undefined)
})

const emptyBusinessWorkspace = () => ({
  user:{leaguePoints:0,completedTasksCount:0},
  tasks:{tasks:[],deletedTasks:[],completedTasksHistory:[],completionLog:[],purgedTaskIds:[]},
  calendarEvents:{events:[],calendarReminderLinks:[]},
  branches:{boards:[{id:'empty',name:'Доска',branches:[],edges:[]}],branches:[],edges:[]},
  tags:{tags:[]},rewards:{rewards:[]},settings:{theme:'dark'},
})
test('fresh proof preserves metadata-only business workspace with or without a stale fresh marker', async()=>{
  const cases = [
    w=>{w.user.leaguePoints=42},
    w=>{w.user.completedTasksCount=1},
    w=>{w.tasks.purgedTaskIds=['fixture-task']},
    w=>{w.calendarEvents.calendarReminderLinks=[{taskId:'fixture-task',reminderId:'fixture-reminder'}]},
    w=>{w.branches.edges=[{source:'fixture-1',target:'fixture-2'}]},
    w=>{w.branches.boards[0].tasks=[{id:'fixture-task',title:'Fixture'}]},
  ]
  for (const change of cases) for(const marker of [false,true]) {
    const local=emptyBusinessWorkspace(); change(local)
    const server=cloud(snapshot('remote business')), client=app(server,local)
    assert.equal(await client.establishPersonalSync(owner,marker),false)
    assert.equal(client.isPersonalBlocked(owner),true)
    assert.deepEqual(client.local,local)
    assert.equal(client.applyCount,0)
    assert.equal(server.posts,0)
  }
})
test('fresh proof still allows genuinely empty workspace bootstrap', async()=>{
  const remote=snapshot('remote business'), server=cloud(remote), client=app(server,emptyBusinessWorkspace())
  assert.equal(await client.establishPersonalSync(owner,true),true)
  assert.equal(client.applyCount,1)
  assert.deepEqual(client.local,remote)
  assert.equal(server.posts,0)
})

test('clean tab pulls a peer change automatically, with no write and bounded network polling', async () => {
  const base=snapshot('base'), changed=snapshot('peer'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  A.local=changed
  assert.equal(await A.pushToCloud(),true)
  const posts=server.posts, gets=server.gets
  B.advance(14_999)
  assert.equal(await B.pollCloudSync(),true)
  assert.equal(server.gets,gets)
  B.advance(1)
  assert.equal(await B.pollCloudSync(),true)
  assert.deepEqual(B.local,changed)
  assert.equal(B.status,'synced')
  assert.equal(server.posts,posts)
  assert.equal(B.isPersonalBlocked(owner),false)
  for(let i=0;i<5;i++) await B.pollCloudSync()
  assert.equal(server.gets,gets+1)
})

test('stale writer rebases independent preference and business edit, then uploads by fresh CAS', async () => {
  const base=snapshot('base'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  A.local=snapshot('new business data')
  B.local={...base,settings:{theme:'light'}}
  assert.equal(await A.pushToCloud(),true)
  assert.equal(await B.pushToCloud(),false,'pending rebase is not yet a successful write')
  assert.equal(B.isPersonalBlocked(owner),false)
  assert.equal(B.status,'syncing')
  assert.deepEqual(B.local,{...A.local,settings:{theme:'light'}})
  assert.ok(B.journal.readDraft(owner,true))
  assert.equal(await B.pushToCloud(),true)
  assert.deepEqual(server.state,{...A.local,settings:{theme:'light'}})
  assert.equal(B.journal.readDraft(owner),undefined)
  B.assertSilent()
})

test('offline reload reuses its own verified ancestor and merges after another device edits', async () => {
  const base=snapshot('base'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  B.local={...base,settings:{theme:'light'}}
  B.online=false; await B.pushToCloud()
  A.local=snapshot('server edit'); await A.pushToCloud()
  const reopened=app(server,B.local,B.session,B.disk)
  assert.equal(await reopened.establishPersonalSync(owner),true)
  assert.equal(reopened.isPersonalBlocked(owner),false)
  assert.equal(await reopened.pushToCloud(),true)
  assert.deepEqual(server.state,{...A.local,settings:{theme:'light'}})
})

test('existing task text edits on different records automatically survive both writers', async () => {
  const base={...snapshot('base'),tasks:{tasks:[{id:'one',title:'alpha',done:false},{id:'two',title:'beta',done:false}]}}
  const server=cloud(base), A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  const editA=A.local; editA.tasks.tasks[0].title='alpha A'; A.local=editA
  const editB=B.local; editB.tasks.tasks[1].title='beta B'; B.local=editB
  assert.equal(await A.pushToCloud(),true)
  assert.equal(await B.pushToCloud(),false)
  assert.equal(B.isPersonalBlocked(owner),false)
  assert.equal(await B.pushToCloud(),true)
  assert.deepEqual(server.state.tasks.tasks.map(t=>t.title),['alpha A','beta B'])
})

test('same-field edits remain a true conflict and both versions survive', async () => {
  const base=snapshot('base'), server=cloud(base)
  const A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  const a=A.local; a.tasks.tasks[0].title='server'; A.local=a
  const b=B.local; b.tasks.tasks[0].title='local'; B.local=b
  await A.pushToCloud()
  assert.equal(await B.pushToCloud(),false)
  assert.equal(B.isPersonalBlocked(owner),true)
  assert.deepEqual(B.journal.readDraft(owner,true),b)
  assert.deepEqual(server.state,a)
  B.advance(60000)
  await B.pollCloudSync()
  B.assertSilent()
  B.assertArchived(b)
  assert.deepEqual(B.local,a)
  assert.equal(B.isPersonalBlocked(owner),false)
  const next=structuredClone(a)
  next.tasks.tasks[0].title='post-recovery edit'
  B.local=next
  assert.equal(await B.pushToCloud(),true)
  assert.deepEqual(server.state,next)
})

test('a redundant old conflict marker is recovered without downloading or overwriting data', async()=>{
  const base=snapshot('same'), server=cloud(base), A=app(server,base)
  await A.establishPersonalSync(owner)
  A.journal.block(owner); A.journal.saveDraft(owner,base)
  const B=app(server,base,A.session,A.disk)
  assert.equal(await B.establishPersonalSync(owner),true)
  assert.equal(B.isPersonalBlocked(owner),false)
  assert.equal(B.journal.readDraft(owner),undefined)
  assert.equal(B.downloaded,0)
  assert.equal(server.posts,0)
})

test('transient GET failure leaves a clean local copy intact and retries a read, not a stale write', async()=>{
  const base=snapshot('base'), server=cloud(base), A=app(server,base)
  await A.establishPersonalSync(owner); A.advance(15_000); server.available=false
  assert.equal(await A.pollCloudSync(),false)
  assert.deepEqual(A.local,base); assert.equal(server.posts,0)
  server.available=true; A.advance(30_001)
  assert.equal(await A.pollCloudSync(),true)
  assert.equal(A.status,'synced'); assert.equal(server.posts,0)
})
test('a keystroke during a background GET is not replaced; its edit later merges by fresh CAS',async()=>{
  const base=snapshot('base'), server=cloud(base), A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  A.local=snapshot('peer edit'); await A.pushToCloud()
  let enter,release
  const started=new Promise(resolve=>{enter=resolve}), wait=new Promise(resolve=>{release=resolve})
  server.beforeRead=async()=>{enter(); await wait}
  B.advance(15_000)
  const pulling=B.pollCloudSync(); await started
  B.local={...base,settings:{theme:'light'}}
  const pending=B.local
  server.beforeRead=async()=>{}; release()
  assert.equal(await pulling,false)
  assert.deepEqual(B.local,pending)
  assert.equal(await B.pushToCloud(),false)
  assert.equal(await B.pushToCloud(),true)
  assert.deepEqual(server.state,{...A.local,settings:{theme:'light'}})
})
test('automatic rebase refuses replacement if shared drafts cannot be durably preserved',async()=>{
  const base=snapshot('base'), server=cloud(base), A=app(server,base), B=app(server,base,storage(),A.disk)
  await A.establishPersonalSync(owner); await B.establishPersonalSync(owner)
  A.local=snapshot('peer edit'); await A.pushToCloud()
  B.local={...base,settings:{theme:'light'}}
  const pending=B.local; B.pauseFails=true
  assert.equal(await B.pushToCloud(),false)
  assert.deepEqual(B.local,pending)
  assert.equal(B.isPersonalBlocked(owner),true)
  assert.deepEqual(B.journal.readDraft(owner,true),pending)
  assert.deepEqual(server.state,A.local)
})
test('migration dual baseline verifies both snapshots and safely rebases preferences after peer updates',async()=>{
  const {remote,local}=migrationPair(), server=cloud(remote), A=app(server,remote), B=app(server,local)
  await A.establishPersonalSync(owner); assert.equal(await B.establishPersonalSync(owner),true)
  const other=A.local; other.tasks.tasks.push({id:'extra',title:'peer task'}); A.local=other
  await A.pushToCloud()
  const draft=B.local; draft.settings.theme='light'; B.local=draft
  assert.equal(await B.pushToCloud(),false)
  assert.equal(B.isPersonalBlocked(owner),false)
  assert.equal(await B.pushToCloud(),true)
  assert.equal(server.state.tasks.tasks.some(task=>task.id==='extra'),true)
  assert.equal(server.state.settings.theme,'light')
})

test('Timi in progress stays isolated, a persisted conflict resumes silently on a watchdog tick',async()=>{
  const base=snapshot('remote'), dirty=snapshot('local Timi edit'), server=cloud(base)
  const first=app(server,base)
  assert.ok(await first.establishPersonalSync(owner))
  const gate=first.timiSyncGate
  gate.register(async()=> 'conflict',async()=> 'a'.repeat(64))
  assert.ok(gate.begin(owner,'request'))
  first.local=dirty
  await first.pollCloudSync()
  assert.deepEqual(first.local,dirty)
  assert.equal(server.posts,0)
  assert.equal(gate.active(owner),true)
  assert.equal(await gate.publish(owner,'request',await gate.prepare(owner,'request')),'conflict')
  const client=app(server,dirty,first.session,first.disk)
  assert.equal(client.timiSyncGate.blocked(owner),true)
  client.online=false
  await client.pollCloudSync()
  assert.equal(client.applyCount,0)
  client.online=true
  await client.pollCloudSync()
  assert.equal(client.timiSyncGate.active(owner),false)
  assert.deepEqual(client.local,base)
  assert.equal(server.posts,0)
  client.assertArchived(dirty)
  client.assertSilent()
  first.assertSilent()
})

test('an edit during background conflict recovery survives the in-flight cloud read',async()=>{
  const base=snapshot('remote'), dirty=snapshot('pending'), late=snapshot('typing'), server=cloud(base)
  const client=app(server,dirty)
  assert.equal(await client.establishPersonalSync(owner),false)
  server.beforeRead=async()=>{client.local=late}
  await client.pollCloudSync()
  assert.deepEqual(client.local,late)
  assert.equal(client.applyCount,0)
  assert.equal(server.posts,0)
  assert.deepEqual(server.state,base)
  client.assertSilent()
})

test('local recovery picker lists only the signed-in owner’s dated workspace backups, newest first',()=>{
  const disk=storage()
  const latest='cof-personal-sync-v2:'+owner+':recovery:300:uuid-3'
  const legacy='cof-timi-conflict-backup:'+owner+':request:recovery:200'
  const oldest='cof-personal-sync-v2:'+owner+':recovery:100:uuid-1'
  for(const key of [
    oldest,latest,legacy,
    'cof-personal-sync-v2:'+owner+'-other:recovery:400:uuid-4',
    'cof-personal-sync-v2:'+owner+':pending:tab',
    'cof-personal-sync-v2:'+owner+':recovery:bad-date:uuid',
    'cof-timi-conflict-backup:'+owner+':request',
    'cof-timi-conflict-backup:other:request:recovery:500',
  ]) disk.setItem(key,'{}')
  assert.deepEqual(personalRecoveryKeys(owner,disk),[latest,legacy,oldest])
  assert.deepEqual(personalRecoveryKeys('',disk),[])
})

test('unusable cloud workspaces cannot replace local edits or create a trail of redundant backups',async()=>{
  for(const remote of [
    {tasks:{tasks:[]},branches:{boards:[]}},
    {...snapshot('demo'),user:{profile:{email:'demo@coreoflife.app'}}},
    {...snapshot('malformed'),tasks:{tasks:[{title:'missing id'}]}},
  ]){
    const server=cloud(remote),dirty=snapshot('unsynced'),client=app(server,dirty)
    assert.equal(await client.establishPersonalSync(owner),false)
    await client.pollCloudSync()
    const reads=server.gets
    await client.pollCloudSync()
    assert.equal(server.gets,reads,'retry immediately after failed recovery must respect backoff')
    assert.deepEqual(client.local,dirty)
    assert.equal(client.applyCount,0)
    assert.equal(server.posts,0)
    assert.deepEqual(personalRecoveryKeys(owner,client.disk),[])
    client.assertSilent()
  }
})

test('retry after a partial archive preserves both drafts and does not fill disk with duplicate copies',async()=>{
  const server=cloud(snapshot('remote')), disk=storage(), write=disk.setItem
  const local=snapshot('on disk'), pending=snapshot('original draft')
  const client=app(server,local,storage(),disk)
  client.journal.block(owner)
  client.journal.saveDraft(owner,pending)
  assert.equal(await client.establishPersonalSync(owner),false)
  disk.setItem=(key,value)=>{
    if(key.includes(':recovery:') && personalRecoveryKeys(owner,disk).length) throw Error('fixture storage full')
    write(key,value)
  }
  for(let i=0;i<2;i++){
    client.advance(60000)
    await client.pollCloudSync()
    assert.equal(personalRecoveryKeys(owner,disk).length,1)
    assert.equal(client.applyCount,0)
    assert.deepEqual(client.local,local)
    assert.deepEqual(client.journal.readDraft(owner),pending)
  }
  disk.setItem=write
  client.advance(60000)
  await client.pollCloudSync()
  assert.equal(personalRecoveryKeys(owner,disk).length,2)
  client.assertArchived(local)
  client.assertArchived(pending)
  assert.deepEqual(client.local,server.state)
  assert.equal(server.posts,0)
  client.assertSilent()
})
