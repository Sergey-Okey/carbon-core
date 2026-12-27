import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { createBoardLiveStream } from '../server/utils/boardLiveStream.ts'
import * as policy from '../shared/sharedBoardSyncPolicy.ts'
import * as binding from '../shared/sharedAccountBinding.ts'
import { PERSONAL_WORKSPACE_OWNER_KEY } from '../shared/personalSyncPolicy.ts'

const board = (id, name = id, revision = 0, role = 'owner') => ({
  id, name, revision, role, shared: true, icon: 'folder-kanban', markerColor: '#d6d6d6',
  branches: [], edges: [], tasks: [], updatedAt: new Date().toISOString(),
})
const clone = v => JSON.parse(JSON.stringify(v))
const cursor = userId => ({ type: 'cursor', userId, x: 1, y: 1, name: userId, avatar: '', at: 1 })
const flush = async () => { for (let i=0; i<12; i++) await Promise.resolve() }

test('board SSE sends the recipient snapshot, not owner role or invite code; same-account tabs receive it', async () => {
  const events = []
  const recipient = board('b', 'Visible', 4, 'viewer')
  const stream = createBoardLiveStream('owner', {
    readBoard: async () => recipient,
    write: (event, data) => events.push({ event, data }),
    close: () => events.push({event:'closed'}),
  })
  stream.onMessage({type:'board',actorId:'owner',board:{...board('b'),inviteCode:'private-owner-code'}})
  await flush()
  assert.equal(events.length,1)
  assert.equal(events[0].event,'board')
  assert.equal(events[0].data.board.role,'viewer')
  assert.equal(events[0].data.board.inviteCode,undefined)
})

test('revocation closes immediately and drops any suspended graph read/cursor; other members do not close', async () => {
  const events = []
  let finish
  const stream = createBoardLiveStream('member', {
    readBoard: () => new Promise(resolve => {finish = resolve}),
    write: event => events.push(event),
    close: () => events.push('closed'),
  })
  stream.onMessage({type:'revoked',userId:'other',boardId:'b',boardName:'b'})
  assert.equal(stream.isClosed(),false)
  stream.onMessage({type:'board',actorId:'owner',board:board('b')})
  stream.onMessage({type:'revoked',userId:'member',boardId:'b',boardName:'b'})
  finish(board('b'))
  stream.onMessage(cursor('other'))
  await flush()
  assert.equal(stream.isClosed(),true)
  assert.deepEqual(events,['revoked','closed'])
})

test('SSE closes on invalid session/membership on periodic check or unavailable DB; coalesces updates', async () => {
  for (const readBoard of [async () => null,async()=>{throw new Error('unavailable')}]) {
    const events=[]
    const stream=createBoardLiveStream('member',{readBoard,write:event=>events.push(event),close:()=>events.push('closed')})
    await stream.checkBoard()
    stream.onMessage(cursor('other'))
    assert.deepEqual(events,['closed'])
  }
  let reads=0, finish
  const events=[]
  const stream=createBoardLiveStream('member',{readBoard:()=>{reads++;return new Promise(resolve=>{finish=resolve})},write:event=>events.push(event),close:()=>{}})
  stream.onMessage({type:'board',actorId:'owner',board:board('b')})
  stream.onMessage({type:'board',actorId:'owner',board:board('b')})
  stream.onMessage({type:'board',actorId:'owner',board:board('b')})
  finish(board('b'))
  await flush()
  assert.equal(reads,2)
  finish(board('b', 'latest', 2))
  await flush()
  assert.deepEqual(events,['board','board'])
})

