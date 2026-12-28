import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import ts from 'typescript'

const source = readFileSync(new URL('../server/plugins/40-notification-scheduler.ts', import.meta.url), 'utf8')
const executable = source.includes('export async function schedulerPass') ? source : source + '\nexport { schedulerPass }\n'
const { outputText } = ts.transpileModule(executable, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const now = new Date('2026-12-28T07:00:00Z')
const reminder = { id: 'reminder-fixture', userId: 'owner-fixture', body: 'Synthetic reminder' }
const daily = { id: 'daily-fixture', userId: 'owner-fixture', kind: 'daily-plan', timezone: 'UTC' }

function fixture(options = {}) {
  const events = [], evaluatedAt = []
  const pendingReminders = options.reminders ?? []
  const pendingRules = options.rules ?? []
  const delivered = new Set(), evaluated = new Set()
  const exports = {}
  const modules = {
    '../utils/aiConfig': { readTimiAiConfig: () => { throw Error('AI disabled in fixture') } },
    '../utils/aiMemory': { loadSupportApproach: async () => { throw Error('AI disabled in fixture') } },
    '../utils/database': { isDatabaseConfigured: () => false },
    '../utils/runtimeMode': { isLocalRuntime: () => true },
    '../utils/syncStorage': {
      readSyncState: async () => { try { return await (options.readState ?? (async () => ({ hasPlan: true })))() } catch { return {} } },
      readSyncStateStrict: options.readState ?? (async () => ({ hasPlan: true })),
    },
    '../utils/timiGuideCheckIn': { TIMI_CHECK_IN_KIND: 'timi-guide-check-in' },
    '../utils/timiDailyPlan': { timiDailyPlan: value => value.hasPlan ? { day:'2026-12-28',body:'Synthetic plan',pushBody:'Synthetic preview' } : null },
    '../utils/timiMomentum': { generateTimiCheckIn: () => { throw Error('No AI calls') }, timiMomentum: () => null },
    '../utils/notificationsStorage': {
      claimTimiCheckIn: async () => false, readTimiCheckIn: async () => null,
      listDueReminders: async () => pendingReminders.filter(item => !delivered.has(item.id)),
      listDueRules: async () => pendingRules.filter(item => !evaluated.has(item.id)),
      notifyWithPush: async input => { events.push(['notify', input.dedupeKey]); return options.notify(input) },
      markReminderDelivered: async id => { delivered.add(id); events.push(['delivered',id]); return true },
      markRuleFired: async (id, at) => { evaluatedAt.push(at); evaluated.add(id); events.push(['evaluated',id]); return true },
      sendBudgetedPush: async () => { throw Error('No external push calls') },
    },
    '../utils/notificationPolicy': { inQuietHours: () => false, takeQuietDigest: () => 0 },
  }
  runInNewContext(outputText, { exports, defineNitroPlugin: fn => fn, console:{ warn(){} }, require: id => {
    assert.ok(Object.hasOwn(modules,id),id); return modules[id]
  } })
  return { pass:(at=now)=>exports.schedulerPass(at), events, delivered, evaluated, evaluatedAt }
}
const confirmed = { id: 'durable-inbox-fixture', created: false, action: 'silent' }

test('a transient failed personal reminder remains due and deduped durable retry marks it once', async () => {
  let attempt=0
  const f=fixture({reminders:[reminder], notify: async () => { if(++attempt===1) throw Error('synthetic unavailable'); return confirmed }})
  await f.pass()
  assert.equal(f.delivered.size,0)
  await f.pass()
  await f.pass()
  assert.equal(f.delivered.has(reminder.id),true)
  assert.deepEqual(f.events,[['notify','reminder:'+reminder.id],['notify','reminder:'+reminder.id],['delivered',reminder.id]])
})

test('an empty persistence acknowledgement must not mark a reminder delivered', async () => {
  const f=fixture({reminders:[reminder],notify:async()=>({id:'',created:false,action:'silent'})})
  await f.pass()
  assert.equal(f.delivered.size,0)
})

test('daily-plan storage read failure stays due; successful durable deduped retry marks the rule', async () => {
  let attempts=0
  const f=fixture({rules:[daily],readState:async()=>{if(++attempts===1)throw Error('synthetic DB failure');return {hasPlan:true}},notify:async()=>confirmed})
  await f.pass()
  assert.equal(f.evaluated.size,0)
  assert.equal(f.events.length,0)
  await f.pass()
  assert.equal(f.evaluated.has(daily.id),true)
})

test('daily rule without a durable acknowledgement stays due; legitimate empty plan is evaluated', async () => {
  const notStored=fixture({rules:[daily],notify:async()=>({id:'',created:false,action:'silent'})})
  await notStored.pass()
  assert.equal(notStored.evaluated.size,0)
  const empty=fixture({rules:[daily],readState:async()=>({hasPlan:false}),notify:async()=>{throw Error('no notification needed')}})
  await empty.pass()
  assert.equal(empty.evaluated.has(daily.id),true)
  const legacy=fixture({rules:[{...daily,kind:'legacy-generic'}],notify:async()=>{throw Error('legacy retired')}})
  await legacy.pass()
  assert.equal(legacy.evaluated.has(daily.id),true)
})

test('a daily rule evaluates the captured scheduled date despite completing after midnight', async () => {
  const scheduledAt = new Date('2026-12-28T23:59:59Z')
  const completedAt = new Date('2026-12-29T00:00:01Z')
  let wallClock=scheduledAt
  const f=fixture({rules:[daily],notify:async()=>{ wallClock=completedAt; return confirmed }})
  await f.pass(scheduledAt)
  assert.equal(wallClock,completedAt)
  assert.deepEqual(f.evaluatedAt,[scheduledAt])
})
