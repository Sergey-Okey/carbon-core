import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { runInNewContext } from 'node:vm'
import { SHARED_EXPECTED_ACCOUNT_HEADER, isExpectedSharedAccountId } from '../shared/sharedAccountBinding.ts'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
function compile(path, dependencies) {
  const module = { exports: {} }
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext } })
  runInNewContext(outputText, { module, exports: module.exports, require: name => dependencies[name], defineEventHandler: fn => fn })
  return module.exports
}
const h3 = { createError: data => Object.assign(new Error(data.statusMessage), data), getHeader: (event,name) => event.headers[name], getQuery: event => event.query, readBody: async event => event.body }
const binding = compile('server/utils/accountMutationBinding.ts', { h3, '../../shared/sharedAccountBinding': { SHARED_EXPECTED_ACCOUNT_HEADER, isExpectedSharedAccountId } })
function fixture(path) {
  const calls = []
  const record = (operation, result) => async owner => { calls.push([operation,owner]); return result }
  const dependencies = { h3, '../../utils/accountMutationBinding': binding, '../../utils/rateLimit': { enforceRateLimit() {} }, '../../utils/database': { isDatabaseConfigured: () => true }, '../../utils/oauth': { readOAuthSession: () => ({ id: 'a' }) }, '../../utils/runtimeMode': { requireCloudRuntime() {} }, '../../utils/timiGuideCheckIn': { TIMI_CHECK_IN_KIND: 'timi-guide-check-in' }, '../../utils/notificationsStorage': { listNotifications: record('list', []), countUnread: record('unread', 0), clearInbox: record('clear', 1), removeNotification: record('remove', true), markAllRead: record('read', 1), markRead: record('read-one', 1), upsertNotificationRules: record('rules', 1) } }
  return { calls, handler: compile('server/api/notifications/' + path, dependencies).default }
}
function event(owner) {
  const headers = {}, rawHeaders = []
  if (owner !== undefined) { headers[SHARED_EXPECTED_ACCOUNT_HEADER] = owner; rawHeaders.push(SHARED_EXPECTED_ACCOUNT_HEADER,owner) }
  return { headers, node: { req: { rawHeaders } }, query: {}, body: { all: true, rules: [{ kind: 'daily-plan', atTime: '08:00' }] } }
}

test('notifications list, clear, read and rule writes validate a supplied account before storage', async () => {
  for (const path of ['index.get.ts','index.delete.ts','read.post.ts','rules.put.ts']) {
    const f = fixture(path)
    await assert.rejects(() => f.handler(event('b')), err => err.statusCode === 409)
    await assert.rejects(() => f.handler(event('bad account')), err => err.statusCode === 400)
    assert.deepEqual(f.calls, [])
    await f.handler(event('a'))
    await f.handler(event(undefined))
    assert.ok(f.calls.length >= 2)
    assert.ok(f.calls.every(([,owner]) => owner === 'a'))
  }
})
