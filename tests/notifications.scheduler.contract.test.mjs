import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  decidePush,
  inQuietHours,
  recordPushSent,
  resetNotificationPolicyState,
  takeQuietDigest,
} from '../server/utils/notificationPolicy.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const scheduler = () => read('server/plugins/40-notification-scheduler.ts')

function clearPolicyEnv() {
  delete process.env.NOTIFICATION_QUIET_START_HOUR
  delete process.env.NOTIFICATION_QUIET_END_HOUR
  delete process.env.NOTIFICATION_BUDGET_NORMAL_PER_HOUR
  resetNotificationPolicyState()
}

test('scheduler passes once a minute and skips overlapping passes', async () => {
  const src = await scheduler()
  assert.match(src, /const SCHEDULER_INTERVAL_MS = 60_000/)
  assert.match(src, /setInterval\([\s\S]*?SCHEDULER_INTERVAL_MS\)/)
  assert.doesNotMatch(src, /setInterval\([^)]*,\s*\d+\)/, 'интервал только из константы 60_000')
  assert.match(src, /if \(busy\) return/)
  assert.match(src, /busy = true/)
  assert.match(src, /busy = false/)
})

test('scheduler cleans the timer on shutdown and never blocks exit', async () => {
  const src = await scheduler()
  assert.match(src, /clearInterval\(timer\)/)
  assert.match(src, /hooks\.hook\('close'/)
  assert.match(src, /timer\.unref/)
})

test('scheduler stays inert in local runtime or without database', async () => {
  const src = await scheduler()
  assert.match(src, /export default defineNitroPlugin/)
  assert.match(src, /if \(isLocalRuntime\(\) \|\| !isDatabaseConfigured\(\)\) return/)
  assert.match(src, /schedulerPass\(new Date\(\)\)[\s\S]*?\.catch\(/,
    'сбой прохода не должен ронять процесс')
})

test('due personal reminders go through the helper and are marked delivered', async () => {
  const src = await scheduler()
  assert.match(src, /listDueReminders\(now\)/)
  assert.match(src, /kind: 'personal-reminder'/)
  assert.match(src, /dedupeKey: `reminder:\$\{reminder\.id\}`/)
  assert.match(src, /finally\s*\{[\s\S]*?markReminderDelivered\(reminder\.id\)/)
})

test('due rules come from storage with weekday mask and timezone', async () => {
  const src = await scheduler()
  assert.match(src, /listDueRules\(now\)/)
  assert.match(src, /timeZone: rule\.timezone/)
  assert.match(src, /finally\s*\{[\s\S]*?markRuleFired\(rule\.id\)/,
    'правило помечается снятым даже при ошибке обработки')
})

test('rule firing goes through the notify helper, budget stays in one place', async () => {
  const src = await scheduler()
  assert.match(src, /notifyWithPush\(\{[\s\S]*?kind: rule\.kind/)
  assert.match(src, /dedupeKey[\s\S]*?buildDedupeKey\(`rule:\$\{rule\.id\}`/)
  assert.match(src, /rule\.dedupeKey \?\? buildDedupeKey/)
  assert.match(src, /timeZone: rule\.timezone,/)
  assert.match(src, /outcome\.action === 'digest'[\s\S]*?digestWatch\.set\(rule\.userId/)
  for (const forbidden of ['emitNotification(', 'decidePush(', 'recordPushSent(', 'sendPushSignal(']) {
    assert.ok(!src.includes(forbidden), `планировщик не тратит бюджет вручную: ${forbidden}`)
  }
})

test('quiet digest is drained once per user through the budget helper', async () => {
  const src = await scheduler()
  assert.match(src, /inQuietHours\(now, timeZone\)/)
  assert.match(src, /digestWatch\.delete\(userId\)[\s\S]*?takeQuietDigest\(userId\)/)
  assert.match(src, /if \(pending <= 0\) continue/)
  assert.match(src, /sendBudgetedPush\(\{[\s\S]*?userId,[\s\S]*?now,/)
  const directSends = src.match(/sendPushSignal\(/g) || []
  assert.equal(directSends.length, 0, 'дайджест обязан идти через helper, а не мимо бюджета')
})

test('daily plans and opted-in guide checks read only data for the account', async () => {
  const src = await scheduler()
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((match) => match[1]).filter(Boolean)
  const allowed = new Set([
    '../utils/database',
    '../utils/aiConfig',
    '../utils/aiMemory',
    '../utils/runtimeMode',
    '../utils/notificationsStorage',
    '../utils/notificationPolicy',
    '../utils/pushSender',
    '../utils/syncStorage',
    '../utils/timiDailyPlan',
    '../utils/timiGuideCheckIn',
    '../utils/timiMomentum',
  ])
  for (const target of imports) {
    assert.ok(allowed.has(target), `планировщик тянет данные из чужого модуля: ${target}`)
  }
  assert.match(src, /const ruleCopy: Record<string, \{ title: string; body: string \}> = \{/)
  assert.match(src, /fallbackCopy/)
  assert.match(src, /if \(rule\.kind === 'daily-plan'\) \{\s*try \{\s*plan = timiDailyPlan\(await readSyncState\(rule\.userId\), now, rule\.timezone\)\s*\} catch/)
  assert.match(src, /body: plan\?\.body \?\? copy\.body,\s*pushBody: plan\?\.pushBody,/)
  assert.match(src, /async function fireGuide[\s\S]*?claimTimiCheckIn\(rule, now\)[\s\S]*?readSyncState\(rule\.userId\)/)
  assert.match(src, /const guide = timiMomentum\(state, now, rule\)\s+if \(!guide\) return/)
  assert.match(src, /dedupeKey: 'timi-guide:' \+ rule.id \+ ':' \+ guide.date/)
  assert.match(src, /body = await generateTimiCheckIn\(config, guide\.context, style\)/)
  assert.match(src, /if \(!body\) return[\s\S]*?await readTimiCheckIn\(rule\.userId\)/)
  assert.match(src, /pushBody: 'Открой уведомления COF/)
  assert.match(src, /slice\(0, GUIDE_PER_PASS\)/)
  assert.doesNotMatch(src, /(?:pushBody|body): state\./)
  assert.doesNotMatch(src, /priority: 'critical'/)
})

test('friend request and acceptance notify the counterparty through the helper, deduped', async () => {
  const request = await read('server/api/friends/request.post.ts')
  assert.match(request, /notifyWithPush\(\{[\s\S]*?userId,[\s\S]*?kind: 'friend_request'/)
  assert.match(request, /actionKind: 'accept-friend'/)
  assert.match(request, /actionId: friendship\.id/)
  assert.match(request, /buildDedupeKey\(`friend_request:\$\{friendship\.id\}`\)/)
  assert.match(request, /userId: friendship\.user\.id[\s\S]*?kind: 'friend_accepted'/)
  assert.doesNotMatch(request, /priority: '(critical|high)'/)

  const accept = await read('server/api/friends/[id]/accept.post.ts')
  assert.match(accept, /notifyWithPush\(\{[\s\S]*?kind: 'friend_accepted'/)
  assert.match(accept, /userId: friendship\.user\.id/)
  assert.match(accept, /buildDedupeKey\(`friend_accepted:\$\{friendship\.id\}`\)/)
  assert.doesNotMatch(accept, /priority: '(critical|high)'/)
})

test('board invite and invite acceptance notify owner and invitee through the helper', async () => {
  const invite = await read('server/api/boards/[id]/invite-friend.post.ts')
  assert.match(invite, /notifyWithPush\(\{[\s\S]*?kind: 'board_invite'/)
  assert.match(invite, /userId: friendUserId/)
  assert.match(invite, /actionKind: 'open-board'/)
  assert.match(invite, /actionId: board\.id/)
  assert.match(invite, /buildDedupeKey\(`board_invite:\$\{board\.id\}:\$\{friendUserId\}`\)/)
  assert.match(invite, /priority: 'normal'/)

  const accepted = await read('server/api/boards/invites/[id].post.ts')
  assert.match(accepted, /notifyWithPush\(\{[\s\S]*?kind: 'board_member_joined'/)
  assert.match(accepted, /board\.ownerId !== session\.id/, 'владелец не получает уведомление о самовступлении')
  assert.match(accepted, /userId: board\.ownerId/)
  assert.match(accepted, /buildDedupeKey\(`board_member_joined:\$\{board\.id\}:\$\{session\.id\}`\)/)
  assert.doesNotMatch(accepted, /priority: '(critical|high)'/)
})

test('notification side effects never fail the triggering request', async () => {
  const handlers = await Promise.all([
    read('server/api/friends/request.post.ts'),
    read('server/api/friends/[id]/accept.post.ts'),
    read('server/api/boards/[id]/invite-friend.post.ts'),
    read('server/api/boards/invites/[id].post.ts'),
  ])
  for (const src of handlers) {
    assert.match(src, /notifyWithPush\(\{[\s\S]*?\}\)\.catch\(\(\) => undefined\)/)
    assert.match(src, /timeZone: null,/)
    for (const forbidden of ['emitNotification(', 'decidePush(', 'recordPushSent(', 'sendPushSignal(', 'countUnread(']) {
      assert.ok(!src.includes(forbidden), `обработчик не должен лезть в ядро доставки: ${forbidden}`)
    }
  }
})

test('quiet hours fold pushes into a digest counter drained on exit', () => {
  resetNotificationPolicyState()
  process.env.NOTIFICATION_QUIET_START_HOUR = '23'
  process.env.NOTIFICATION_QUIET_END_HOUR = '7'
  const at = new Date('2026-01-15T03:30:00Z')
  assert.equal(inQuietHours(at, 'UTC'), true)
  assert.deepEqual(
    decidePush({ userId: 'u-digest', priority: 'normal', now: at, timeZone: 'UTC' }),
    { action: 'digest', reason: 'quiet' },
  )
  decidePush({ userId: 'u-digest', priority: 'normal', now: at, timeZone: 'UTC' })
  assert.equal(takeQuietDigest('u-digest'), 2)
  assert.equal(takeQuietDigest('u-digest'), 0)
  clearPolicyEnv()
})

test('outside quiet hours push verdict passes and the budget bites after record', () => {
  resetNotificationPolicyState()
  process.env.NOTIFICATION_QUIET_START_HOUR = '3'
  process.env.NOTIFICATION_QUIET_END_HOUR = '3'
  process.env.NOTIFICATION_BUDGET_NORMAL_PER_HOUR = '1'
  const at = new Date('2026-01-15T03:30:00Z')
  assert.equal(inQuietHours(at, 'UTC'), false)
  assert.equal(decidePush({ userId: 'u-budget', priority: 'normal', now: at }).action, 'push')
  recordPushSent('u-budget', 'normal', at)
  assert.deepEqual(
    decidePush({ userId: 'u-budget', priority: 'normal', now: at }),
    { action: 'silent', reason: 'budget' },
  )
  clearPolicyEnv()
})

test('scheduler module imports erase cleanly for the type-stripped runner', async () => {
  const mod = await import('../server/utils/notificationPolicy.ts')
  assert.equal(typeof mod.decidePush, 'function')
  assert.equal(typeof mod.takeQuietDigest, 'function')
})
