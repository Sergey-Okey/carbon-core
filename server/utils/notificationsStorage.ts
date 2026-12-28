import { randomUUID } from 'node:crypto'
import { getDatabase } from './database'
import { decidePush, recordPushSent, LEGACY_GENERIC_PLAN_BODY, TRANSIENT_REMINDER_KINDS, type PolicyAction } from './notificationPolicy'

export type NotificationPriority = 'low' | 'normal' | 'high' | 'critical'

export interface NotificationEmitInput {
  userId: string
  kind: string
  title?: string
  body?: string
  actionKind?: string | null
  actionId?: string | null
  dedupeKey?: string | null
  priority?: NotificationPriority
}

export interface NotificationEntry {
  id: string
  kind: string
  title: string
  body: string
  actionKind: string | null
  actionId: string | null
  priority: string
  readAt: string | null
  createdAt: string
}

export interface NotificationListOptions {
  unreadOnly?: boolean
  limit?: number
  before?: string | Date | null
}

export interface PushSubscriptionInput {
  endpoint: string
  p256dh: string
  auth: string
  userAgent?: string | null
}

export interface PushSubscriptionRecord {
  id: string
  endpoint: string
  p256dh: string
  auth: string
  userAgent: string | null
  createdAt: string
}

export interface NotificationRuleInput {
  kind: string
  atTime: string
  weekdayMask?: number | null
  timezone?: string | null
  dedupeKey?: string | null
  enabled?: boolean | null
}

export interface DueNotificationRule {
  id: string
  userId: string
  kind: string
  atTime: string
  weekdayMask: number
  timezone: string | null
  dedupeKey: string | null
}

const LIST_DEFAULT = 50
const LIST_MAX = 100
const IDS_MAX = 200
const RULES_MAX = 64
const DUE_RULES_PASS_LIMIT = 500
const TITLE_MAX = 160
const BODY_MAX = 2000
const KIND_MAX = 64
const DEDUPE_MAX = 160
const ACTION_ID_MAX = 120
const ENDPOINT_MAX = 2048
const KEY_MAX = 512
const AGENT_MAX = 300
const WEEKDAY_FULL_MASK = 127
const PRIORITIES = new Set<string>(['low', 'normal', 'high', 'critical'])
const AT_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const TZ_SHAPE_RE = /^[A-Za-z0-9_+\/-]{1,64}$/

function db() {
  return getDatabase()
}

function clampText(value: unknown, max: number): string {
  return String(value ?? '').trim().slice(0, max)
}

function optionalText(value: unknown, max: number): string | null {
  const text = clampText(value, max)
  return text || null
}

function normalizePriority(value: unknown): string {
  const text = clampText(value, 16)
  return PRIORITIES.has(text) ? text : 'normal'
}

function normalizeTimezone(value: unknown): string | null {
  const text = clampText(value, 64)
  if (!text || text.toUpperCase() === 'UTC') return text ? 'UTC' : null
  if (!TZ_SHAPE_RE.test(text)) return null
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: text }).format(0)
  } catch {
    return null
  }
  return text
}

function normalizeWeekdayMask(value: unknown): number {
  if (value === null || value === undefined) return WEEKDAY_FULL_MASK
  const num = Number(value)
  if (!Number.isFinite(num)) return WEEKDAY_FULL_MASK
  return Math.max(0, Math.min(WEEKDAY_FULL_MASK, Math.trunc(num)))
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  return null
}

function iso(value: unknown): string {
  return value ? new Date(value as string | number | Date).toISOString() : ''
}

function mapEntry(row: Record<string, unknown>): NotificationEntry {
  return {
    id: String(row.id),
    kind: String(row.kind),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    actionKind: row.action_kind === null ? null : String(row.action_kind),
    actionId: row.action_id === null ? null : String(row.action_id),
    priority: String(row.priority ?? 'normal'),
    readAt: row.read_at ? iso(row.read_at) : null,
    createdAt: iso(row.created_at),
  }
}