test('board fingerprint excludes revision, wall clock and local membership marker', () => {
  const a={...board('b'),tasks:[{id:'one',title:'original',sharedBoardIds:['b']}]}
  const b={...a,updatedAt:'later',revision:4,role:'viewer',tasks:[{id:'one',title:'original',sharedBoardIds:['other']}]}
  assert.equal(policy.sharedBoardContentFingerprint(a),policy.sharedBoardContentFingerprint(b))
  assert.notEqual(policy.sharedBoardContentFingerprint(a),policy.sharedBoardContentFingerprint({...b,tasks:[{id:'one',title:'changed'}]}))
  assert.equal(policy.isStaleSharedBoardRevision(5,4),true)
  assert.equal(policy.isStaleSharedBoardRevision(5,6),false)
  assert.ok(2*60_000/policy.sharedBoardSyncTiming.reconnect < 30)
  assert.ok(2*(60_000/policy.sharedBoardSyncTiming.fallbackPoll+60_000/policy.sharedBoardSyncTiming.listPoll)<120)
})

async function harness({ online=true, storage = new Map(), boards = [board('a'), board('b')], contextId='tab-fixture', remote: sharedRemote, confirmRecovery=false, beforeGetBoard, afterBackup, lostFirstReply=false, workspaceOwner: initialWorkspaceOwner='person', cookieOwner: initialCookieOwner='person', holdFirstPut=false }={}) {
  const remote = sharedRemote || new Map(boards.map(b => [b.id, clone(b)]))
  const puts=[], warnings=[], downloads=[], requests=[], streams=[], events=new Map(), listeners=[]
  let workspaceOwner=initialWorkspaceOwner,cookieOwner=initialCookieOwner,onListRead,releasePut
  const auth={isAuthenticated:true,authMode:'cloud',currentUser:{id:'person'}}
  const branchesStore={
    boards: clone(boards), activeBoardId:'a',
    getActiveBoard(){return this.boards.find(b=>b.id===this.activeBoardId)},
    flushActiveBoard(){},
    updateBoard(id,updates){Object.assign(this.boards.find(b=>b.id===id),updates)},
    applyRemoteBoard(b){const local=this.boards.find(item=>item.id===b.id);if(local)Object.assign(local,clone(b));else this.boards.push(clone(b))},
    canAddBoard(){return true},
    deleteBoard(id){this.boards=this.boards.filter(b=>b.id!==id);return true},
    $subscribe(fn){listeners.push(fn);return ()=>{}},
  }
  // Controlled timer queue only for deadlines involved in this test. Intervals
  // are intentionally not advanced; explicit pulling tests reconnect behavior.
  let timer=0
  const timers=new Map()
  const runTimers=async()=>{
    for (const [id, fn] of [...timers]) {
      timers.delete(id)
      fn()
    }
    await flush()
  }
  function fetch(url, opts={}) {
    requests.push({url,method:opts.method||'GET',expected:opts.headers?.[binding.SHARED_EXPECTED_ACCOUNT_HEADER]})
    if(opts.headers?.[binding.SHARED_EXPECTED_ACCOUNT_HEADER]!==undefined && opts.headers[binding.SHARED_EXPECTED_ACCOUNT_HEADER]!==cookieOwner){
      return Promise.reject({statusCode:409,data:{data:{reason:binding.SHARED_ACCOUNT_MISMATCH}}})
    }
    if(url==='/api/boards') {
      const result={boards:[...remote.values()].map(clone)}
      onListRead?.()
      return Promise.resolve(result)
    }
    if(url==='/api/boards/invites')return Promise.resolve({invites:[]})
    const id=url.split('/')[3]
    if(opts.method==='PUT'){
      const sent=clone(opts.body.board)
      puts.push(sent)
      const current=remote.get(id)
      if(sent.revision!==current.revision) {
        if(sent.revision+1===current.revision && policy.sharedBoardContentFingerprint(sent)===policy.sharedBoardContentFingerprint(current)) return Promise.resolve({board:clone(current)})
        return Promise.reject({statusCode:409,data:{data:{board:clone(current)}}})
      }
      const b={...clone(current),...sent,revision:sent.revision+1}
      remote.set(id,b)
      if(lostFirstReply&&puts.length===1)return Promise.reject({statusCode:503})
      if(holdFirstPut&&puts.length===1)return new Promise(resolve=>{releasePut=()=>resolve({board:clone(b)})})
      return Promise.resolve({board:clone(b)})
    }
    if(url.endsWith('/presence'))return Promise.resolve({presence:[]})
    if(beforeGetBoard) beforeGetBoard(id)
    return Promise.resolve({board:clone(remote.get(id))})
  }
  const dependencies = {
    ...policy,...binding,PERSONAL_WORKSPACE_OWNER_KEY,browserWorkspaceOwner:()=>workspaceOwner,browserSyncContextId:()=>contextId,getBackendFetchOptions:()=>({}),getBackendUrl:path=>path,browserLog:{error(){},warn(){}},
    ref:value=>({value}),useBranchesStore:()=>branchesStore,
    useTasksStore:()=>({tasks:[],upsertSharedTasks(){},$subscribe(fn){listeners.push(fn);return ()=>{}}}),
    useAccessStore:()=>({isDemo:false}),useAuthStore:()=>auth,useUIStore:()=>({}),
    useNotification:()=>({warning:(message,opts)=>warnings.push({message,opts}),success(){},error(){},push(){},notificationHistory:{value:[]},removeHistoryItem(){}}),
    useConfirm:()=>({confirm:async()=>confirmRecovery}),useSettingsStore:()=>({}),
    $fetch:fetch, navigator:{onLine:online},
    localStorage:{get length(){return storage.size},key:index=>[...storage.keys()][index]??null,getItem:key=>storage.get(key)??null,setItem:(key,value)=>{storage.set(key,value); if(afterBackup&&key.includes(':recovery:')) afterBackup(key,value)},removeItem:key=>storage.delete(key)},
    window:{addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:(name)=>events.delete(name),location:{reload(){}}},
    EventSource:class { constructor(url){this.url=url;this.closed=false;streams.push(this)} close(){this.closed=true} addEventListener(){} },
    Blob, URL:{createObjectURL:blob=>{downloads.push(blob);return 'blob:fixture'},revokeObjectURL(){}},
    document:{createElement:()=>({click(){}})},
    setTimeout:fn=>{timers.set(++timer,fn);return timer},clearTimeout:id=>timers.delete(id),
    setInterval:()=>++timer,clearInterval(){}, queueMicrotask,
  }
  const source=(await readFile(new URL('../composables/useSharedBoardSync.ts',import.meta.url),'utf8')).replaceAll('import.meta.client','true')
  const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ESNext}})
  const exports={}
  runInNewContext(outputText,{exports,require:()=>dependencies,...dependencies})
  const sync=exports.useSharedBoardSync()
  sync.start()
  await flush()
  return {sync,remote,puts,warnings,downloads,requests,streams,events,runTimers,storage,auth,branchesStore,dependencies,
    setCookieOwner:value=>{cookieOwner=value},setWorkspaceOwner:value=>{workspaceOwner=value},onListRead:fn=>{onListRead=fn},releasePut:()=>releasePut?.(),
    notify:()=>listeners.forEach(fn=>fn())}
}

