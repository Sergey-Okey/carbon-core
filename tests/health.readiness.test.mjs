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
  const modules = {
    '../utils/rateLimit': { enforceRateLimit: (_, key, max, interval) => {
      assert.deepEqual([key, max, interval], ['health', 60, 60_000])
      calls.rate++
    } },
    '../utils/syncStorage': { getDatabaseHealth: async () => { calls.database++; return fixture.database } },
    '../utils/oauth': { getOAuthProviders: () => ({ google: false, yandex: false }) },
    '../utils/ensureSchema': { ensureAllSchemas: async () => {
      calls.schema++
      if (fixture.schemaError) throw Error('synthetic schema failure')
      return fixture.schema
    } },
    '../utils/database': { isDatabaseConfigured: () => fixture.database.configured },
    '../utils/runtimeMode': { getRuntimeMode: () => fixture.runtime },
    '../utils/turnstile': { getPublicSiteKey: () => '' },
  }
  runInNewContext(outputText, { exports, defineEventHandler, require: id => {
    assert.ok(Object.hasOwn(modules, id), `unexpected import: ${id}`)
    return modules[id]
  } })
  const app = createApp()
  app.use('/api/health', exports.default)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = `http://127.0.0.1:${server.address().port}/api/health`
  const response = await fetch(url)
  assert.equal(response.status, 200)
  const payload = await response.json()
  const cachedResponse = await fetch(url)
  assert.equal(cachedResponse.status, 200)
  assert.deepEqual(await cachedResponse.json(), payload)
  assert.equal(calls.rate, 2, 'cache hits remain rate-limited')
  assert.equal(calls.database, 1, 'cached requests do not repeat health probes')
  return { payload, calls }
}

const noDb = { configured: false, reachable: false }
const reachable = { configured: true, reachable: true }

test('production without configured database is degraded', async t => {
  const { payload, calls } = await probe(t, { runtime: 'production', database: noDb })
  assert.equal(payload.status, 'degraded')
  assert.equal(payload.runtime, 'production')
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
