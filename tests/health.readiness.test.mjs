import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import { createApp, toNodeListener, defineEventHandler } from 'h3'

const source = await readFile(new URL('../server/api/health.get.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})

// Run the actual handler through H3 on an ephemeral loopback port. Replace
// storage/config/OAuth probes only; no real service or secret is contacted.
async function probe(t, fixture) {
  const exports = {}
  const calls = { rate: 0, database: 0, schema: 0 }
  let clock = Date.now()
  class FixtureDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock])) }
    static now() { return clock }
  }
  const modules = {
    '../utils/rateLimit': { enforceRateLimit: (_, key, max, interval) => {
      assert.deepEqual([key, max, interval], ['health', 60, 60_000])
      calls.rate++
    } },
    '../utils/syncStorage': { getDatabaseHealth: async () => {
      calls.database++
      if (fixture.concurrent) await new Promise(resolve => setTimeout(resolve, 20))
      return fixture.database
    } },
    '../utils/oauth': { getOAuthProviders: () => ({ google: false, yandex: false }) },
    '../utils/ensureSchema': { ensureAllSchemas: async () => {
      calls.schema++
      if (fixture.schemaError) throw Error('synthetic schema failure')
      return fixture.schema
    } },
    '../utils/database': { isDatabaseConfigured: () => fixture.database.configured },
    '../utils/authStorage': { isAuthDatabaseConfigured: () => fixture.database.configured && (fixture.authConfigured ?? true) },
    '../utils/runtimeMode': { getRuntimeMode: () => fixture.runtime },
    '../utils/turnstile': { getPublicSiteKey: () => '' },
  }
  runInNewContext(outputText, { exports, defineEventHandler, Date: FixtureDate, require: id => {
    assert.ok(Object.hasOwn(modules, id), `unexpected import: ${id}`)
    return modules[id]
  } })
  const app = createApp()
  app.use('/api/health', exports.default)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/health`
  const responses = await Promise.all(Array.from({ length: fixture.concurrent ? 3 : 1 }, () => fetch(url)))
  const payload = await responses[0].json()
  assert.equal(responses[0].status, 200)
  for (const response of responses.slice(1)) {
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), payload)
  }
  const cachedResponse = await fetch(url)
  assert.equal(cachedResponse.status, 200)
  assert.deepEqual(await cachedResponse.json(), payload)
  assert.equal(calls.rate, responses.length + 1, 'all cache hits and concurrent requests remain rate-limited')
  assert.equal(calls.database, 1, 'cached and concurrent requests do not repeat health probes')
  if (fixture.concurrent) {
    clock += 10_001
    const expired = await Promise.all([fetch(url), fetch(url), fetch(url)])
    const bodies = await Promise.all(expired.map(response => response.json()))
    assert.equal(calls.database, 2, 'expired cache admits one new probe')
    assert.equal(calls.rate, 7)
    assert.deepEqual(bodies[0], bodies[1])
    assert.deepEqual(bodies[0], bodies[2])
    assert.notEqual(bodies[0].timestamp, payload.timestamp)
  }
  return { payload, calls }
}

const noDb = { configured: false, reachable: false }
const reachable = { configured: true, reachable: true }

test('production without configured database is degraded', async t => {
  const { payload, calls } = await probe(t, { runtime: 'production', database: noDb })
  assert.equal(payload.status, 'degraded')
  assert.equal(payload.runtime, 'production')
  assert.equal(payload.authReady, false)
  assert.equal(payload.mode, 'local')
  assert.deepEqual(payload.schema, { ok: false, reason: 'not-configured' })
  assert.equal(payload.sharedBoards, false)
  assert.equal(calls.schema, 0)
})

test('intentional local runtime without database remains healthy', async t => {
  const { payload, calls } = await probe(t, { runtime: 'local', database: noDb })
  assert.equal(payload.status, 'ok')
  assert.equal(payload.runtime, 'local')
  assert.equal(payload.mode, 'local')
  assert.deepEqual(payload.schema, { ok: false, reason: 'not-configured' })
  assert.equal(payload.sharedBoards, false)
  assert.equal(calls.schema, 0)
})

for (const runtime of ['production', 'local']) {
  test(`${runtime} configured database with failed schema readiness is degraded`, async t => {
    const schema = { ok: false, reason: 'unavailable' }
    const { payload, calls } = await probe(t, { runtime, database: reachable, schema })
    assert.equal(payload.status, 'degraded')
    assert.equal(payload.runtime, runtime)
    assert.equal(payload.mode, 'database')
    assert.deepEqual(payload.database, reachable)
    assert.deepEqual(payload.schema, schema)
    assert.equal(payload.sharedBoards, false)
    assert.equal(calls.schema, 1)
  })
}

test('production with reachable database and ready schema is healthy', async t => {
  const schema = { ok: true, reason: 'ready' }
  const { payload, calls } = await probe(t, { runtime: 'production', database: reachable, schema })
  assert.equal(payload.status, 'ok')
  assert.equal(payload.runtime, 'production')
  assert.equal(payload.mode, 'database')
  assert.deepEqual(payload.database, reachable)
  assert.deepEqual(payload.schema, schema)
  assert.equal(payload.sharedBoards, true)
  assert.equal(calls.schema, 1)
})

test('production with unreachable configured database stays degraded without schema work', async t => {
  const database = { configured: true, reachable: false }
  const { payload, calls } = await probe(t, { runtime: 'production', database })
  assert.equal(payload.status, 'degraded')
  assert.deepEqual(payload.database, database)
  assert.equal(payload.schema.ok, false)
  assert.equal(payload.sharedBoards, false)
  assert.equal(calls.schema, 0)
})

test('schema probe throwing stays degraded', async t => {
  const { payload, calls } = await probe(t, { runtime: 'production', database: reachable, schemaError: true })
  assert.equal(payload.status, 'degraded')
  assert.deepEqual(payload.schema, { ok: false, reason: 'error' })
  assert.equal(payload.sharedBoards, false)
  assert.equal(calls.schema, 1)
})


test('production with healthy database but unavailable session configuration is degraded', async t => {
  const { payload } = await probe(t, { runtime: 'production', database: reachable, schema: { ok: true, reason: 'ready' }, authConfigured: false })
  assert.equal(payload.status, 'degraded')
  assert.equal(payload.authReady, false)
  assert.equal(payload.sharedBoards, false)
  assert.equal(payload.schema.ok, true)
})

test('local database mode still permits intentional local runtime without cloud session', async t => {
  const { payload } = await probe(t, { runtime: 'local', database: reachable, schema: { ok: true, reason: 'ready' }, authConfigured: false })
  assert.equal(payload.status, 'ok')
  assert.equal(payload.authReady, true)
})

test('parallel cold and expired-cache monitor requests share one readiness probe per refresh', async t => {
  const { calls } = await probe(t, { runtime: 'production', database: reachable, schema: { ok: true, reason: 'ready' }, concurrent: true })
  assert.equal(calls.database, 2)
  assert.equal(calls.schema, 2)
})
