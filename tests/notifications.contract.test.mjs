import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PUSH_TAG_KINDS, pushPresentationFor, TRANSIENT_REMINDER_KINDS } from '../server/utils/notificationPolicy.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const readBytes = (relativePath) => readFile(join(root, relativePath))

const funcBody = (src, name) => {
  const match = src.match(new RegExp(`export async function ${name}\\([\\s\\S]*?\\n\\}`))
  assert.ok(match, `в исходнике нет функции ${name}`)
  return match[0]
}

const plainFuncBody = (src, name) => {
  const match = src.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n\\}`))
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
  assert.match(funcBody(storage, 'upsertNotificationRules'), /SELECT \$\{randomUUID\(\)\}, id,[\s\S]*?FROM cof_users WHERE id = \$\{owner\} FOR KEY SHARE/)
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

test('feed and unread total include personal reminders and daily plans exactly once per owner', async () => {
  assert.deepEqual(TRANSIENT_REMINDER_KINDS, ['habit-check', 'weekly-review', 'focus-checkin'])
  const storage = await read('server/utils/notificationsStorage.ts')
  for (const name of ['listNotifications', 'countUnread']) {
    const sql = funcBody(storage, name)
    assert.match(sql, /WHERE user_id = \$\{owner\}/)
    assert.match(sql, /NOT \(kind = ANY\(\$\{\[\.\.\.TRANSIENT_REMINDER_KINDS\]\}::text\[\]\)\)/)
    assert.match(sql, /kind <> 'daily-plan' OR \(body <> \$\{LEGACY_GENERIC_PLAN_BODY\}/)
    assert.match(sql, /created_at >= NOW\(\) - INTERVAL '1 day'/)
    assert.match(sql, /newer.user_id = cof_notifications.user_id/)
    assert.match(sql, /\(newer.created_at, newer.id\) > \(cof_notifications.created_at, cof_notifications.id\)/)
    assert.doesNotMatch(sql, /JOIN|UNION|personal-reminder/)
  }
  assert.match(funcBody(storage, 'listNotifications'), /\(read_at IS NULL OR NOT \$\{Boolean\(options\.unreadOnly\)\}\)/)
  assert.match(funcBody(storage, 'countUnread'), /AND read_at IS NULL/)
})

test('due rules are evaluated by weekday mask, local time and fired date', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  const due = funcBody(storage, 'listDueRules')
  assert.match(due, /r\.enabled = TRUE/)
  assert.match(due, /weekday_mask >> \(EXTRACT\(DOW FROM/)
  assert.match(due, /AT TIME ZONE COALESCE\(r\.timezone, 'UTC'\)/)
  assert.match(due, /r\.at_time::time <=/)
  assert.match(due, /last_fired_at[\s\S]*?::date\s*<[\s\S]*?::date/)

  assert.match(funcBody(storage, 'markRuleFired'), /UPDATE cof_notification_rules\s+SET last_fired_at = GREATEST\(COALESCE\(last_fired_at, \$\{scheduledAt\}::timestamptz\), \$\{scheduledAt\}::timestamptz\)/)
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

  assert.match(budget, /if \(delivery.sent > 0\) recordPushSent/)
  assert.match(budget, /sent: delivery.sent > 0/)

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
  assert.match(helper, /body: input\.pushBody \?\? input\.body,/)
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

test('every reminder channel resolves its own human title, body and tag', () => {
  const ownTitles = {
    'daily-plan': 'План на сегодня',
    'timi-guide-check-in': 'Тими · Поддержка',
    'habit-check': 'Привычки',
    'weekly-review': 'Обзор недели',
    'personal-reminder': 'Напоминание',
    'board_invite': 'Приглашение на доску',
    'board_member_joined': 'Новый участник доски',
    'friend_request': 'Запрос дружбы',
    'friend_accepted': 'Заявка принята',
  }
  for (const [kind, title] of Object.entries(ownTitles)) {
    const presentation = pushPresentationFor(kind)
    assert.equal(presentation.title, title, `заголовок канала ${kind} не его`)
    assert.equal(presentation.tag, `cof-${kind.replace(/_/g, '-')}`,
      `tag канала ${kind} должен быть типовым и без подчёркиваний`)
    assert.ok(presentation.body.length > 0, `у канала ${kind} пустое тело`)
    assert.ok(presentation.body.length <= 400, `тело канала ${kind} длиннее лимита пейлоада`)
    assert.match(presentation.tag, /^cof-[a-z0-9-]{1,40}$/, `tag канала ${kind} вне формы service worker`)
  }
  assert.deepEqual(PUSH_TAG_KINDS.slice().sort(), Object.keys(ownTitles).sort(),
    'таблица push-каналов разошлась с набором каналов напоминаний')

  const tags = PUSH_TAG_KINDS.map((kind) => pushPresentationFor(kind).tag)
  assert.equal(new Set(tags).size, tags.length,
    'tag каналов различаются, иначе разные напоминания слипаются в одну стопку')
})

test('daily-plan is the only automatic contextual rule; generic rules cannot send', async () => {
  const src = await read('server/plugins/40-notification-scheduler.ts')
  assert.match(src, /if \(rule\.kind !== 'daily-plan'\) return/)
  assert.match(src, /if \(!plan\) return/)
  assert.match(src, /title: 'План на сегодня'/)
  assert.match(src, /body: plan\.body/)
  assert.doesNotMatch(src, /ruleCopy|fallbackCopy/)
})

test('personal reminder keeps only descriptive static copy in the push payload', () => {
  const privateText = 'Позвонить врачу насчёт результатов анализа'
  const presentation = pushPresentationFor('personal-reminder', 'Напоминание', privateText)
  assert.equal(presentation.title, 'Напоминание')
  assert.equal(presentation.body, 'Личное напоминание по расписанию.')
  assert.ok(!presentation.body.includes(privateText))
})

test('unknown or client invented rule kind cannot forge a push tag', () => {
  const forged = 'https://evil.example/x?cof-'
  for (const kind of ['', forged, 'DAILY-PLAN', '  habit-check  ', 'a'.repeat(200)]) {
    const presentation = pushPresentationFor(kind)
    assert.match(presentation.tag, /^cof-[a-z0-9-]{1,40}$/,
      'kind приходит из rules.put по KIND_SHAPE, поэтому tag обязан собираться только по таблице каналов')
  }
  assert.equal(pushPresentationFor(forged).tag, 'cof-notifications', 'чужой kind идёт под общий tag')
  assert.equal(pushPresentationFor('DAILY-PLAN').tag, 'cof-daily-plan',
    'регистр kind нормализуется, чтобы дубли не плодили отдельные стопки')
  assert.equal(pushPresentationFor('  habit-check  ').tag, 'cof-habit-check')
  assert.equal(pushPresentationFor('a'.repeat(200)).tag, 'cof-notifications',
    'длинный kind не должен порождать обрезанный tag-двойник')
})

test('every server channel that may push is known to the copy and tag table', async () => {
  const walk = async (dir) => {
    const found = []
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      const relative = `${dir}/${entry.name}`
      if (entry.isDirectory()) {
        found.push(...await walk(relative))
        continue
      }
      if (!entry.name.endsWith('.ts')) continue
      const src = await read(relative)
      if (!/notifyWithPush\(|sendBudgetedPush\(|emitNotification\(/.test(src)) continue
      for (const match of src.matchAll(/kind: '([a-z_][a-z0-9_-]*)'/g)) {
        found.push({ file: relative, kind: match[1] })
      }
    }
    return found
  }

  const callers = await walk('server')
  assert.ok(callers.length >= 6, 'в серверном коде должны найтись каналы уведомлений')
  for (const { file, kind } of callers) {
    assert.ok(PUSH_TAG_KINDS.includes(kind),
      `канал ${kind} из ${file} отправляет пуш, но не имеет ни заголовка, ни типового tag`)
    assert.match(pushPresentationFor(kind).tag, /^cof-[a-z0-9-]{1,40}$/,
      `tag канала ${kind} обязан проходить форму, которую принимает service worker`)
  }
})

test('social channel copy from the caller still reaches the payload', () => {
  const presentation = pushPresentationFor('board_invite', 'Приглашение на доску',
    'Анна приглашает тебя на доску «Сады».')
  assert.equal(presentation.body, 'Анна приглашает тебя на доску «Сады».',
    'имена друзей и название доски приходят адресату, а не посторонним')
  assert.equal(pushPresentationFor('board_invite').body, 'Тебя приглашают на общую доску.',
    'канал обязан иметь статическое тело на случай вызова без копирайдта')
})

test('payload keeps the length limits, the byte budget and the grouping tag', async () => {
  const sender = await read('server/utils/pushSender.ts')
  assert.match(sender, /const PAYLOAD_MAX_BYTES = 4096/)
  assert.match(sender, /const TITLE_MAX = 160/)
  assert.match(sender, /const BODY_MAX = 400/)

  const build = plainFuncBody(sender, 'buildSignalPayload')
  assert.match(build, /pushPresentationFor\(options\.kind, options\.title, options\.body\)/)
  assert.match(build, /title\.slice\(0, TITLE_MAX\)/)
  assert.match(build, /body\.slice\(0, BODY_MAX\)/)
  assert.match(build, /Buffer\.byteLength\(payload\) > PAYLOAD_MAX_BYTES/)

  const shaped = build.match(/const payload = JSON\.stringify\(\{([\s\S]*?)\n {2}\}\)/)
  assert.ok(shaped, 'пейлоад собирается литералом JSON.stringify')
  const fields = shaped[1]
  assert.match(fields, /type: 'notifications',/)
  assert.match(fields, /unread: safe,/)
  assert.match(fields, /tag: presentation\.tag,/, 'группировка приходит готовым tag из политики')
  assert.match(fields, /\n\s*ts,/, 'пейлоад несёт время события для относительного времени')
  assert.match(fields, /\.\.\.\(title \? \{ title \} : \{\}\),/)
  assert.match(fields, /\.\.\.\(body \? \{ body \} : \{\}\),/)
  const declared = [...fields.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)(?::|,)/gm)].map((match) => match[1])
  assert.deepEqual(declared.sort(), ['tag', 'ts', 'type', 'unread'],
    'полная форма пейлоада: тип, счётчик, tag и время плюс опциональные title и body')

  const trimmed = build.match(/return JSON\.stringify\(\{ ([^}\n]*) \}\)/)
  assert.ok(trimmed, 'при переполнении пейлоад ужмается, а не отбрасывается')
  for (const key of ['type', 'unread', 'tag', 'ts']) {
    assert.ok(trimmed[1].includes(key), 'сжатый пейлоад обязан сохранить группировку и время события')
  }
})

test('payload never carries subscription secrets, keys or database ids', async () => {
  const sender = await read('server/utils/pushSender.ts')
  const build = plainFuncBody(sender, 'buildSignalPayload')
  for (const forbidden of ['process.env', 'p256dh', 'endpoint', 'notificationId', 'NUXT_PUSH_VAPID']) {
    assert.ok(!build.includes(forbidden), `пейлоад не должен знать про ${forbidden}`)
  }

  assert.match(sender, /const ttlSeconds = envInt\('PUSH_SEND_TTL_SECONDS', 3_600\)/)
  assert.match(sender, /const maxParallel = envInt\('PUSH_SEND_CONCURRENCY', 4\)/)
})

test('service worker groups by channel tag, stamps the event and never re-notifies', async () => {
  const sw = await read('public/sw.js')
  const shown = sw.match(/showNotification\([\s\S]*?\n {4}\}\)/)
  assert.ok(shown, 'service worker показывает уведомление одним вызовом')
  const options = shown[0]

  assert.match(options, /tag: signal\.tag,/, 'группировка идёт по tag канала, а не по одному общему тегу')
  assert.match(options, /renotify: false,/, 'повторный баннер того же канала не должен шуметь')
  assert.match(options, /timestamp: signal\.ts,/, 'относительное время берётся из времени события')
  assert.match(options, /\.\.\.assets,/)
  assert.match(sw, /icon: '\/timi-192\.png', badge: '\/timi-badge\.png'/)
  assert.match(sw, /icon: '\/icon-192\.png'/)
  assert.match(sw, /badge: '\/icon-192\.png'/)
  assert.match(options, /vibrate: VIBRATE_PATTERN,/, 'вибрация задаётся одним паттерном')
  assert.match(options, /data: \{ url: FEED_URL, pushAction: signal\.action \},/, 'в data только маршрут и проверенное действие')
  assert.doesNotMatch(options, /renotify: true/)
  assert.doesNotMatch(options, /silent:/, 'режим silent противоречит политике уведомления')
  assert.doesNotMatch(options, /requireInteraction:/)
  assert.match(options, /signal\.action\s*\? \{\s*actions:/)
  assert.match(sw, /ACTION_KIND_PATTERN\.test\(kind\) && id && id\.length <= 64/)

  assert.ok(sw.includes('const TAG_SHAPE = /^cof-[a-z0-9-]{1,40}$/'),
    'service worker проверяет форму tag перед показом уведомления')
  const readSignal = plainFuncBody(sw, 'readSignal')
  assert.match(readSignal, /TAG_SHAPE\.test\(parsed\.tag\)/, 'чужой tag заменяется общим, а не проходит в браузер')
  assert.match(readSignal, /TS_SKEW_MAX_MS/, 'время события ограничено разумным перекосом')
  assert.match(readSignal, /Math\.min\(unread, UNREAD_MAX\)/)
})

test('service worker stays local: no remote code, real icon files', async () => {
  const sw = await read('public/sw.js')
  for (const forbidden of ['importScripts', 'eval(', 'new Function(', 'fetch(', 'http://', 'https://']) {
    assert.ok(!sw.includes(forbidden), `sw.js не должен тянуть ${forbidden}`)
  }
  assert.match(sw, /data: \{ url: FEED_URL, pushAction: signal\.action \}/)
  assert.match(sw, /const FEED_URL = '\/app\?notifications=1'/)
  assert.match(sw, /client.postMessage\(\{ type: 'cof:open-notifications' \}\)/)

  for (const asset of ['public/icon-192.png', 'public/icon-512.png', 'public/timi-192.png', 'public/timi-badge.png', 'public/sw.js']) {
    const bytes = await readBytes(asset)
    assert.ok(bytes.length > 0, `${asset} должен лежать в public/`)
  }
})

test('stale push endpoints are dropped by owner and endpoint for 404 and 410', async () => {
  const storage = await read('server/utils/notificationsStorage.ts')
  assert.match(
    funcBody(storage, 'removePushSubscription'),
    /DELETE FROM cof_push_subscriptions\s+WHERE user_id = \$\{owner\} AND endpoint = \$\{target\}/,
  )
  assert.match(funcBody(storage, 'addPushSubscription'), /ON CONFLICT \(endpoint\) DO UPDATE SET/)
  assert.match(funcBody(storage, 'addPushSubscription'), /last_error_at = NULL/)
  assert.match(funcBody(storage, 'addPushSubscription'), /WHERE cof_push_subscriptions\.user_id = EXCLUDED\.user_id\s+OR \(cof_push_subscriptions\.p256dh = EXCLUDED\.p256dh AND cof_push_subscriptions\.auth = EXCLUDED\.auth\)/)
})