test('two changed boards drain independently and untouched navigation does not write', async () => {
  const h=await harness()
  h.branchesStore.activeBoardId='b'
  h.notify()
  await h.runTimers()
  assert.equal(h.puts.length,0)
  h.branchesStore.boards[0].name='local a'
  h.notify()
  h.branchesStore.boards[1].name='local b'
  h.notify()
  await h.runTimers()
  assert.deepEqual(h.puts.map(b=>b.id).sort(),['a','b'])
  assert.equal(h.remote.get('a').name,'local a')
  assert.equal(h.remote.get('b').name,'local b')
  h.sync.stop()
})

test('409 never retries stale snapshot with new remote revision and keeps local draft', async () => {
  const h=await harness()
  h.remote.get('a').name='remote changed'
  h.remote.get('a').revision=1
  h.branchesStore.boards[0].name='local changed'
  h.notify()
  await h.runTimers()
  assert.equal(h.puts.length,1)
  assert.equal(h.remote.get('a').name,'remote changed')
  assert.equal(h.branchesStore.boards[0].revision,0)
  assert.equal(h.branchesStore.boards[0].name,'local changed')
  assert.equal(h.warnings.length,1)
  assert.equal(JSON.parse(h.storage.get(policy.sharedBoardDraftKey('person','a','tab-fixture'))).conflicted,true)
  await h.sync.pullSharedBoards()
  await h.sync.pushSharedBoard('a')
  await h.runTimers()
  assert.equal(h.puts.length,1)
  assert.equal(h.branchesStore.boards[0].name,'local changed')
  h.sync.stop()
})