export async function emitNotification(
  input: NotificationEmitInput,
): Promise<{ id: string; created: boolean }> {
  const sql = db()
  const userId = clampText(input.userId, 64)
  const kind = clampText(input.kind, KIND_MAX)
  if (!sql || !userId || !kind) return { id: '', created: false }

  const dedupeKey = optionalText(input.dedupeKey, DEDUPE_MAX)
  const rows = (await sql`
    INSERT INTO cof_notifications (id, user_id, kind, title, body, action_kind, action_id, dedupe_key, priority)
    SELECT ${randomUUID()}, id, ${kind},
      ${clampText(input.title, TITLE_MAX)}, ${clampText(input.body, BODY_MAX)},
      ${optionalText(input.actionKind, KIND_MAX)}, ${optionalText(input.actionId, ACTION_ID_MAX)},
      ${dedupeKey}, ${normalizePriority(input.priority)}
    FROM cof_users WHERE id = ${userId} FOR KEY SHARE
    ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL
    DO NOTHING
    RETURNING id
  `) as Array<{ id: string }>
  if (rows.length) return { id: String(rows[0].id), created: true }

  const kept = (await sql`
    SELECT id FROM cof_notifications
    WHERE user_id = ${userId} AND dedupe_key = ${dedupeKey}
    ORDER BY created_at DESC
    LIMIT 1
  `) as Array<{ id: string }>
  return { id: kept.length ? String(kept[0].id) : '', created: false }
}

export interface BudgetedPushInput {
  userId: string
  kind?: string
  priority?: NotificationEmitInput['priority']
  now?: Date
  timeZone?: string | null
  notificationId?: string | null
  title?: string
  body?: string
  actionKind?: string | null
  actionId?: string | null
}

export async function sendBudgetedPush(
  input: BudgetedPushInput,
): Promise<{ action: PolicyAction; sent: boolean }> {
  const owner = clampText(input.userId, 64)
  if (!owner) return { action: 'silent', sent: false }
  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime())
    ? input.now
    : new Date()
  const verdict = decidePush({
    userId: owner,
    priority: input.priority,
    now,
    timeZone: input.timeZone,
  })
  if (verdict.action !== 'push') return { action: verdict.action, sent: false }

  const unread = await countUnread(owner)
  const { sendPushSignal } = await import('./pushSender')
  const delivery = await sendPushSignal(
    owner,
    unread,
    {
      ...(input.notificationId ? { notificationId: input.notificationId } : {}),
      ...(input.kind ? { kind: input.kind } : {}),
      ...(input.title ? { title: input.title } : {}),
      ...(input.body ? { body: input.body } : {}),
      ...(input.actionKind && input.actionId
        ? { action: { kind: input.actionKind, id: input.actionId } }
        : {}),
      sentAt: now.getTime(),
    },
  )
  if (delivery.sent > 0) recordPushSent(owner, input.priority, now)
  return { action: 'push', sent: delivery.sent > 0 }
}

export async function notifyWithPush(
  input: NotificationEmitInput & { timeZone?: string | null; pushBody?: string },
): Promise<{ id: string; created: boolean; action: PolicyAction }> {
  const emitted = await emitNotification(input)
  if (!emitted.created) return { id: emitted.id, created: false, action: 'silent' }
  const outcome = await sendBudgetedPush({
    userId: input.userId,
    kind: input.kind,
    priority: input.priority,
    timeZone: input.timeZone,
    notificationId: emitted.id,
    title: input.title,
    body: input.pushBody ?? input.body,
    actionKind: input.actionKind,
    actionId: input.actionId,
  })
  return { id: emitted.id, created: true, action: outcome.action }
}

