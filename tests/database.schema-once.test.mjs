import test from 'node:test'
import assert from 'node:assert/strict'
import { ensureSchemaOnce, resetSchemaOnceCache } from '../server/utils/schemaOnce.ts'

function deferred() {
  let resolve
  const promise = new Promise(done => { resolve = done })
  return { promise, resolve }
}

test('schema setup shares one in-flight operation and retries after a failure', async () => {
  resetSchemaOnceCache()
  const gate = deferred()
  let calls = 0
  const initialize = async () => { calls++; await gate.promise; throw Error('DDL failed') }
  const first = ensureSchemaOnce('audit-schema', initialize)
  const second = ensureSchemaOnce('audit-schema', initialize)
  await Promise.resolve()
  const started = calls
  gate.resolve()
  await Promise.all([assert.rejects(first, /DDL failed/), assert.rejects(second, /DDL failed/)])
  assert.equal(started, 1, 'concurrent DDL must run once')
  await ensureSchemaOnce('audit-schema', async () => { calls++ })
  await ensureSchemaOnce('audit-schema', async () => { calls++ })
  assert.equal(calls, 2, 'successful initialization is cached')
})

test('reset cannot let obsolete schema setup mark a new database ready', async () => {
  resetSchemaOnceCache()
  const old = deferred()
  const stale = ensureSchemaOnce('same-schema', async () => { await old.promise })
  resetSchemaOnceCache()
  old.resolve()
  await stale
  let initialized = false
  await ensureSchemaOnce('same-schema', async () => { initialized = true })
  assert.equal(initialized, true)
})