test('offline start tracks changes and online drains the retained payload; reload conflict preserves original',async()=>{
  const h=await harness({online:false})
  h.branchesStore.boards[0].name='offline edit'
  h.notify()
  await h.runTimers()
  assert.equal(h.puts.length,0)
  assert.equal(JSON.parse(h.storage.get(policy.sharedBoardDraftKey('person','a','tab-fixture'))).board.name,'offline edit')
  h.dependencies.navigator.onLine=true
  h.events.get('online')()
  await flush()
  await h.runTimers()
  assert.equal(h.puts.length,1)
  assert.equal(h.remote.get('a').name,'offline edit')
  assert.equal(h.storage.has(policy.sharedBoardDraftKey('person','a','tab-fixture')),false)
  h.sync.stop()

  const storage=new Map([[policy.sharedBoardDraftKey('person','a'),JSON.stringify({conflicted:false,board:board('a','earlier draft',0)})]])
  const reloaded=await harness({storage,boards:[board('a','cloud snapshot',2),board('b')]})
  assert.equal(reloaded.puts.length,0)
  assert.equal(reloaded.warnings.length,1)
  assert.equal(JSON.parse(storage.get(policy.sharedBoardDraftKey('person','a'))).board.name,'earlier draft')
  await reloaded.sync.pushSharedBoard('a')
  assert.equal(reloaded.puts.length,0)
  reloaded.sync.stop()
})

test('revoked/left board orphan task is quarantined from personal cloud, not deleted; personal cross-link survives',()=>{
  const orphan={id:'task',sharedBoardIds:['closed']}
  assert.equal(policy.shouldPersistPersonalTask(orphan,new Set(),new Set()),false)
  assert.equal(policy.shouldPersistPersonalTask(orphan,new Set(),new Set(['task'])),true)
  assert.equal(policy.shouldPersistPersonalTask(orphan,new Set(['task']),new Set(['task'])),false)
  assert.equal(policy.shouldPersistPersonalTask({id:'mine'},new Set(),new Set()),true)
  assert.deepEqual(orphan,{id:'task',sharedBoardIds:['closed']}, 'quarantine does not mutate tasks')
})

test('after authoritative empty board list, revoked editor board no longer remains or pushes',async()=>{
  const h=await harness({boards:[board('a','Shared',3,'editor')]})
  h.remote.clear()
  await h.sync.pullSharedBoards()
  assert.equal(h.branchesStore.boards.length,0)
  assert.equal(h.puts.length,0)
  assert.equal(h.sync.sharedSummaries.value.length,0)
  h.sync.stop()
})

test('two offline tabs preserve independent drafts; winning acknowledgement cannot erase the closed losing tab draft',async()=>{
  const storage=new Map(),initial=board('a','Server',0)
  const remote=new Map([['a',clone(initial)]])
  const A=await harness({online:false,storage,boards:[initial],contextId:'tab-A',remote})
  const B=await harness({online:false,storage,boards:[initial],contextId:'tab-B',remote})
  A.branchesStore.boards[0].name='Edit from A'
  B.branchesStore.boards[0].name='Edit from B'
  A.notify();B.notify()
  const draftNames=()=>[...storage.values()].map(raw=>JSON.parse(raw).board?.name).filter(Boolean).sort()
  assert.deepEqual(draftNames(),['Edit from A','Edit from B'],'one tab must never overwrite another tab draft')
  B.sync.stop()
  A.dependencies.navigator.onLine=true
  A.events.get('online')()
  await flush();await A.runTimers()
  assert.equal(remote.get('a').name,'Edit from A')
  assert.deepEqual(draftNames(),['Edit from B'],'successful ACK may remove only the issuing tab draft')
  const reopened=await harness({online:true,storage,boards:[remote.get('a')],contextId:'tab-C',remote})
  assert.equal(reopened.warnings.length,1)
  assert.equal(reopened.puts.length,0)
  assert.deepEqual(draftNames(),['Edit from B'])
  await reopened.sync.pushSharedBoard('a')
  assert.equal(reopened.puts.length,0,'a foreign tab draft must not be sent over the current graph')
  A.sync.stop();reopened.sync.stop()
})