export async function listNotifications(
  userId: string,
  options: NotificationListOptions = {},
): Promise<NotificationEntry[]> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return []

  const requested = Math.trunc(Number(options.limit))
  const limit = Number.isFinite(requested) && requested > 0
    ? Math.min(requested, LIST_MAX)
    : LIST_DEFAULT
  const before = toDate(options.before)

  const rows = (await sql`
    SELECT id, kind, title, body, action_kind, action_id, priority, read_at, created_at
    FROM cof_notifications
    WHERE user_id = ${owner}
      AND NOT (kind = ANY(${[...TRANSIENT_REMINDER_KINDS]}::text[]))
      AND (kind <> 'daily-plan' OR (body <> ${LEGACY_GENERIC_PLAN_BODY}
        AND created_at >= NOW() - INTERVAL '1 day'
        AND NOT EXISTS (
          SELECT 1 FROM cof_notifications newer
          WHERE newer.user_id = cof_notifications.user_id
            AND newer.kind = 'daily-plan'
            AND newer.body <> ${LEGACY_GENERIC_PLAN_BODY}
            AND (newer.created_at, newer.id) > (cof_notifications.created_at, cof_notifications.id)
        )))
      AND (${before}::timestamptz IS NULL OR created_at < ${before}::timestamptz)
      AND (read_at IS NULL OR NOT ${Boolean(options.unreadOnly)})
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as Array<Record<string, unknown>>
  return rows.map(mapEntry)
}

export async function markRead(userId: string, ids: string[]): Promise<number> {
  const sql = db()
  const owner = clampText(userId, 64)
  const clean = (Array.isArray(ids) ? ids : []).map((id) => clampText(id, 64)).filter(Boolean)
  if (!sql || !owner || !clean.length) return 0

  const rows = (await sql`
    UPDATE cof_notifications
    SET read_at = NOW()
    WHERE user_id = ${owner} AND id = ANY(${clean.slice(0, IDS_MAX)}::text[]) AND read_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length
}

export async function markAllRead(userId: string): Promise<number> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return 0
  const rows = (await sql`
    UPDATE cof_notifications
    SET read_at = NOW()
    WHERE user_id = ${owner} AND read_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length
}

export async function removeNotification(userId: string, id: string): Promise<boolean> {
  const sql = db()
  const owner = clampText(userId, 64)
  const target = clampText(id, 64)
  if (!sql || !owner || !target) return false
  const rows = (await sql`
    DELETE FROM cof_notifications
    WHERE user_id = ${owner} AND id = ${target}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function clearInbox(userId: string): Promise<number> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return 0
  const rows = (await sql`
    DELETE FROM cof_notifications
    WHERE user_id = ${owner}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length
}

export async function countUnread(userId: string): Promise<number> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return 0
  const rows = (await sql`
    SELECT COUNT(*)::int AS total
    FROM cof_notifications
    WHERE user_id = ${owner} AND read_at IS NULL
      AND NOT (kind = ANY(${[...TRANSIENT_REMINDER_KINDS]}::text[]))
      AND (kind <> 'daily-plan' OR (body <> ${LEGACY_GENERIC_PLAN_BODY}
        AND created_at >= NOW() - INTERVAL '1 day'
        AND NOT EXISTS (
          SELECT 1 FROM cof_notifications newer
          WHERE newer.user_id = cof_notifications.user_id
            AND newer.kind = 'daily-plan'
            AND newer.body <> ${LEGACY_GENERIC_PLAN_BODY}
            AND (newer.created_at, newer.id) > (cof_notifications.created_at, cof_notifications.id)
        )))
  `) as Array<{ total: number }>
  return Number(rows[0]?.total ?? 0)
}

export async function addPushSubscription(
  userId: string,
  subscription: PushSubscriptionInput,
): Promise<string | null> {
  const sql = db()
  const owner = clampText(userId, 64)
  const endpoint = clampText(subscription.endpoint, ENDPOINT_MAX)
  const p256dh = clampText(subscription.p256dh, KEY_MAX)
  const auth = clampText(subscription.auth, KEY_MAX)
  if (!sql || !owner || !endpoint || !p256dh || !auth) return null

  const rows = (await sql`
    INSERT INTO cof_push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent)
    SELECT ${randomUUID()}, id, ${endpoint}, ${p256dh}, ${auth}, ${optionalText(subscription.userAgent, AGENT_MAX)}
    FROM cof_users WHERE id = ${owner} FOR KEY SHARE
    ON CONFLICT (endpoint) DO UPDATE SET
      user_id = EXCLUDED.user_id,
      p256dh = EXCLUDED.p256dh,
      auth = EXCLUDED.auth,
      user_agent = EXCLUDED.user_agent,
      last_error_at = NULL
    WHERE cof_push_subscriptions.user_id = EXCLUDED.user_id
       OR (cof_push_subscriptions.p256dh = EXCLUDED.p256dh AND cof_push_subscriptions.auth = EXCLUDED.auth)
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length ? String(rows[0].id) : null
}

