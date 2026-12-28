import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

function load(file, modules, globals = {}) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  runInNewContext(outputText, { exports, process: { env: {} }, ...globals, require: id => {
    assert.ok(Object.hasOwn(modules, id), 'unexpected module ' + id)
    return modules[id]
  } })
  return exports
}

function fixture() {
  let databaseUrl = 'postgres://fixture:fixture@127.0.0.1/cof_test_a'
  const pools = []
  class Pool {
    constructor() { this.closed = 0; this.run = async () => ({ rows: [] }); pools.push(this) }
    on() { return this }
    end() { this.closed++; return Promise.resolve() }
    query(...args) { return this.run(...args) }
  }
  const database = load('server/utils/database.ts', {
    pg: { Pool }, './schemaOnce': { resetSchemaOnceCache() {} },
  }, { useRuntimeConfig: () => ({ databaseUrl }) })
  const storage = load('server/utils/syncStorage.ts', {
    './database': database,
    './syncPayload': { parseSyncIntent: v => v, isEmptySyncState: () => false },
    './backupStorage': { saveUserBackup: async () => ({ persisted: true }) },
    './schemaOnce': { ensureSchemaOnce: async (_, run) => run() },
    './timiSyncGuard': { workspaceFingerprint: () => 'f'.repeat(64), writeGuardedTimiSync: async () => ({ persisted: true }) },
    './syncWritePolicy': { requiresSyncUpdate: () => false, SYNC_UPDATE_REQUIRED: 'sync-update-required' },
  })
  const move = () => { databaseUrl = 'postgres://fixture:fixture@127.0.0.1/cof_test_b'; database.getDatabase() }
  return { database, storage, pools, move }
}

test('late failed readiness on an old pool cannot retire the newer healthy pool', async () => {
  const { database, storage, pools, move } = fixture()
  database.getDatabase()
  let reject
  pools[0].run = () => new Promise((_, no) => { reject = no })
  const oldProbe = storage.getDatabaseHealth()
  move()
  assert.equal(pools[0].closed, 1)
  reject(Object.assign(Error('old connection failed'), { code: 'ECONNREFUSED' }))
  assert.equal((await oldProbe).reachable, false)
  assert.equal(pools[1].closed, 0)
  assert.equal((await storage.getDatabaseHealth()).reachable, true)
  assert.equal(pools.length, 2)
})

test('ordinary SQL error propagates from writer and does not churn the pool', async () => {
  const { database, storage, pools } = fixture()
  database.getDatabase()
  pools[0].run = async () => { throw Object.assign(Error('synthetic constraint'), { code: '22023' }) }
  await assert.rejects(storage.writeSyncState({ userId:'fixture', baseFingerprint:'f'.repeat(64) }), /synthetic constraint/)
  assert.equal(pools[0].closed, 0)
  // Legacy non-strict read still returns an empty local fallback, not success.
  assert.equal(Object.keys(await storage.readSyncState('fixture')).length, 0)
  assert.equal(pools[0].closed, 0)
  pools[0].run = async () => ({ rows: [] })
  assert.equal((await storage.getDatabaseHealth()).reachable, true)
  assert.equal(pools.length, 1)
})

test('actual connection errors still retire only the current pool and permit recovery', async () => {
  for (const code of ['ECONNRESET','EPIPE','08006','57P01']) {
    const { database, storage, pools } = fixture()
    database.getDatabase()
    pools[0].run = async () => { throw Object.assign(Error('synthetic connection failure'), { code }) }
    assert.equal((await storage.getDatabaseHealth()).reachable, false)
    assert.equal(pools[0].closed, 1, code)
    assert.equal((await storage.getDatabaseHealth()).reachable, true)
    assert.equal(pools.length, 2)
    assert.equal(pools[1].closed, 0)
  }
})