test('explicit reconciliation exports every tab draft without deleting foreign live keys or hiding a later edit',async()=>{
  const initial=board('a','Server',3)
  const keyA=policy.sharedBoardDraftKey('person','a','tab-A')
  const keyB=policy.sharedBoardDraftKey('person','a','tab-B')
  const olderA=JSON.stringify({conflicted:true,board:board('a','A draft',2)})
  const olderB=JSON.stringify({conflicted:true,board:board('a','B draft',2)})
  const latestB=JSON.stringify({conflicted:true,board:board('a','B later edit',2)})
  const storage=new Map([[keyA,olderA],[keyB,olderB]])
  const h=await harness({storage,boards:[initial],contextId:'tab-C',confirmRecovery:true,
    afterBackup:()=>{storage.set(keyB,latestB)}})
  assert.equal(h.warnings.length,1)
  await h.warnings[0].opts.action.handler()
  await flush()
  assert.equal(h.downloads.length,1)
  const backup=JSON.parse(await h.downloads[0].text())
  assert.deepEqual(backup.drafts.map(item=>item.board.name).sort(),['A draft','B draft'])
  assert.equal(storage.get(keyA),olderA,'recovery does not delete another tab key')
  assert.equal(storage.get(keyB),latestB,'a new edit during recovery stays intact')
  assert.ok(storage.has(keyA+':reconciled'))
  const next=await harness({storage,boards:[initial],contextId:'tab-D'})
  assert.equal(next.warnings.length,1,'the new foreign edit is not covered by the old backup')
  assert.equal(next.puts.length,0)
  next.sync.stop();h.sync.stop()
})

test('authoritative access revocation clears every tab cache for that board, including unknown local role',async()=>{
  const own=policy.sharedBoardDraftKey('person','a','tab-fixture')
  const foreign=policy.sharedBoardDraftKey('person','a','other-tab')
  const unrelated=policy.sharedBoardDraftKey('different-owner','a','other-tab')
  const storage=new Map([[own,'cached'],[foreign,'cached'],[foreign+':recovery:fixture','cached'],[unrelated,'other owner']])
  const h=await harness({storage,boards:[{...board('a','Shared',3),role:null}]})
  h.remote.clear()
  await h.sync.pullSharedBoards()
  assert.equal(h.branchesStore.boards.length,0)
  assert.equal(storage.has(own),false)
  assert.equal(storage.has(foreign),false)
  assert.equal(storage.has(foreign+':recovery:fixture'),false)
  assert.equal(storage.get(unrelated),'other owner')
  h.sync.stop()
})

test('ambiguous shared PUT retries the exact committed packet before publishing later local edits',async()=>{
  const h=await harness({boards:[board('a','Server',0)],lostFirstReply:true})
  h.branchesStore.boards[0].name='First'
  h.notify()
  await h.runTimers()
  assert.equal(h.remote.get('a').name,'First')
  assert.equal(h.branchesStore.boards[0].revision,0)
  h.branchesStore.boards[0].name='Second'
  h.notify()
  // Poll observes our first commit before the retry timer fires.
  await h.sync.pullSharedBoards()
  assert.equal(h.warnings.length,0,'the exact pending own commit is not a foreign conflict')
  await h.runTimers()
  await flush()
  assert.deepEqual(h.puts.map(item=>[item.name,item.revision]),[['First',0],['First',0],['Second',1]])
  assert.equal(h.remote.get('a').name,'Second')
  assert.equal(h.remote.get('a').revision,2)
  assert.equal(h.branchesStore.boards[0].revision,2)
  h.sync.stop()
})