export async function removePushSubscription(userId: string, endpoint: string): Promise<boolean> {
  const sql = db()
  const owner = clampText(userId, 64)
  const target = clampText(endpoint, ENDPOINT_MAX)
  if (!sql || !owner || !target) return false
  const rows = (await sql`
    DELETE FROM cof_push_subscriptions
    WHERE user_id = ${owner} AND endpoint = ${target}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function listPushSubscriptions(userId: string): Promise<PushSubscriptionRecord[]> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return []
  const rows = (await sql`
    SELECT id, endpoint, p256dh, auth, user_agent, created_at
    FROM cof_push_subscriptions
    WHERE user_id = ${owner}
      AND EXISTS (SELECT 1 FROM cof_users WHERE id = cof_push_subscriptions.user_id)
    ORDER BY created_at
  `) as Array<Record<string, unknown>>
  return rows.map((row) => ({
    id: String(row.id),
    endpoint: String(row.endpoint),
    p256dh: String(row.p256dh),
    auth: String(row.auth),
    userAgent: row.user_agent === null ? null : String(row.user_agent),
    createdAt: iso(row.created_at),
  }))
}

export interface DueReminder {
  id: string
  userId: string
  body: string
  fireAt: string
}

export async function listPendingReminders(
  userId: string,
  limit = 20,
): Promise<Array<{ id: string; text: string; at: string }>> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner) return []
  const rows = (await sql`
    SELECT id, body, fire_at
    FROM cof_reminders
    WHERE user_id = ${owner} AND delivered_at IS NULL
    ORDER BY fire_at
    LIMIT ${Math.max(1, Math.min(50, Math.trunc(limit)))}
  `) as Array<Record<string, unknown>>
  return rows.map((row) => ({
    id: String(row.id),
    text: String(row.body),
    at: iso(row.fire_at),
  }))
}

export async function deleteUserReminder(userId: string, id: string): Promise<boolean> {
  const sql = db()
  const owner = clampText(userId, 64)
  const target = clampText(id, 64)
  if (!sql || !owner || !target) return false
  const rows = (await sql`
    DELETE FROM cof_reminders
    WHERE id = ${target} AND user_id = ${owner} AND delivered_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function snoozeUserReminder(
  userId: string,
  id: string,
  minutes = 10,
): Promise<boolean> {
  const sql = db()
  const owner = clampText(userId, 64)
  const target = clampText(id, 64)
  const shift = Math.max(1, Math.min(24 * 60, Math.trunc(minutes)))
  if (!sql || !owner || !target) return false
  const rows = (await sql`
    UPDATE cof_reminders
    SET fire_at = NOW() + (${shift} * INTERVAL '1 minute')
    WHERE id = ${target} AND user_id = ${owner} AND delivered_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function createReminder(
  userId: string,
  input: { text: string; at: Date },
): Promise<string | null> {
  const sql = db()
  const owner = clampText(userId, 64)
  const body = clampText(input.text, BODY_MAX)
  const at = input.at instanceof Date && !Number.isNaN(input.at.getTime())
    ? input.at
    : null
  if (!sql || !owner || !body || !at) return null
  const rows = (await sql`
    INSERT INTO cof_reminders (id, user_id, body, fire_at)
    SELECT ${randomUUID()}, id, ${body}, ${at}
    FROM cof_users WHERE id = ${owner} FOR KEY SHARE
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length ? String(rows[0].id) : null
}

export async function listDueReminders(at: Date = new Date()): Promise<DueReminder[]> {
  const sql = db()
  if (!sql) return []
  const now = at instanceof Date && !Number.isNaN(at.getTime()) ? at : new Date()
  const rows = (await sql`
    SELECT id, user_id, body, fire_at
    FROM cof_reminders
    WHERE delivered_at IS NULL AND fire_at <= ${now}::timestamptz
      AND EXISTS (SELECT 1 FROM cof_users WHERE id = cof_reminders.user_id)
    ORDER BY fire_at
    LIMIT 100
  `) as Array<Record<string, unknown>>
  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    body: String(row.body),
    fireAt: iso(row.fire_at),
  }))
}

