import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')
const panel = await read('components/settings/SettingsPanel.vue')
const backup = await read('utils/backup.ts')
const pick = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
const compile = source => ts.transpileModule(source.replaceAll('import.meta.client', 'true'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText

const panelSource = compile(pick(panel, 'type WorkspaceMutationContext =', '</script>') +
  '\nmodule.exports = {importData, restoreAutoBackup, resetAllData};')
function panelFixture({ cloud = true, demo = false } = {}) {
  const events = []
  const authStore = { currentUser: { id: 'fixture-a' }, authMode: cloud ? 'cloud' : 'local', isAuthenticated: true,
    verifySessionIdentity: async id => id === authStore.currentUser?.id }
  const accessStore = { isDemo: demo, wipeLocalWorkspace: () => events.push('wipe') }
  const input = { click() {} }
  const busyAction = { value: null }
  let onConfirm = async () => true
  const module = { exports: {} }
  const context = {
    module, authStore, accessStore, busyAction,
    backupBusy: { get value() { return busyAction.value !== null } },
    backupAvailability: { value: 'ready' },
    canUseServerBackup: { get value() { return !accessStore.isDemo && authStore.isAuthenticated && authStore.authMode !== 'local' } },
    confirm: (...args) => onConfirm(...args),
    document: { createElement: () => input },
    notifyError: () => events.push('error'), warning: () => events.push('warning'), success: () => events.push('success'),
    console: { error() {} },
    window: { location: { reload: () => events.push('reload') } },
    sharedSync: { pauseForWorkspaceReplacement: () => { events.push('pause'); return () => events.push('resume') } },
    browserPersonalSyncJournal: () => ({
      tab: id => ({ cloud: 'verified-' + id }), owner: () => authStore.currentUser?.id,
      blocked: () => false, restoring: () => false,
      preserveBackup: id => events.push('backup:' + id), saveDraft: id => events.push('draft:' + id),
      markReset: id => events.push('reset:' + id),
    }),
    buildWorkspaceSnapshot: () => ({ tasks: { tasks: [{ id: 'fixture-task' }] } }),
    workspaceFromBackupPayload: payload => payload.workspace || null,
    restoreServerWorkspace: async (id, body) => events.push('server:' + id + ':' + (body ? 'import' : 'restore')),
    restoreBackupPayload: () => { events.push('local-import'); return true },
    readAutoBackup: () => ({ version: 1, data: {} }),
    persistWorkspaceStores: () => events.push('persist'), markDemoWorkspaceCleared: () => events.push('demo-cleared'),
  }
  runInNewContext(panelSource, context)
  return { ...module.exports, events, authStore, accessStore, input,
    set onConfirm(handler) { onConfirm = handler },
    async choose(payload, duringRead = () => {}) {
      await input.onchange({ target: { files: [{ text: async () => { duringRead(); return JSON.stringify(payload) } }] } })
    },
  }
}
const validFile = { version: 1, exportedAt: '2026-12-28T08:00:00.000Z', workspace: { tasks: { tasks: [] } } }

test('reset confirmation is bound to the workspace/account selected before confirmation', async () => {
  const f = panelFixture()
  f.onConfirm = async () => { f.authStore.currentUser = { id: 'fixture-b' }; return true }
  await f.resetAllData()
  assert.deepEqual(f.events, [])
})
test('reset validates live owner before preserving backup and wiping; local/demo paths remain usable', async () => {
  const cloud = panelFixture()
  cloud.authStore.verifySessionIdentity = async () => false
  await cloud.resetAllData()
  assert.deepEqual(cloud.events, ['error'])
  const valid = panelFixture()
  await valid.resetAllData()
  assert.deepEqual(valid.events, ['pause', 'backup:fixture-a', 'draft:fixture-a', 'reset:fixture-a', 'wipe', 'persist', 'reload', 'resume'])
  const local = panelFixture({cloud:false})
  await local.resetAllData()
  assert.deepEqual(local.events, ['pause', 'wipe', 'persist', 'reload', 'resume'])
  const demo = panelFixture({demo:true})
  await demo.resetAllData()
  assert.deepEqual(demo.events, ['pause', 'wipe', 'demo-cleared', 'persist', 'reload', 'resume'])
})
test('cloud import never falls back to local restore and does not cross account change during read or confirmation', async () => {
  const missing = panelFixture()
  missing.importData()
  await missing.choose({version:1,data:{}})
  assert.deepEqual(missing.events,['error'])
  const switched = panelFixture()
  switched.importData()
  await switched.choose(validFile,()=>{switched.authStore.currentUser={id:'fixture-b'}})
  assert.deepEqual(switched.events,['error'])
  const confirmed = panelFixture()
  confirmed.importData()
  confirmed.onConfirm=async()=>{confirmed.authStore.currentUser={id:'fixture-b'};return true}
  await confirmed.choose(validFile)
  assert.deepEqual(confirmed.events,[])
  const allowed = panelFixture()
  allowed.importData()
  await allowed.choose(validFile)
  assert.deepEqual(allowed.events,['server:fixture-a:import'])
  const local = panelFixture({cloud:false})
  local.importData()
  await local.choose(validFile)
  assert.deepEqual(local.events,['pause','local-import','success','reload','resume'])
})
test('automatic backup restore confirmation remains account-bound', async()=>{
  const f=panelFixture()
  f.onConfirm=async()=>{f.authStore.currentUser={id:'fixture-b'};return true}
  await f.restoreAutoBackup()
  assert.deepEqual(f.events,[])
})

function backupFixture() {
  const module={exports:{}}, writes=[]
  const auth={isAuthenticated:true,currentUser:{id:'fixture-a'},authMode:'cloud'}
  const journalState={owner:'fixture-a',legacy:null,blocked:false,restoring:false,tab:true}
  let workspace={tasks:{tasks:[{id:'fixture-task-a'}]}}
  const storage=new Map([['carbon-users','[{"id":"fixture","password":"synthetic-hash"}]'],['carbon-auth','{"currentUser":{"id":"fixture"}}'],['carbon-onboarding','{"done":true}']])
  const disk={
    getItem:key=>storage.get(key)??null,
    setItem:(key,value)=>{writes.push(key);storage.set(key,value)},
    removeItem:key=>{writes.push(key);storage.delete(key)},
  }
  const source=compile(pick(backup,'export const ACCOUNT_BACKUP_KEYS','export function buildWorkspaceSnapshot')+
    pick(backup,'function scopedAutoBackupKey','export function hydrateStoresFromWorkspace')+
    pick(backup,'export function restoreBackupPayload','export function markBackupImportPending')+
    backup.slice(backup.indexOf('export function workspaceFromBackupPayload'))+
    '\nmodule.exports={buildBackupPayload,saveAutoBackup,readAutoBackup,restoreBackupPayload,workspaceFromBackupPayload}')
  runInNewContext(source,{module, exports:module.exports, ACCESS_DATA_KEYS:['carbon-tasks','carbon-calendar-events','carbon-user','carbon-ui'],
    localStorage:disk,accessAwareStorage:disk,sessionStorage:{setItem(){}},BACKUP_IMPORT_FLAG:'fixture-import',
    AUTO_BACKUP_KEY:'carbon-autobackup-latest',useAuthStore:()=>auth,
    browserPersonalSyncJournal:()=>({owner:()=>journalState.owner,legacyOwnerHint:()=>journalState.legacy,
      tab:()=>journalState.tab?{}:undefined,blocked:()=>journalState.blocked,restoring:()=>journalState.restoring}),
    persistentUIState:v=>v,buildWorkspaceSnapshot:()=>workspace,
    hydrateStoresFromWorkspace:()=>{},hydrateStoresFromBackupData:()=>{},persistWorkspaceStores:()=>{},
  })
  return {...module.exports,storage,writes,auth,journalState,set workspace(value){workspace=value}}
}
test('new backups omit local account records; legacy restore never rewrites authentication or user credential storage',()=>{
  const f=backupFixture(), exported=f.buildBackupPayload()
  assert.equal(Object.hasOwn(exported.data,'carbon-auth'),false)
  assert.equal(Object.hasOwn(exported.data,'carbon-users'),false)
  assert.equal(Object.hasOwn(exported.data,'carbon-onboarding'),true)
  const beforeAuth=f.storage.get('carbon-auth'),beforeUsers=f.storage.get('carbon-users')
  assert.equal(f.restoreBackupPayload({version:1,exportedAt:'fixture',data:{'carbon-auth':{currentUser:{id:'other-fixture'}},'carbon-users':[], 'carbon-tasks':{tasks:[]}}}),true)
  assert.equal(f.storage.get('carbon-auth'),beforeAuth)
  assert.equal(f.storage.get('carbon-users'),beforeUsers)
  assert.equal(f.writes.includes('carbon-auth')||f.writes.includes('carbon-users'),false)
})
test('legacy calendar backup parsed, malformed and unsupported snapshots cannot become empty cloud replacement',()=>{
  const f=backupFixture()
  assert.equal(f.workspaceFromBackupPayload({version:1,data:{'carbon-calendar-events':{events:[{id:'fixture-event'}]}}}).calendarEvents.events[0].id,'fixture-event')
  assert.equal(f.workspaceFromBackupPayload({version:1,workspace:{unrecognized:{x:1}}}),null)
  assert.equal(f.workspaceFromBackupPayload({version:1,workspace:{tasks:[]}}),null)
})

test('verified owner-scoped auto backup is isolated across account switch and reload; old legacy bytes are untouched',()=>{
  const f=backupFixture(), legacy='legacy-unscoped-fixture'
  f.storage.set('carbon-autobackup-latest',legacy)
  assert.ok(f.saveAutoBackup('fixture-a'))
  const savedA=f.storage.get('carbon-autobackup-latest:v2:fixture-a')
  assert.equal(f.readAutoBackup().workspace.tasks.tasks[0].id,'fixture-task-a')
  f.auth.currentUser={id:'fixture-b'}  // newly authenticated while local workspace is still A
  assert.equal(f.saveAutoBackup('fixture-b'),null)
  assert.equal(f.readAutoBackup(),null)
  assert.throws(()=>f.buildBackupPayload(),/Сначала подтвердите/)
  assert.equal(f.storage.get('carbon-autobackup-latest:v2:fixture-a'),savedA)
  f.journalState.owner='fixture-b';f.workspace={tasks:{tasks:[{id:'fixture-task-b'}]}}
  assert.ok(f.saveAutoBackup('fixture-b'))
  assert.equal(f.readAutoBackup().workspace.tasks.tasks[0].id,'fixture-task-b')
  f.auth.currentUser={id:'fixture-a'};f.journalState.owner='fixture-a'
  // Returning to A reads its existing durable copy; B and old global key remain unchanged.
  assert.equal(f.readAutoBackup().workspace.tasks.tasks[0].id,'fixture-task-a')
  assert.equal(f.storage.get('carbon-autobackup-latest'),legacy)
  f.journalState.blocked=true
  assert.equal(f.saveAutoBackup('fixture-a'),null)
  assert.equal(f.readAutoBackup(),null)
  f.journalState.blocked=false;f.journalState.restoring=true
  assert.equal(f.saveAutoBackup('fixture-a'),null)
})
test('unproven local-only workspace can still be exported manually, but never claims a legacy automatic copy',()=>{
  const f=backupFixture()
  f.auth.authMode='local';f.journalState.owner=null;f.journalState.tab=false
  f.storage.set('carbon-autobackup-latest','unowned-legacy-fixture')
  assert.ok(f.buildBackupPayload().workspace)
  assert.equal(f.saveAutoBackup('fixture-a'),null)
  assert.equal(f.readAutoBackup(),null)
  assert.equal(f.storage.get('carbon-autobackup-latest'),'unowned-legacy-fixture')
})