test('dirty board downgraded to viewer keeps its draft and offers reconciliation instead of silent retry',async()=>{
  const h=await harness({boards:[board('a','Server',0,'editor')],online:false})
  h.branchesStore.boards[0].name='My unsent edit'
  h.notify()
  h.remote.get('a').role='viewer'
  h.dependencies.navigator.onLine=true
  await h.sync.pullSharedBoards()
  assert.equal(h.branchesStore.boards[0].role,'viewer')
  assert.equal(h.branchesStore.boards[0].name,'My unsent edit')
  assert.equal(h.warnings.length,1)
  await h.runTimers()
  assert.equal(h.puts.length,0)
  h.sync.stop()
})

test('reload reconstructs exact pending packet and publishes later edits only after its acknowledgement',async()=>{
  const storage=new Map(),initial=board('a','Server',0),remote=new Map([['a',clone(initial)]])
  const h=await harness({storage,boards:[initial],contextId:'same-tab',remote,lostFirstReply:true})
  h.branchesStore.boards[0].name='First'
  h.notify()
  await h.runTimers()
  h.branchesStore.boards[0].name='Second'
  h.notify()
  const draft=JSON.parse(storage.get(policy.sharedBoardDraftKey('person','a','same-tab')))
  assert.equal(draft.pending.name,'First')
  assert.equal(draft.board.name,'Second')
  const persisted=clone(h.branchesStore.boards[0])
  h.sync.stop()
  const reload=await harness({storage,boards:[persisted],contextId:'same-tab',remote})
  await flush();await reload.runTimers();await flush()
  assert.deepEqual(reload.puts.map(item=>[item.name,item.revision]),[['First',0],['Second',1]])
  assert.equal(remote.get('a').name,'Second')
  assert.equal(remote.get('a').revision,2)
  assert.equal(storage.has(policy.sharedBoardDraftKey('person','a','same-tab')),false)
  reload.sync.stop()
})

test('different remote content or revision after ambiguous response never authorizes a blind rebase',async()=>{
  const h=await harness({boards:[board('a','Server',0)],lostFirstReply:true})
  h.branchesStore.boards[0].name='First'
  h.notify();await h.runTimers()
  h.branchesStore.boards[0].name='Second'
  h.notify()
  h.remote.get('a').name='Other writer'
  h.remote.get('a').revision=2
  await h.sync.pullSharedBoards()
  await h.runTimers()
  assert.equal(h.puts.length,1)
  assert.equal(h.remote.get('a').name,'Other writer')
  assert.equal(h.branchesStore.boards[0].name,'Second')
  assert.equal(h.warnings.length,1)
  const draft=JSON.parse(h.storage.get(policy.sharedBoardDraftKey('person','a','tab-fixture')))
  assert.equal(draft.pending.name,'First')
  assert.equal(draft.board.name,'Second')
  h.sync.stop()
})

test('personal/imported graph colliding with an existing shared board ID is not silently replaced',async()=>{
  const local={...board('a','Imported local plan',0),shared:false,role:undefined}
  const server=board('a','Shared server plan',3,'owner')
  const h=await harness({boards:[local],remote:new Map([['a',server]]),confirmRecovery:true})
  assert.equal(h.branchesStore.boards[0].name,'Imported local plan')
  assert.equal(h.branchesStore.boards[0].shared,false)
  assert.equal(h.puts.length,0)
  assert.equal(h.warnings.length,1)
  await h.warnings[0].opts.action.handler()
  await flush()
  assert.equal(h.downloads.length,1)
  const backup=JSON.parse(await h.downloads[0].text())
  assert.equal(backup.latestLocalBoard.name,'Imported local plan')
  assert.equal(h.branchesStore.boards[0].name,'Shared server plan')
  assert.equal(h.branchesStore.boards[0].shared,true)
  assert.equal(h.puts.length,0)
  h.sync.stop()
})

