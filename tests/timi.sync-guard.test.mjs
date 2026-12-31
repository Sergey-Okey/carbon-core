import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createTimiSyncGate, revertTimiDelta } from '../shared/timiSyncGuard.ts'

function storage() {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: key => values.delete(key) }
}

test('pending tagged publish blocks ordinary sync, conflict survives reload and is owner isolated', async () => {
  const disk = storage()
  const gate = createTimiSyncGate(() => disk)
  const calls = []
  gate.register(async (...args) => { calls.push(args); return 'conflict' }, async () => 'a'.repeat(64))
  assert.equal(gate.begin('alice', 'request-a'), true)
  assert.equal(gate.active('alice'), true)
  assert.equal(gate.active('bob'), false)
  assert.equal(gate.begin('alice', 'request-b'), false)
  const base = await gate.prepare('alice', 'request-a')
  assert.equal(await gate.publish('alice', 'request-a', base), 'conflict')
  assert.deepEqual(calls, [['alice', 'request-a', 'a'.repeat(64)]])
  assert.equal(gate.blocked('alice'), true)
  const restarted = createTimiSyncGate(() => disk)
  assert.equal(restarted.blocked('alice'), true)
  assert.equal(restarted.active('bob'), false)
  assert.equal(await restarted.publish('alice', 'request-a', base), 'unavailable')
  assert.equal(restarted.recover('alice', 'wrong'), false)
  assert.equal(restarted.recover('alice', 'request-a'), true)
  assert.equal(restarted.active('alice'), false)
})

test('successful tagged publish releases its own marker, replay success pauses until reconciliation', async () => {
  const disk = storage()
  const gate = createTimiSyncGate(() => disk)
  gate.register(async () => 'persisted', async () => 'b'.repeat(64))
  assert.ok(gate.begin('alice', 'r'))
  const base = await gate.prepare('alice', 'r')
  assert.equal(await gate.publish('alice', 'r', base), 'persisted')
  assert.equal(gate.active('alice'), false)
  gate.register(async () => 'persisted-paused', async () => 'c'.repeat(64))
  assert.ok(gate.begin('alice', 'replay'))
  assert.equal(await gate.publish('alice', 'replay', await gate.prepare('alice', 'replay')), 'persisted-paused')
  assert.equal(gate.blocked('alice'), true)
})

test('three-way rollback restores rejected fields and deletions without removing later edits or added entities', () => {
  const prior = [{ id: 'existing', title: 'old', description: 'old description' }, { id: 'removed', title: 'recover' }]
  const optimistic = [{ id: 'existing', title: 'Timi', description: 'old description' }, { id: 'created', title: 'Timi created' }]
  const current = [{ id: 'existing', title: 'Timi', description: 'manual edit' }, { id: 'created', title: 'Timi created' }, { id: 'manual', title: 'manual task' }]
  const restored = revertTimiDelta(prior, optimistic, current)
  assert.deepEqual(restored, [{ id: 'existing', title: 'old', description: 'manual edit' }, { id: 'manual', title: 'manual task' }, { id: 'removed', title: 'recover' }])
  const modifiedDraft = revertTimiDelta([], [{ id: 'timi', title: 'new' }], [{ id: 'timi', title: 'manual later edit' }])
  assert.deepEqual(modifiedDraft, [{ id: 'timi', title: 'manual later edit' }])
})

test('web publisher uses canonical baseline and one immutable tagged body; ordinary sync cannot bypass marker', async () => {
  const app = await readFile(new URL('../app.vue', import.meta.url), 'utf8')
  assert.ok(app.includes("timiSyncFingerprintInput(buildCloudWorkspaceSnapshot({ persist: false }))"))
  assert.ok(app.includes("timiRequestId: requestId, timiBaseFingerprint: baseFingerprint"))
  assert.ok(app.includes("if (guardOwner && (timiSyncGate.active(guardOwner) || recoveringPersonalSync)) return false"))
  assert.ok(app.includes("if (timiSyncGate.active(requestUserId)) return false"))
  assert.ok(app.includes("if (getSyncErrorStatus(error) === 409)"))
  assert.ok(app.includes("retry: 0, timeout: 15_000, body"))
})

test('another tab cannot recover a Timi request while the original tab is still applying it', async () => {
  const disk = storage()
  const origin = createTimiSyncGate(() => disk)
  const peer = createTimiSyncGate(() => disk)
  assert.ok(origin.begin('alice', 'live'))
  try {
    assert.equal(peer.blocked('alice'), true)
    assert.equal(await peer.canRecover('alice', 'live'), false)
    origin.block('alice', 'live')
    assert.equal(await peer.canRecover('alice', 'wrong'), false)
    assert.equal(await peer.canRecover('alice', 'live'), true)
  } finally {
    origin.cancel('alice', 'live')
  }
})
