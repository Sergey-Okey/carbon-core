import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, webcrypto } from 'node:crypto'
import { createPersonalSyncJournal, decidePersonalSync, equivalentLegacyWorkspace, personalSyncFingerprint } from '../shared/personalSyncPolicy.ts'
import { parseSyncPayload } from '../server/utils/syncPayload.ts'

const hash = value => createHash('sha256').update(value).digest('hex')
const initial = hash('initial'), local = hash('normalized'), dirty = hash('offline'), remote = hash('peer')
const base = { cloud: initial, local }
const policy = overrides => decidePersonalSync({
  remote: initial, local, tab: base, fresh: false, reset: false, blocked: false, ...overrides,
})
function storage() {
  const values = new Map()
  return { get length() { return values.size }, key: index => [...values.keys()][index] ?? null, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
}

test('ordinary protocol validates its optional baseline independently of guarded Timi commands', () => {
  const owner = 'owner-fixture'
  assert.deepEqual(parseSyncPayload({ userId: owner, tasks: {} }), { userId: owner, tasks: {} })
  assert.equal(parseSyncPayload({ userId: owner, baseFingerprint: initial, tasks: {} }).baseFingerprint, initial)
  assert.throws(() => parseSyncPayload({ userId: owner, baseFingerprint: 'bad' }))
  assert.throws(() => parseSyncPayload({ userId: owner, baseFingerprint: initial, timiRequestId: 'fixture', timiBaseFingerprint: initial }))
  assert.equal(parseSyncPayload({ userId: owner, baseFingerprint: initial, intent: 'reset' }).intent, 'reset')
})

test('offline reload keeps a dirty local draft only against its known base, never a newer peer state', () => {
  assert.equal(policy({local: dirty}), 'push')
  assert.equal(policy({local: dirty, remote}), 'conflict')
  assert.equal(policy({local, remote}), 'pull')
  assert.equal(policy({local: remote, remote}), 'keep')
  assert.equal(policy({local: dirty, blocked: true}), 'conflict')
  assert.equal(policy({tab: undefined, acknowledged: base, local: dirty}), 'conflict')
  assert.equal(policy({tab: undefined, acknowledged: base, local}), 'pull')
  assert.equal(policy({tab: undefined, acknowledged: undefined, local: dirty}), 'conflict')
  assert.equal(policy({tab: undefined, acknowledged: undefined, local: dirty, fresh: true}), 'pull')
})

test('cross-tab acknowledgments never rebase another tab or account; conflicts survive reload', () => {
  const disk = storage(), a = storage(), b = storage()
  const A = createPersonalSyncJournal(a, disk), B = createPersonalSyncJournal(b, disk)
  const owner = 'a'
  A.acknowledge(owner, base)
  B.acknowledge(owner, base)
  A.acknowledge(owner, { cloud: remote, local: remote })
  assert.deepEqual(B.tab(owner), base)
  assert.equal(B.acknowledged(owner).cloud, remote)
  assert.equal(policy({ tab: B.tab(owner), local: dirty, remote }), 'conflict')
  B.block(owner)
  B.saveDraft(owner, {tasks:{tasks:[{id:'one'}]}})
  B.saveDraft(owner, {tasks:{tasks:[{id:'two'}]}})
  const reload = createPersonalSyncJournal(b, disk)
  assert.equal(reload.blocked(owner), true)
  assert.equal(reload.readDraft(owner).tasks.tasks[0].id, 'one')
  assert.equal(reload.readDraft(owner, true).tasks.tasks[0].id, 'two')
  assert.equal(reload.tab('unrelated'), undefined)
  assert.equal(reload.acknowledged('unrelated'), undefined)
  assert.equal(A.blocked(owner), false)
  assert.equal(reload.owner(), owner)
  A.markReset(owner)
  assert.equal(A.resetBaseline(owner), remote)
  A.acknowledge(owner, {cloud: initial, local})
  A.markReset(owner)
  assert.equal(A.resetBaseline(owner), remote, 'explicit intent must never rebase after another ack')
  assert.equal(policy({ reset: true, resetBaseline: remote, tab: A.tab(owner), remote: initial }), 'conflict')
  assert.equal(policy({ reset: true, resetBaseline: initial }), 'push')
  assert.equal(policy({ reset: true, resetBaseline: initial, remote }), 'conflict')
  assert.equal(policy({ reset: true, resetBaseline: undefined }), 'conflict')
})

test('journal verifies storage and fails closed on write failure', () => {
  const disk = storage()
  const noWrite = {...storage(), setItem() {}}
  const journal = createPersonalSyncJournal(noWrite, disk)
  assert.throws(() => journal.acknowledge('owner', base), /not saved/)
  assert.throws(() => journal.block('owner'), /not saved/)
  assert.throws(() => journal.markReset('owner'), /not saved/)
  assert.throws(() => journal.saveDraft('owner', { tasks: {} }), /not saved/)
  assert.throws(() => createPersonalSyncJournal(storage(), noWrite).preserveBackup('owner', {}), /not saved/)
})

test('browser hash agrees with server canonical representation and ignores sync metadata', async () => {
  if (!globalThis.crypto) globalThis.crypto = webcrypto
  const expected = hash('{"tasks":{"a":[2,1],"z":5}}')
  assert.equal(await personalSyncFingerprint({tasks:{z:5,a:[2,1]}, userId:'owner', baseFingerprint:initial}), expected)
})

test('distinct browsing contexts cannot overwrite pending drafts even if opener session storage was copied', () => {
  const disk=storage(), cloned=storage(), original=storage()
  const A=createPersonalSyncJournal(original,disk,'window-a')
  A.acknowledge('owner',base)
  A.saveDraft('owner',{tasks:{tasks:[{id:'a'}]}})
  // The new tab inherited the sessionStorage tab ID, but has its own context.
  cloned.setItem('cof-personal-sync-v2:tab','window-a')
  const B=createPersonalSyncJournal(cloned,disk,'window-b')
  B.saveDraft('owner',{tasks:{tasks:[{id:'b'}]}})
  assert.equal(A.archives('owner')[0].pending,true)
  assert.equal(JSON.parse(A.archives('owner')[0].backup).workspace.tasks.tasks[0].id,'b')
  assert.equal(JSON.parse(B.archives('owner')[0].backup).workspace.tasks.tasks[0].id,'a')
  B.clearDraft('owner')
  assert.equal(B.archives('owner').length,1)
  assert.equal(A.archives('owner').length,0)
})

test('legacy equivalence ignores only valid graph paint counter and backup date', () => {
  const a = { branches: { graphRevision: 1, boards: [{ id: 'b', revision: 1, branches: [{ id: 'x', title: 'plan' }] }] }, settings: { theme: 'dark', lastBackupDate: null }, tasks: { tasks: [{ id: 't', title: 'test' }] } }
  const b = structuredClone(a)
  b.branches.graphRevision = 8
  b.settings.lastBackupDate = '2026-12-28T01:00:00.000Z'
  assert.equal(equivalentLegacyWorkspace(a, b), true)
  const valid = structuredClone(b)
  for (const change of [
    v => v.branches.boards[0].revision = 2,
    v => v.branches.boards[0].branches[0].title = 'other',
    v => v.tasks.tasks[0].title = 'other',
    v => v.settings.theme = 'light',
    v => v.settings.other = true,
    v => v.branches.graphRevision = -1,
    v => v.branches.graphRevision = '8',
    v => v.settings.lastBackupDate = 'not-a-date',
  ]) {
    const edited = structuredClone(valid)
    change(edited)
    assert.equal(equivalentLegacyWorkspace(a, edited), false)
  }
  assert.equal(a.branches.graphRevision, 1)
  assert.equal(a.settings.lastBackupDate, null)
})