test('personal graph identical to an existing shared board can adopt metadata after a lost share reply',async()=>{
  const local={...board('a','Same',0),shared:false,role:undefined}
  const server=board('a','Same',2,'owner')
  const h=await harness({boards:[local],remote:new Map([['a',server]])})
  assert.equal(h.branchesStore.boards[0].name,'Same')
  assert.equal(h.branchesStore.boards[0].shared,true)
  assert.equal(h.branchesStore.boards[0].revision,2)
  assert.equal(h.warnings.length,0)
  assert.equal(h.puts.length,0)
  h.sync.stop()
})

test('personal workspace replacement cannot clear a disappeared dirty shared-board draft',async()=>{
  const h=await harness({online:false,boards:[board('a','Server',0)]})
  h.branchesStore.boards[0].name='Unsaved shared graph'
  h.notify()
  // Simulate personal workspace restore replacing the local shared graph
  // while the shared sync state still exists.
  h.branchesStore.boards=[]
  h.dependencies.navigator.onLine=true
  await h.sync.pullSharedBoards()
  await h.runTimers()
  assert.equal(h.branchesStore.boards[0].name,'Server')
  assert.equal(h.puts.length,0,'restored remote graph must not be sent as acknowledgement of vanished local edit')
  assert.equal(h.warnings.length,1)
  assert.equal(JSON.parse(h.storage.get(policy.sharedBoardDraftKey('person','a','tab-fixture'))).board.name,'Unsaved shared graph')
  h.sync.stop()
})

test('pause before personal hydration captures unobserved shared edits and restarts without publishing restored stale graph',async()=>{
  const h=await harness({online:false,boards:[board('a','Server',0)]})
  h.branchesStore.boards[0].name='Edit before queued subscription'
  // Deliberately do not run the Pinia subscription callback before pausing.
  const resume=h.sync.pauseForWorkspaceReplacement()
  const draftKey=policy.sharedBoardDraftKey('person','a','tab-fixture')
  assert.equal(JSON.parse(h.storage.get(draftKey)).board.name,'Edit before queued subscription')
  h.branchesStore.boards=[board('a','Restored old graph',0)]
  h.notify()
  h.dependencies.navigator.onLine=true
  h.sync.start()
  assert.equal(h.sync.canUseSharedBoards(),false)
  assert.equal(h.puts.length,0)
  resume();resume()
  await flush();await h.runTimers()
  assert.equal(h.puts.length,0)
  assert.equal(h.warnings.length,1)
  assert.equal(JSON.parse(h.storage.get(draftKey)).board.name,'Edit before queued subscription')
  h.sync.stop()
})

test('stale tab sends its captured expected account, then pauses and retains pending packet when cookie changed',async()=>{
  const h=await harness({boards:[board('a','Server',0)]})
  assert.ok(h.requests.every(request=>request.expected==='person'))
  assert.match(h.streams[0].url,/\/live\?expectedUserId=person$/)
  h.setCookieOwner('other-account')
  h.branchesStore.boards[0].name='Unsaved A edit'
  h.notify()
  await h.runTimers()
  const put=h.requests.find(request=>request.method==='PUT')
  assert.equal(put.expected,'person','do not relabel an A snapshot as the current cookie account')
  assert.equal(h.puts.length,0)
  assert.equal(h.remote.get('a').name,'Server')
  const draft=JSON.parse(h.storage.get(policy.sharedBoardDraftKey('person','a','tab-fixture')))
  assert.equal(draft.board.name,'Unsaved A edit')
  assert.equal(draft.pending.name,'Unsaved A edit')
  assert.equal(h.warnings.some(item=>/Аккаунт изменился/.test(item.message)),true)
  assert.equal(h.sync.canUseSharedBoards(),false)
  assert.equal(h.streams.every(stream=>stream.closed),true)
  const count=h.requests.length
  await h.sync.pullSharedBoards();await h.sync.pushSharedBoard('a');await h.runTimers()
  assert.equal(h.requests.length,count,'identity failure must freeze old queue, not retry as revision conflict')
  h.sync.stop()
})