export async function markReminderDelivered(id: string): Promise<boolean> {
  const sql = db()
  const target = clampText(id, 64)
  if (!sql || !target) return false
  const rows = (await sql`
    UPDATE cof_reminders
    SET delivered_at = NOW()
    WHERE id = ${target} AND delivered_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function upsertNotificationRules(
  userId: string,
  rules: NotificationRuleInput[],
): Promise<number> {
  const sql = db()
  const owner = clampText(userId, 64)
  if (!sql || !owner || !Array.isArray(rules)) return 0

  const known = (await sql`
    SELECT kind, LEFT(at_time::text, 5) AS at_time
    FROM cof_notification_rules
    WHERE user_id = ${owner}
  `) as Array<{ kind: string; at_time: string }>
  const pairs = new Set(known.map((row) => `${row.kind}|${row.at_time}`))
  let total = known.length

  let stored = 0
  for (const rule of rules.slice(0, RULES_MAX)) {
    const kind = clampText(rule?.kind, KIND_MAX)
    const atTime = clampText(rule?.atTime, 5)
    if (!kind || !AT_TIME_RE.test(atTime)) continue
    const pair = `${kind}|${atTime}`
    if (!pairs.has(pair)) {
      if (total >= RULES_MAX) continue
      pairs.add(pair)
      total += 1
    }
    const timezone = normalizeTimezone(rule?.timezone)
    const weekdayMask = normalizeWeekdayMask(rule?.weekdayMask)
    const dedupeKey = optionalText(rule?.dedupeKey, DEDUPE_MAX)
    const enabled = rule?.enabled === false ? false : true

    const written = await sql`
      INSERT INTO cof_notification_rules (id, user_id, kind, at_time, weekday_mask, timezone, dedupe_key, enabled)
      SELECT ${randomUUID()}, id, ${kind}, ${atTime}, ${weekdayMask}, ${timezone}, ${dedupeKey}, ${enabled}
      FROM cof_users WHERE id = ${owner} FOR KEY SHARE
      ON CONFLICT (user_id, kind, at_time) DO UPDATE SET
        weekday_mask = EXCLUDED.weekday_mask,
        timezone = EXCLUDED.timezone,
        dedupe_key = EXCLUDED.dedupe_key,
        enabled = EXCLUDED.enabled
      RETURNING id
    `
    if (written.length) stored += 1
  }
  return stored
}

export async function listDueRules(at: Date = new Date()): Promise<DueNotificationRule[]> {
  const sql = db()
  if (!sql) return []
  const now = at instanceof Date && !Number.isNaN(at.getTime()) ? at : new Date()
  const rows = (await sql`
    SELECT id, user_id, kind, at_time, weekday_mask, timezone, dedupe_key
    FROM cof_notification_rules r
    WHERE r.enabled = TRUE
      AND EXISTS (SELECT 1 FROM cof_users WHERE id = r.user_id)
      AND ((r.weekday_mask >> (EXTRACT(DOW FROM (${now}::timestamptz AT TIME ZONE COALESCE(r.timezone, 'UTC')))::int)) & 1) = 1
      AND r.at_time::time <= (${now}::timestamptz AT TIME ZONE COALESCE(r.timezone, 'UTC'))::time
      AND (
        r.last_fired_at IS NULL
        OR (r.last_fired_at AT TIME ZONE COALESCE(r.timezone, 'UTC'))::date
           < (${now}::timestamptz AT TIME ZONE COALESCE(r.timezone, 'UTC'))::date
      )
    ORDER BY (r.kind = 'timi-guide-check-in'), r.at_time, r.id
    LIMIT ${DUE_RULES_PASS_LIMIT}
  `) as Array<Record<string, unknown>>
  return rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    kind: String(row.kind),
    atTime: String(row.at_time),
    weekdayMask: Number(row.weekday_mask ?? WEEKDAY_FULL_MASK),
    timezone: row.timezone === null ? null : String(row.timezone),
    dedupeKey: row.dedupe_key === null ? null : String(row.dedupe_key),
  }))
}

export async function markPushSent(notificationId: string): Promise<boolean> {
  const sql = db()
  const target = clampText(notificationId, 64)
  if (!sql || !target) return false
  const rows = (await sql`
    UPDATE cof_notifications
    SET push_sent_at = NOW()
    WHERE id = ${target} AND push_sent_at IS NULL
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function markSubscriptionError(userId: string, endpoint: string): Promise<boolean> {
  const sql = db()
  const owner = clampText(userId, 64)
  const target = clampText(endpoint, ENDPOINT_MAX)
  if (!sql || !owner || !target) return false
  const rows = (await sql`
    UPDATE cof_push_subscriptions
    SET last_error_at = NOW()
    WHERE user_id = ${owner} AND endpoint = ${target}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function markRuleFired(ruleId: string, scheduledAt: Date): Promise<boolean> {
  const sql = db()
  const target = clampText(ruleId, 64)
  if (!sql || !target || !(scheduledAt instanceof Date) || !Number.isFinite(scheduledAt.getTime())) return false
  const rows = (await sql`
    UPDATE cof_notification_rules
    SET last_fired_at = GREATEST(COALESCE(last_fired_at, ${scheduledAt}::timestamptz), ${scheduledAt}::timestamptz)
    WHERE id = ${target}
    RETURNING id
  `) as Array<{ id: string }>
  return rows.length > 0
}

export async function claimTimiCheckIn(rule: DueNotificationRule, now: Date) {
  const sql = db()
  if (!sql) return false
  const rows = await sql`
    UPDATE cof_notification_rules SET last_fired_at = ${now}::timestamptz
    WHERE id = ${rule.id} AND user_id = ${rule.userId} AND kind = 'timi-guide-check-in'
      AND enabled = TRUE AND at_time = ${rule.atTime} AND weekday_mask = ${rule.weekdayMask}
      AND timezone IS NOT DISTINCT FROM ${rule.timezone}
      AND (last_fired_at IS NULL OR (last_fired_at AT TIME ZONE COALESCE(timezone, 'UTC'))::date
        < (${now}::timestamptz AT TIME ZONE COALESCE(timezone, 'UTC'))::date)
    RETURNING id
  `
  return rows.length > 0
}

// One opt-in cadence per account; scheduler and cancel share the same private id.
export async function saveTimiCheckIn(userId: string, input: { atTime: string; weekdayMask: number; timezone: string }) {
  const sql = db()
  if (!sql) throw new Error('Check-ins unavailable')
  const rows = await sql`
    INSERT INTO cof_notification_rules (id, user_id, kind, at_time, weekday_mask, timezone, last_fired_at, enabled)
    SELECT ${randomUUID()}, id, 'timi-guide-check-in', ${input.atTime}, ${input.weekdayMask}, ${input.timezone},
      CASE WHEN (NOW() AT TIME ZONE ${input.timezone})::time >= ${input.atTime}::time THEN NOW() ELSE NULL END, TRUE
    FROM cof_users WHERE id = ${userId} FOR KEY SHARE
    ON CONFLICT (user_id) WHERE kind = 'timi-guide-check-in' DO UPDATE SET at_time = EXCLUDED.at_time, weekday_mask = EXCLUDED.weekday_mask,
      timezone = EXCLUDED.timezone,
      last_fired_at = CASE WHEN cof_notification_rules.enabled AND cof_notification_rules.at_time = EXCLUDED.at_time
        AND cof_notification_rules.timezone = EXCLUDED.timezone THEN cof_notification_rules.last_fired_at
        ELSE EXCLUDED.last_fired_at END,
      enabled = TRUE
    WHERE cof_notification_rules.user_id = EXCLUDED.user_id AND cof_notification_rules.kind = 'timi-guide-check-in'
    RETURNING id
  `
  if (!rows.length) throw new Error('Check-in rule not saved')
}

export async function disableTimiCheckIn(userId: string) {
  const sql = db()
  if (!sql) throw new Error('Check-ins unavailable')
  await sql`UPDATE cof_notification_rules SET enabled = FALSE WHERE user_id = ${userId} AND kind = 'timi-guide-check-in'`
}

export async function readTimiCheckIn(userId: string) {
  const sql = db()
  if (!sql) throw new Error('Check-ins unavailable')
  const rows = (await sql`SELECT at_time, weekday_mask, timezone FROM cof_notification_rules
    WHERE user_id = ${userId} AND kind = 'timi-guide-check-in' AND enabled = TRUE
  `) as Array<{ at_time: string; weekday_mask: number; timezone: string }>
  return rows[0] ?? null
}
