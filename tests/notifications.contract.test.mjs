import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

const funcBody = (src, name) => {
  const match = src.match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `в исходнике нет функции ${name}`)
  return match[0]
}

test('notification tables live in the all-core ensure block', async () => {
  const schema = await read('server/utils/ensureSchema.ts')
  const blockStart = schema.indexOf("ensureSchemaOnce('all-core'")
  assert.ok(blockStart >= 0, 'нет блока ensureSchemaOnce(all-core)')
  const block = schema.slice(blockStart)

  assert.match(block, /CREATE TABLE IF NOT EXISTS cof_notifications \(/)
  assert.match(block, /dedupe_key TEXT/)
  assert.match(block, /priority TEXT NOT NULL DEFAULT 'normal'/)
  assert.match(block, /read_at TIMESTAMPTZ/)
  assert.match(block, /push_sent_at TIMESTAMPTZ/)
  assert.match(block, /ON cof_notifications \(user_id, created_at DESC\)/)
  assert.match(block, /CREATE UNIQUE INDEX IF NOT EXISTS cof_notifications_dedupe_uidx/)
  assert.match(block, /ON cof_notifications \(user_id, dedupe_key\)[\s\S]*?WHERE dedupe_key IS NOT NULL/)

  assert.match(block, /CREATE TABLE IF NOT EXISTS cof_push_subscriptions \(/)
  assert.match(block, /endpoint TEXT NOT NULL UNIQUE/)
  assert.match(block, /p256dh TEXT NOT NULL/)
  assert.match(block, /auth TEXT NOT NULL/)
  assert.match(block, /last_error_at TIMESTAMPTZ/)

  assert.match(block, /CREATE TABLE IF NOT EXISTS cof_notification_rules \(/)
  assert.match(block, /weekday_mask INTEGER NOT NULL DEFAULT 127/)
  assert.match(block, /enabled BOOLEAN NOT NULL DEFAULT TRUE/)
  assert.match(block, /timezone TEXT/)
  assert.match(block, /CREATE UNIQUE INDEX IF NOT EXISTS cof_notification_rules_user_kind_time_uidx/)
  assert.match(block, /ON cof_notification_rules \(user_id, kind, at_time\)/)
})

test('emitNotification is the single writer into the feed', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const inserts = storage.match(/INSERT INTO cof_notifications/g) || []
  assert.equal(inserts.length, 1, 'лента должна писаться только через emitNotification')

  const emit = funcBody(storage, 'emitNotification')
  assert.match(emit, /INSERT INTO cof_notifications/)
  const deleteFeed = (storage.match(/DELETE FROM cof_notifications/g) || []).length
  assert.ok(deleteFeed >= 2, 'чисткой ленты занимаются removeNotification и clearInbox')
})

test('emit dedupes on the database level and reports created flag', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const emit = funcBody(storage, 'emitNotification')

  assert.match(emit, /dedupeKey/)
  assert.match(emit, /normalizePriority\(input\.priority\)/)
  assert.match(emit, /ON CONFLICT \(user_id, dedupe_key\) WHERE dedupe_key IS NOT NULL/)
  assert.match(emit, /DO NOTHING/)
  assert.match(emit, /created: true/)
  assert.match(emit, /created: false/)
})

test('user scoped readers and mutators filter by user id', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')

  for (const name of [
    'listNotifications',
    'countUnread',
    'listPushSubscriptions',
  ]) {
    assert.match(funcBody(storage, name), /user_id = \$\{owner\}/, `${name} без фильтра по user_id`)
  }

  for (const name of ['markRead', 'markAllRead']) {
    assert.match(
      funcBody(storage, name),
      /UPDATE cof_notifications[\s\S]*?WHERE user_id = \$\{owner\}/,
      `${name} без фильтра по user_id`,
    )
  }

  for (const name of ['removeNotification', 'clearInbox']) {
    assert.match(
      funcBody(storage, name),
      /DELETE FROM cof_notifications[\s\S]*?WHERE user_id = \$\{owner\}/,
      `${name} без фильтра по user_id`,
    )
  }

  assert.match(funcBody(storage, 'removePushSubscription'), /WHERE user_id = \$\{owner\} AND endpoint/)
  assert.match(funcBody(storage, 'addPushSubscription'), /\(id, user_id, endpoint, p256dh, auth, user_agent\)/)
  assert.match(funcBody(storage, 'upsertNotificationRules'), /VALUES \(\$\{randomUUID\(\)\}, \$\{owner\}/)
})

test('queries stay parameterized without string building', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  assert.doesNotMatch(storage, /sql\s*\(/, 'запросы идут только через tagged-template sql`...`')
  assert.doesNotMatch(storage, /\.query\(/)
  assert.doesNotMatch(storage, /strings\.raw/)
  assert.doesNotMatch(storage, /'\s*\+\s*(owner|userId|target|endpoint|dedupeKey)/)
  assert.doesNotMatch(storage, /(owner|userId|target|endpoint|dedupeKey)\s*\+\s*'/)
  assert.match(funcBody(storage, 'markRead'), /= ANY\(\$\{clean\.slice\(0, IDS_MAX\)\}::text\[\]\)/)
})

test('feed listing is capped and cursor based', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const list = funcBody(storage, 'listNotifications')
  assert.match(list, /Math\.min\(requested, LIST_MAX\)/)
  assert.match(list, /created_at < \$\{before\}::timestamptz/)
  assert.match(list, /ORDER BY created_at DESC/)
  assert.match(list, /LIMIT \$\{limit\}/)
  assert.match(list, /NOT \$\{Boolean\(options\.unreadOnly\)\}/)
})

test('due rules are evaluated by weekday mask, local time and fired date', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const due = funcBody(storage, 'listDueRules')
  assert.match(due, /r\.enabled = TRUE/)
  assert.match(due, /weekday_mask >> \(EXTRACT\(DOW FROM/)
  assert.match(due, /AT TIME ZONE COALESCE\(r\.timezone, 'UTC'\)/)
  assert.match(due, /r\.at_time::time <=/)
  assert.match(due, /last_fired_at[\s\S]*?::date\s*<[\s\S]*?::date/)

  assert.match(funcBody(storage, 'markRuleFired'), /UPDATE cof_notification_rules\s+SET last_fired_at = NOW\(\)/)
  assert.match(
    funcBody(storage, 'upsertNotificationRules'),
    /ON CONFLICT \(user_id, kind, at_time\) DO UPDATE SET/,
  )
})

test('due rule scan is limited per pass and rule count per user is capped', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  assert.match(storage, /const DUE_RULES_PASS_LIMIT = 500/)
  const due = funcBody(storage, 'listDueRules')
  assert.match(due, /LIMIT \$\{DUE_RULES_PASS_LIMIT\}/)

  const upsert = funcBody(storage, 'upsertNotificationRules')
  assert.match(upsert, /FROM cof_notification_rules[\s\S]*?WHERE user_id = \$\{owner\}/)
  assert.match(upsert, /if \(total >= RULES_MAX\) continue/)
})

test('push budget is consumed in one helper: decide before send, record after', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const budget = funcBody(storage, 'sendBudgetedPush')
  assert.match(budget, /decidePush\(\{[\s\S]*?userId: owner,/)
  assert.ok(budget.indexOf('decidePush(') < budget.indexOf('sendPushSignal('),
    'решение политики должно предшествовать отправке')
  assert.ok(budget.indexOf('sendPushSignal(') < budget.indexOf('recordPushSent('),
    'бюджет потребляется только после попытки отправки')
  assert.match(budget, /verdict\.action !== 'push'\) return \{ action: verdict\.action, sent: false \}/)

  assert.equal((storage.match(/decidePush\(/g) || []).length, 1,
    'decidePush вызывается только из sendBudgetedPush')
  assert.equal((storage.match(/recordPushSent\(/g) || []).length, 1,
    'бюджет потребляет только sendBudgetedPush')
  assert.equal((storage.match(/sendPushSignal\(/g) || []).length, 1,
    'пуш уходит только через sendBudgetedPush')
})

test('notifyWithPush is the single entry for events that may push', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const helper = funcBody(storage, 'notifyWithPush')
  assert.match(helper, /emitNotification\(input\)/)
  assert.match(helper, /if \(!emitted\.created\) return \{ id: emitted\.id, created: false, action: 'silent' \}/)
  assert.match(helper, /sendBudgetedPush\(\{[\s\S]*?notificationId: emitted\.id,/)
  assert.match(helper, /title: input\.title,/)
  assert.match(helper, /body: input\.body,/)
  assert.match(helper, /action: outcome\.action/)
})

test('push payload carries the notification copy and the service worker shows it', async () => {
  const sender = await read('server/utils/pushSender.ts')
  assert.match(sender, /options\.title/)
  assert.match(sender, /options\.body/)

  const sw = await read('public/sw.js')
  assert.match(sw, /showNotification\(signal\.title \|\| 'COF Board'/)
  assert.match(sw, /body: signal\.body \|\| `Новых уведомлений: \$\{signal\.unread\}`/)
  assert.match(sw, /title: signal\.title,/)
  assert.match(sw, /body: signal\.body,/)
})

test('stale push endpoints are dropped by endpoint for 404 and 410', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  assert.match(
    funcBody(storage, 'dropPushSubscriptionByEndpoint'),
    /DELETE FROM cof_push_subscriptions\s+WHERE endpoint = \$\{target\}/,
  )
  assert.match(funcBody(storage, 'addPushSubscription'), /ON CONFLICT \(endpoint\) DO UPDATE SET/)
  assert.match(funcBody(storage, 'addPushSubscription'), /last_error_at = NULL/)
})