test('global workspace owner change closes stream and stops requests; unknown workspace cannot start a queue',async()=>{
  const h=await harness({boards:[board('a','Server',0)],online:false})
  h.branchesStore.boards[0].name='Owner A draft';h.notify()
  const key=policy.sharedBoardDraftKey('person','a','tab-fixture')
  const original=h.storage.get(key)
  h.setWorkspaceOwner('other-account')
  h.events.get('storage')({key:PERSONAL_WORKSPACE_OWNER_KEY})
  h.dependencies.navigator.onLine=true
  await h.sync.pullSharedBoards()
  await h.runTimers()
  assert.equal(h.requests.length,0)
  assert.equal(h.storage.get(key),original,'a foreign owner marker never relabels or erases an old tab draft')
  assert.equal(h.sync.canTrackSharedBoards(),false)
  const unknown=await harness({workspaceOwner:null})
  assert.equal(unknown.sync.canTrackSharedBoards(),false)
  assert.equal(unknown.requests.length,0)
  assert.equal(unknown.streams.length,0)
  unknown.sync.stop();h.sync.stop()
})

test('identity switch between list and invite requests never reconciles an empty list from a stale account',async()=>{
  const h=await harness({boards:[board('a','Server',0,'editor')]})
  h.remote.clear()
  h.onListRead(()=>h.setCookieOwner('other-account'))
  await h.sync.pullSharedBoards()
  assert.equal(h.branchesStore.boards.length,1,'no stale authoritative removal after identity failure')
  assert.equal(h.sync.canUseSharedBoards(),false)
  const last=h.requests.at(-1)
  assert.equal(last.url,'/api/boards/invites')
  assert.equal(last.expected,'person')
  h.sync.stop()
})

test('late successful A response after local owner switch cannot advance revision or erase A draft',async()=>{
  const h=await harness({boards:[board('a','Server',0)],holdFirstPut:true})
  h.branchesStore.boards[0].name='A edit'
  h.notify()
  await h.runTimers()
  assert.equal(h.remote.get('a').revision,1,'server accepted A request with A cookie')
  assert.equal(h.branchesStore.boards[0].revision,0)
  const key=policy.sharedBoardDraftKey('person','a','tab-fixture')
  const original=h.storage.get(key)
  h.setWorkspaceOwner('other-account')
  h.events.get('storage')({key:PERSONAL_WORKSPACE_OWNER_KEY})
  h.releasePut();await flush()
  assert.equal(h.branchesStore.boards[0].revision,0,'old acknowledgement belongs to A, not newly selected workspace')
  assert.equal(h.storage.get(key),original)
  assert.equal(h.sync.canUseSharedBoards(),false)
  h.sync.stop()
})

test('queued unobserved edit with changed local owner is not relabeled or falsely declared durable',async()=>{
  const h=await harness({boards:[board('a','Server',0)]})
  h.branchesStore.boards[0].name='Unobserved edit'
  // Marker changes before queued Vue subscription; do not write unknown data
  // under the old owner or tell the user that reloading is safe.
  h.setWorkspaceOwner('other-account')
  h.events.get('storage')({key:PERSONAL_WORKSPACE_OWNER_KEY})
  assert.equal(h.storage.has(policy.sharedBoardDraftKey('person','a','tab-fixture')),false)
  const notice=h.warnings.at(-1)
  assert.match(notice.message,/Не закрывайте вкладку/)
  assert.equal(notice.opts.action,undefined)
  assert.equal(h.sync.canUseSharedBoards(),false)
  h.sync.stop()
})

test('friend invitation uses shared expected owner wrapper and cannot mutate as changed cookie account',async()=>{
  const h=await harness({boards:[board('a','Server',0)]})
  h.setCookieOwner('other-account')
  await assert.rejects(h.sync.inviteFriendToBoard('a','friend-user','person'),error=>binding.isSharedAccountMismatch(error))
  const request=h.requests.at(-1)
  assert.equal(request.url,'/api/boards/a/invite-friend')
  assert.equal(request.expected,'person')
  assert.equal(h.sync.canUseSharedBoards(),false)
  h.sync.stop()
})
