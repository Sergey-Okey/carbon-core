import { createHash, randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { getDatabase, type SqlClient } from './database'
import { ensureAllSchemas } from './ensureSchema'
import type { TaskType } from '../../types/task.types'
import type {
  NotificationPreferences, NotificationPreferencesUpdate, ReminderCompletion, ReminderEvent,
  ReminderOccurrence, ReminderSchedule, ReminderSource, ReminderStage, ReminderSubscription,
  ReminderSubscriptionUpdate, StoredReminderSubscription,
} from '../../types/reminder.types'
import {
  deriveReminderSchedule, getReminderOccurrence, isHabitCompletedForOccurrence,
  isReminderDateKey, isReminderRecord, parseNotificationPreferencesUpdate,
  parseReminderSource, parseReminderSubscriptionUpdate, reminderDateKeyAt,
} from '../../utils/reminderSchedule'

type Row = Record<string, unknown>
const TASK_TYPES = new Set(['HABIT', 'TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'PURCHASE'])

export interface ReminderTaskState {
  id: string
  title: string
  type: TaskType
  done: boolean
  archived: boolean
  lastCompletedAt?: number
}

export type ReminderSourceFailure = 'unavailable' | 'invalid_task' | 'shared_source_required' | 'shared_habit' | 'unlinked'
export type ReminderSourceState =
  | { available: false; reason: ReminderSourceFailure }
  | {
    available: true
    source: ReminderSource
    task: ReminderTaskState
    schedule: ReminderSchedule | null
    completionLog: ReminderCompletion[]
    membershipJoinedAt: string | null
    snapshot: Row
  }

export type ReminderDeliveryState =
  | { eligible: false; reason: ReminderSourceFailure | 'subscription_disabled' | 'preferences_disabled'
    | 'membership_changed' | 'missing_schedule' | 'schedule_changed' | 'completed' | 'archived' | 'wrong_occurrence' }
  | { eligible: true; subscription: StoredReminderSubscription; preferences: NotificationPreferences
    source: Extract<ReminderSourceState, { available: true }>; occurrence: ReminderOccurrence }

async function database(): Promise<SqlClient> {
  const sql = getDatabase()
  if (!sql || !(await ensureAllSchemas()).ok) {
    throw createError({ statusCode: 503, statusMessage: 'Reminder storage unavailable' })
  }
  return sql
}

function conflict(): never {
  throw createError({ statusCode: 409, statusMessage: 'Reminder state changed; reload and retry' })
}

function iso(value: unknown): string {
  return new Date(value as string | Date).toISOString()
}

function sourceFromRow(row: Row): ReminderSource {
  return row.scope === 'shared'
    ? { scope: 'shared', boardId: String(row.board_id), taskId: String(row.task_id) }
    : { scope: 'personal', taskId: String(row.task_id) }
}

function subscriptionFromRow(row: Row): StoredReminderSubscription {
  return {
    id: String(row.id), userId: String(row.user_id), source: sourceFromRow(row),
    enabled: row.enabled === true, revision: Number(row.revision),
    scheduleFingerprint: row.schedule_fingerprint == null ? null : String(row.schedule_fingerprint),
    scheduleRevision: Number(row.schedule_revision),
    // PostgreSQL text retains microseconds, unlike the driver's Date conversion.
    membershipJoinedAt: row.membership_joined_at == null ? null : String(row.membership_joined_at),
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
  }
}

export function publicReminderSubscription(subscription: StoredReminderSubscription): ReminderSubscription {
  return { id: subscription.id, source: subscription.source, enabled: subscription.enabled, revision: subscription.revision }
}

export function reminderScheduleFingerprint(schedule: ReminderSchedule): string {
  return createHash('sha256').update(JSON.stringify([
    schedule.kind, schedule.kind === 'once' ? schedule.date : null, schedule.time, schedule.timezone,
  ])).digest('hex')
}

function boardHasTask(payload: Row, taskId: string): boolean {
  if (!Array.isArray(payload.branches)) return false
  const includes = (value: unknown) => Array.isArray(value) && value.includes(taskId)
  return payload.branches.some((branch) => isReminderRecord(branch) && (
    includes(branch.taskIds) || includes(branch.directTaskIds)
    || (Array.isArray(branch.milestones) && branch.milestones.some((milestone) => isReminderRecord(milestone)
      && includes(milestone.taskIds)))
  ))
}

export function validateReminderSourceSnapshot(
  source: ReminderSource,
  snapshot: unknown,
  membershipJoinedAt: string | null = null,
): ReminderSourceState {
  if (!isReminderRecord(snapshot)) return { available: false, reason: 'unavailable' }
  const slice = source.scope === 'personal' ? snapshot.tasks : snapshot
  if (!isReminderRecord(slice) || !Array.isArray(slice.tasks)) return { available: false, reason: 'unavailable' }
  const matches = slice.tasks.filter((item) => isReminderRecord(item) && item.id === source.taskId)
  if (!matches.length) return { available: false, reason: 'unavailable' }
  const task = matches[0] as Row
  if (matches.length !== 1 || typeof task.type !== 'string' || !TASK_TYPES.has(task.type)
    || typeof task.done !== 'boolean') return { available: false, reason: 'invalid_task' }
  if (task.deletedAt || (Array.isArray(slice.purgedTaskIds) && slice.purgedTaskIds.includes(task.id))) {
    return { available: false, reason: 'unavailable' }
  }
  if (source.scope === 'personal' && task.sharedBoardIds !== undefined
    && (!Array.isArray(task.sharedBoardIds) || task.sharedBoardIds.length > 0)) {
    return { available: false, reason: 'shared_source_required' }
  }
  if (source.scope === 'shared') {
    if (!membershipJoinedAt) return { available: false, reason: 'unavailable' }
    if (task.type === 'HABIT') return { available: false, reason: 'shared_habit' }
    if (!boardHasTask(snapshot, source.taskId)) return { available: false, reason: 'unlinked' }
  }
  const completionLog: ReminderCompletion[] = []
  if (source.scope === 'personal' && Array.isArray(slice.completionLog)) {
    for (const entry of slice.completionLog) {
      if (!isReminderRecord(entry) || entry.taskId !== source.taskId
        || typeof entry.at !== 'number' || !Number.isFinite(new Date(entry.at).getTime())) continue
      completionLog.push({ taskId: source.taskId, at: entry.at,
        ...(isReminderDateKey(entry.dateKey) ? { dateKey: entry.dateKey } : {}) })
    }
  }
  return {
    available: true, source, snapshot, membershipJoinedAt, completionLog,
    schedule: deriveReminderSchedule(task, source.scope),
    task: {
      id: source.taskId, title: typeof task.title === 'string' ? task.title.slice(0, 160) : '',
      type: task.type as TaskType, done: task.done, archived: Boolean(task.archivedAt || snapshot.archivedAt),
      ...(typeof task.lastCompletedAt === 'number' ? { lastCompletedAt: task.lastCompletedAt } : {}),
    },
  }
}

export async function readReminderSource(userId: string, input: ReminderSource): Promise<ReminderSourceState> {
  const source = parseReminderSource(input)
  const sql = await database()
  if (source.scope === 'personal') {
    const rows = await sql`SELECT payload FROM cof_sync_state WHERE user_id = ${userId}`
    return validateReminderSourceSnapshot(source, rows[0]?.payload)
  }
  const rows = await sql`
    SELECT b.payload, m.joined_at::text AS membership_joined_at
    FROM cof_shared_boards b
    INNER JOIN cof_shared_board_members m ON m.board_id = b.id
      AND m.user_id = ${userId} AND m.invite_status = 'accepted'
    WHERE b.id = ${source.boardId}
  `
  return validateReminderSourceSnapshot(source, rows[0]?.payload,
    rows[0] ? String(rows[0].membership_joined_at) : null)
}

export async function getNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const sql = await database()
  const current = await sql`SELECT enabled, revision FROM cof_notification_preferences WHERE user_id = ${userId}`
  if (current[0]) return { enabled: current[0].enabled === true, revision: Number(current[0].revision) }
  // Initialize once. Subsequent workspace syncs never write this versioned preference.
  const inserted = await sql`
    INSERT INTO cof_notification_preferences (user_id, enabled)
    SELECT ${userId}, COALESCE((
      SELECT CASE WHEN jsonb_typeof(payload #> '{settings,notificationsEnabled}') = 'boolean'
        THEN (payload #>> '{settings,notificationsEnabled}')::boolean ELSE TRUE END
      FROM cof_sync_state WHERE user_id = ${userId}
    ), TRUE)
    ON CONFLICT (user_id) DO NOTHING
    RETURNING enabled, revision
  `
  const row = inserted[0] ?? (await sql`
    SELECT enabled, revision FROM cof_notification_preferences WHERE user_id = ${userId}
  `)[0]
  if (!row) conflict()
  return { enabled: row.enabled === true, revision: Number(row.revision) }
}

export async function putNotificationPreferences(userId: string, input: NotificationPreferencesUpdate): Promise<NotificationPreferences> {
  const { enabled, expectedRevision } = parseNotificationPreferencesUpdate(input)
  const sql = await database()
  const rows = expectedRevision === 0
    ? await sql`
      INSERT INTO cof_notification_preferences (user_id, enabled) VALUES (${userId}, ${enabled})
      ON CONFLICT (user_id) DO NOTHING RETURNING enabled, revision
    `
    : await sql`
      UPDATE cof_notification_preferences SET enabled = ${enabled}, revision = revision + 1, updated_at = NOW()
      WHERE user_id = ${userId} AND revision = ${expectedRevision}
      RETURNING enabled, revision
    `
  if (!rows[0]) conflict()
  return { enabled: rows[0].enabled === true, revision: Number(rows[0].revision) }
}

export async function listReminderSubscriptions(userId: string): Promise<ReminderSubscription[]> {
  const sql = await database()
  const rows = await sql`
    SELECT *, membership_joined_at::text AS membership_joined_at FROM cof_reminder_subscriptions
    WHERE user_id = ${userId} ORDER BY created_at, id
  `
  return rows.map((row) => publicReminderSubscription(subscriptionFromRow(row)))
}

export async function getReminderSubscription(userId: string, id: string): Promise<StoredReminderSubscription | null> {
  const sql = await database()
  const rows = await sql`
    SELECT *, membership_joined_at::text AS membership_joined_at FROM cof_reminder_subscriptions
    WHERE user_id = ${userId} AND id = ${id}
  `
  return rows[0] ? subscriptionFromRow(rows[0]) : null
}

// Internal keyset reader; no HTTP endpoint exposes the cross-user scheduler view.
export async function listReminderSchedulerSubscriptions(afterId = '', limit = 200): Promise<StoredReminderSubscription[]> {
  const sql = await database()
  const size = Number.isSafeInteger(limit) ? Math.max(1, Math.min(500, limit)) : 200
  const rows = await sql`
    SELECT *, membership_joined_at::text AS membership_joined_at FROM cof_reminder_subscriptions
    WHERE enabled = TRUE AND id > ${afterId} ORDER BY id LIMIT ${size}
  `
  return rows.map(subscriptionFromRow)
}

export async function putReminderSubscription(userId: string, input: ReminderSubscriptionUpdate): Promise<ReminderSubscription> {
  const { source, enabled, expectedRevision } = parseReminderSubscriptionUpdate(input)
  const sql = await database()
  const boardId = source.scope === 'shared' ? source.boardId : ''
  // Existing opt-outs remain possible after deletion, schedule removal, or membership revocation.
  if (!enabled && expectedRevision > 0) {
    const rows = await sql`
      UPDATE cof_reminder_subscriptions SET enabled = FALSE, revision = revision + 1, updated_at = NOW()
      WHERE user_id = ${userId} AND scope = ${source.scope} AND board_id = ${boardId}
        AND task_id = ${source.taskId} AND revision = ${expectedRevision}
      RETURNING *, membership_joined_at::text AS membership_joined_at
    `
    if (!rows[0]) conflict()
    return publicReminderSubscription(subscriptionFromRow(rows[0]))
  }
  const current = await sql`
    SELECT revision FROM cof_reminder_subscriptions
    WHERE user_id = ${userId} AND scope = ${source.scope} AND board_id = ${boardId} AND task_id = ${source.taskId}
  `
  if ((current[0] ? Number(current[0].revision) : 0) !== expectedRevision) conflict()
  const authoritative = await readReminderSource(userId, source)
  if (!authoritative.available) {
    throw createError({ statusCode: 404, statusMessage: 'Reminder source unavailable' })
  }
  if (enabled && (!authoritative.schedule || authoritative.task.archived
    || (authoritative.task.type !== 'HABIT' && authoritative.task.done))) {
    throw createError({ statusCode: 422, statusMessage: 'An active task with a complete schedule is required' })
  }
  const fingerprint = authoritative.schedule ? reminderScheduleFingerprint(authoritative.schedule) : null
  const snapshot = JSON.stringify(authoritative.snapshot)
  // Lock and compare the validated snapshot in the same statement as the optimistic write.
  const rows = await sql`
    WITH personal_source AS MATERIALIZED (
      SELECT user_id FROM cof_sync_state
      WHERE ${source.scope} = 'personal' AND user_id = ${userId} AND payload = ${snapshot}::jsonb
      FOR SHARE
    ), shared_source AS MATERIALIZED (
      SELECT b.id FROM cof_shared_boards b
      INNER JOIN cof_shared_board_members m ON m.board_id = b.id
        AND m.user_id = ${userId} AND m.invite_status = 'accepted'
      WHERE ${source.scope} = 'shared' AND b.id = ${boardId} AND b.payload = ${snapshot}::jsonb
        AND m.joined_at = ${authoritative.membershipJoinedAt}::timestamptz
      FOR SHARE OF b, m
    )
    INSERT INTO cof_reminder_subscriptions (
      id, user_id, scope, board_id, task_id, enabled, schedule_fingerprint, schedule_revision, membership_joined_at
    )
    SELECT ${randomUUID()}, ${userId}, ${source.scope}, ${boardId}, ${source.taskId}, ${enabled},
      ${fingerprint}, ${fingerprint ? 1 : 0}, ${authoritative.membershipJoinedAt}::timestamptz
    WHERE (EXISTS (SELECT 1 FROM personal_source) OR EXISTS (SELECT 1 FROM shared_source))
      AND (${expectedRevision}::bigint = 0 OR EXISTS (
        SELECT 1 FROM cof_reminder_subscriptions WHERE user_id = ${userId} AND scope = ${source.scope}
          AND board_id = ${boardId} AND task_id = ${source.taskId} AND revision = ${expectedRevision}
      ))
    ON CONFLICT (user_id, scope, board_id, task_id) DO UPDATE
    SET enabled = EXCLUDED.enabled, revision = cof_reminder_subscriptions.revision + 1,
      schedule_fingerprint = EXCLUDED.schedule_fingerprint,
      schedule_revision = cof_reminder_subscriptions.schedule_revision
        + CASE WHEN cof_reminder_subscriptions.schedule_fingerprint IS DISTINCT FROM EXCLUDED.schedule_fingerprint THEN 1 ELSE 0 END,
      membership_joined_at = EXCLUDED.membership_joined_at, updated_at = NOW()
    WHERE cof_reminder_subscriptions.revision = ${expectedRevision}
    RETURNING *, membership_joined_at::text AS membership_joined_at
  `
  if (!rows[0]) conflict()
  return publicReminderSubscription(subscriptionFromRow(rows[0]))
}

export async function disableReminderSubscription(userId: string, id: string): Promise<ReminderSubscription> {
  const sql = await database()
  const rows = await sql`
    UPDATE cof_reminder_subscriptions SET enabled = FALSE, revision = revision + 1, updated_at = NOW()
    WHERE user_id = ${userId} AND id = ${id}
    RETURNING *, membership_joined_at::text AS membership_joined_at
  `
  if (!rows[0]) throw createError({ statusCode: 404, statusMessage: 'Subscription not found' })
  return publicReminderSubscription(subscriptionFromRow(rows[0]))
}

// A snapshot, not a dispatch authorization: task 7 must recheck within its claim/dispatch lifecycle.
export async function readReminderDeliveryState(userId: string, id: string, occurrenceDate: string): Promise<ReminderDeliveryState> {
  if (!isReminderDateKey(occurrenceDate)) throw new TypeError('Invalid occurrence date')
  const subscription = await getReminderSubscription(userId, id)
  if (!subscription?.enabled) return { eligible: false, reason: 'subscription_disabled' }
  const preferences = await getNotificationPreferences(userId)
  if (!preferences.enabled) return { eligible: false, reason: 'preferences_disabled' }
  const source = await readReminderSource(userId, subscription.source)
  if (!source.available) return { eligible: false, reason: source.reason }
  if (source.membershipJoinedAt !== subscription.membershipJoinedAt) return { eligible: false, reason: 'membership_changed' }
  if (source.task.archived) return { eligible: false, reason: 'archived' }
  if (!source.schedule) return { eligible: false, reason: 'missing_schedule' }
  if (reminderScheduleFingerprint(source.schedule) !== subscription.scheduleFingerprint) {
    return { eligible: false, reason: 'schedule_changed' }
  }
  const completed = source.task.type === 'HABIT'
    ? isHabitCompletedForOccurrence(source.task, source.completionLog, occurrenceDate, source.schedule.timezone)
    : source.task.done
  if (completed) return { eligible: false, reason: 'completed' }
  const occurrence = getReminderOccurrence(source.schedule, occurrenceDate)
  return occurrence ? { eligible: true, subscription, preferences, source, occurrence }
    : { eligible: false, reason: 'wrong_occurrence' }
}

export function reminderEventId(userId: string, source: ReminderSource, occurrenceDate: string, stage: ReminderStage): string {
  const validated = parseReminderSource(source)
  if (!isReminderDateKey(occurrenceDate) || !['before', 'due'].includes(stage)) throw new TypeError('Invalid reminder event')
  return `reminder_${createHash('sha256').update(JSON.stringify([
    userId, validated.scope, validated.scope === 'shared' ? validated.boardId : '', validated.taskId, occurrenceDate, stage,
  ])).digest('hex')}`
}

function eventFromRow(row: Row): ReminderEvent {
  return {
    id: String(row.id), subscriptionId: String(row.subscription_id), userId: String(row.user_id), source: sourceFromRow(row),
    occurrenceDate: String(row.occurrence_date), stage: row.stage as ReminderStage, fireAt: iso(row.fire_at),
    scheduleFingerprint: String(row.schedule_fingerprint), scheduleRevision: Number(row.schedule_revision),
    subscriptionRevision: Number(row.subscription_revision), preferenceRevision: Number(row.preference_revision),
    status: row.status as ReminderEvent['status'], attempts: Number(row.attempts),
    nextRetryAt: row.next_retry_at ? iso(row.next_retry_at) : null,
    leaseUntil: row.lease_until ? iso(row.lease_until) : null,
    leaseToken: row.lease_token == null ? null : String(row.lease_token),
    deliveredAt: row.delivered_at ? iso(row.delivered_at) : null,
    createdAt: iso(row.created_at), updatedAt: iso(row.updated_at),
  }
}

export async function getReminderEvent(userId: string, id: string): Promise<ReminderEvent | null> {
  const sql = await database()
  const rows = await sql`
    SELECT *, occurrence_date::text AS occurrence_date FROM cof_reminder_events WHERE user_id = ${userId} AND id = ${id}
  `
  return rows[0] ? eventFromRow(rows[0]) : null
}

// Insert-only reservation. Reconciliation, cancellation, leases, retries, and dispatch belong to task 7.
export async function createReminderEvent(
  userId: string, subscriptionId: string, occurrenceDate: string, stage: ReminderStage,
): Promise<ReminderEvent | null> {
  if (!['before', 'due'].includes(stage)) throw new TypeError('Invalid reminder stage')
  const state = await readReminderDeliveryState(userId, subscriptionId, occurrenceDate)
  if (!state.eligible) return null
  const { subscription, preferences, occurrence } = state
  const id = reminderEventId(userId, subscription.source, occurrenceDate, stage)
  const fireAt = new Date(stage === 'before' ? occurrence.beforeAt : occurrence.dueAt).toISOString()
  const sql = await database()
  const rows = await sql`
    INSERT INTO cof_reminder_events (
      id, subscription_id, user_id, scope, board_id, task_id, occurrence_date, stage, fire_at,
      schedule_fingerprint, schedule_revision, subscription_revision, preference_revision
    )
    SELECT ${id}, s.id, s.user_id, s.scope, s.board_id, s.task_id, ${occurrenceDate}::date, ${stage}, ${fireAt}::timestamptz,
      s.schedule_fingerprint, s.schedule_revision, s.revision, p.revision
    FROM cof_reminder_subscriptions s
    INNER JOIN cof_notification_preferences p ON p.user_id = s.user_id
    WHERE s.id = ${subscriptionId} AND s.user_id = ${userId} AND s.enabled AND p.enabled
      AND s.revision = ${subscription.revision} AND s.schedule_revision = ${subscription.scheduleRevision}
      AND s.schedule_fingerprint = ${subscription.scheduleFingerprint} AND p.revision = ${preferences.revision}
      AND ${fireAt}::timestamptz > NOW()
    ON CONFLICT (user_id, scope, board_id, task_id, occurrence_date, stage) DO NOTHING
    RETURNING *, occurrence_date::text AS occurrence_date
  `
  return rows[0] ? eventFromRow(rows[0]) : getReminderEvent(userId, id)
}
