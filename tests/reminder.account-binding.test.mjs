import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { runInNewContext } from 'node:vm'
import { SHARED_EXPECTED_ACCOUNT_HEADER, isExpectedSharedAccountId } from '../shared/sharedAccountBinding.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const compile = (path, dependencies) => {
  const module = { exports: {} }
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } })
  runInNewContext(outputText, { module, exports: module.exports, require: name => dependencies[name], defineEventHandler: fn => fn })
  return module.exports
}
const createError = data => Object.assign(new Error(data.statusMessage), data)
const h3 = { createError, getHeader: (event, name) => event.headers[name], readBody: async event => event.body }
const binding = compile('server/utils/accountMutationBinding.ts', { h3, '../../shared/sharedAccountBinding': { SHARED_EXPECTED_ACCOUNT_HEADER, isExpectedSharedAccountId } })
function fixture(path) {
  const calls = []
  const dependencies = { h3, '../../utils/accountMutationBinding': binding, '../../utils/rateLimit': { enforceRateLimit() {} }, '../../utils/database': { isDatabaseConfigured: () => true }, '../../utils/oauth': { readOAuthSession: () => ({ id: 'fixture-a' }) }, '../../utils/runtimeMode': { requireCloudRuntime() {} }, '../../utils/notificationsStorage': {
    createReminder: async owner => { calls.push(['create',owner]); return 'local-id' },
    listPendingReminders: async owner => { calls.push(['list',owner]); return [] },
    deleteUserReminder: async owner => { calls.push(['delete',owner]); return true },
    snoozeUserReminder: async owner => { calls.push(['snooze',owner]); return true },
  } }
  return { calls, handler: compile('server/api/reminders/' + path, dependencies).default }
}
function event(owner, { duplicate = false, bearer = false } = {}) {
  const headers = {}, rawHeaders = []
  if (owner !== undefined) { headers[SHARED_EXPECTED_ACCOUNT_HEADER] = owner; rawHeaders.push(SHARED_EXPECTED_ACCOUNT_HEADER, owner) }
  if (duplicate) rawHeaders.push(SHARED_EXPECTED_ACCOUNT_HEADER, owner)
  if (bearer) headers.authorization = 'Bearer synthetic'
  return { headers, node: { req: { rawHeaders } }, body: { text: 'Synthetic reminder', at: new Date(Date.now()+3600000).toISOString(), id: 'fixture-id', action: 'remove' } }
}

test('reminder read/create/action reject stale or malformed account binding before storage', async () => {
  for (const path of ['index.get.ts','index.post.ts','action.post.ts']) {
    const f = fixture(path)
    await assert.rejects(() => f.handler(event('fixture-b')), error => error.statusCode === 409)
    await assert.rejects(() => f.handler(event('bad account')), error => error.statusCode === 400)
    await assert.rejects(() => f.handler(event('fixture-a',{duplicate:true})), error => error.statusCode === 400)
    assert.deepEqual(f.calls, [])
  }
})

test('matching header and old native/legacy callers work; existing mandatory cookie route binding is unchanged', async () => {
  for (const path of ['index.get.ts','index.post.ts','action.post.ts']) {
    const f = fixture(path)
    await f.handler(event('fixture-a'))
    await f.handler(event(undefined,{bearer:true}))
    await f.handler(event(undefined))
    assert.equal(f.calls.length, 3)
    assert.ok(f.calls.every(([,owner]) => owner === 'fixture-a'))
  }
  assert.throws(() => binding.requireAccountMutationBinding(event(undefined),'fixture-a'), error => error.statusCode === 409)
  assert.doesNotThrow(() => binding.requireAccountMutationBinding(event(undefined,{bearer:true}),'fixture-a'))
})

test('web calendar and Timi reminder callers include originating account; CORS only allows named routes', () => {
  const calendar = read('composables/useCalendarReminders.ts'), timi = read('composables/useTimi.ts'), cors = read('server/middleware/cors.ts')
  assert.equal((calendar.match(/headers: reminderAccountHeaders\(owner\)/g)||[]).length, 2)
  assert.match(timi, /async function send\(text:[\s\S]*?const owner = currentOwner\(\)/)
  assert.match(timi, /'\/api\/reminders', \{ \.\.\.options, headers: \{ \[SHARED_EXPECTED_ACCOUNT_HEADER\]: owner \}/)
  assert.ok((timi.match(/headers: \{ \[SHARED_EXPECTED_ACCOUNT_HEADER\]: owner \}/g)||[]).length >= 2)
  assert.match(cors, /'\/api\/reminders', '\/api\/reminders\/action'[^\n]*\]\.includes/)
})
