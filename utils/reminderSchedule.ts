import type {
  NotificationPreferencesUpdate,
  ReminderCompletion,
  ReminderOccurrence,
  ReminderSchedule,
  ReminderSource,
  ReminderSubscriptionUpdate,
} from '../types/reminder.types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const TASK_TYPES = new Set(['HABIT', 'TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'PURCHASE'])

export function isReminderRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isReminderDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function isReminderTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function normalizeReminderTimezone(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_+\/-]{0,99}$/.test(value)) return null
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone
  } catch {
    return null
  }
}

function entityId(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max
    && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value)
}

function hasOnlyKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

export function parseReminderSource(value: unknown): ReminderSource {
  if (!isReminderRecord(value) || !entityId(value.taskId, 128)) throw new TypeError('Invalid reminder source')
  if (value.scope === 'personal' && hasOnlyKeys(value, ['scope', 'taskId'])) {
    return { scope: 'personal', taskId: value.taskId }
  }
  if (value.scope === 'shared' && entityId(value.boardId, 80)
    && hasOnlyKeys(value, ['scope', 'boardId', 'taskId'])) {
    return { scope: 'shared', boardId: value.boardId, taskId: value.taskId }
  }
  throw new TypeError('Invalid reminder source')
}

export function isReminderRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER
}

export function parseReminderSubscriptionUpdate(value: unknown): ReminderSubscriptionUpdate {
  if (!isReminderRecord(value) || !hasOnlyKeys(value, ['source', 'enabled', 'expectedRevision'])
    || typeof value.enabled !== 'boolean' || !isReminderRevision(value.expectedRevision)) {
    throw new TypeError('Invalid subscription update')
  }
  return { source: parseReminderSource(value.source), enabled: value.enabled, expectedRevision: value.expectedRevision }
}

export function parseNotificationPreferencesUpdate(value: unknown): NotificationPreferencesUpdate {
  if (!isReminderRecord(value) || !hasOnlyKeys(value, ['enabled', 'expectedRevision'])
    || typeof value.enabled !== 'boolean' || !isReminderRevision(value.expectedRevision)) {
    throw new TypeError('Invalid notification preferences')
  }
  return { enabled: value.enabled, expectedRevision: value.expectedRevision }
}

export function deriveReminderSchedule(task: unknown, scope: ReminderSource['scope']): ReminderSchedule | null {
  if (!isReminderRecord(task) || typeof task.type !== 'string' || !TASK_TYPES.has(task.type)) return null
  const timezone = normalizeReminderTimezone(task.scheduleTimezone)
  if (!timezone || !isReminderTime(task.targetTime)) return null
  if (task.type === 'HABIT') {
    return scope === 'personal' ? { kind: 'daily', time: task.targetTime, timezone } : null
  }
  return isReminderDateKey(task.targetDate)
    ? { kind: 'once', date: task.targetDate, time: task.targetTime, timezone }
    : null
}

function formatter(timezone: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, calendar: 'gregory', numberingSystem: 'latn',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  })
}

function wallParts(format: Intl.DateTimeFormat, at: number): { date: string; time: string; second: string } {
  const parts = Object.fromEntries(format.formatToParts(at).map((part) => [part.type, part.value]))
  return {
    date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    second: parts.second,
  }
}

export function reminderDateKeyAt(at: number, timezone: string): string {
  const normalized = normalizeReminderTimezone(timezone)
  if (!normalized || !Number.isFinite(new Date(at).getTime())) throw new TypeError('Invalid date or timezone')
  return wallParts(formatter(normalized), at).date
}

export function reminderCompletionDateKey(entry: ReminderCompletion, legacyTimezone?: string): string | null {
  // Exact dates survive timezone changes; legacy records retain local-calendar interpretation.
  if (isReminderDateKey(entry.dateKey)) return entry.dateKey
  if (!Number.isFinite(entry.at) || !Number.isFinite(new Date(entry.at).getTime())) return null
  if (legacyTimezone) return reminderDateKeyAt(entry.at, legacyTimezone)
  const date = new Date(entry.at)
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function isHabitCompletedForOccurrence(
  task: { id: string; lastCompletedAt?: number },
  completionLog: readonly ReminderCompletion[],
  occurrenceDate: string,
  legacyTimezone?: string,
): boolean {
  const entries = completionLog.filter((entry) => entry.taskId === task.id)
  if (entries.some((entry) => reminderCompletionDateKey(entry, legacyTimezone) === occurrenceDate)) return true
  // A retained explicit day must not also be counted under its timestamp's new timezone.
  if (!task.lastCompletedAt || entries.some((entry) => entry.at === task.lastCompletedAt)) return false
  return reminderCompletionDateKey({ taskId: task.id, at: task.lastCompletedAt }, legacyTimezone) === occurrenceDate
}

export function resolveReminderWallTime(date: string, time: string, timezone: string): number {
  // Resolve folds to the first instant, and gaps to the first valid wall-clock minute (not a shifted minute).
  const normalized = normalizeReminderTimezone(timezone)
  if (!isReminderDateKey(date) || !isReminderTime(time) || !normalized) throw new TypeError('Invalid reminder schedule')
  const format = formatter(normalized)
  const target = Date.parse(`${date}T${time}:00.000Z`)
  const wallStamp = (at: number) => {
    const parts = wallParts(format, at)
    return Date.parse(`${parts.date}T${parts.time}:${parts.second}.000Z`)
  }
  const offsets = new Set<number>()
  for (let hour = -48; hour <= 48; hour += 6) {
    const at = target + hour * HOUR
    offsets.add(wallStamp(at) - at)
  }
  const exact = [...offsets].map((offset) => target - offset).filter((at) => wallStamp(at) === target)
  if (exact.length) return Math.min(...exact)

  // The bounded fallback also covers half-hour transitions and a skipped calendar day.
  let bestWall = Infinity
  let bestAt = Infinity
  for (let at = target - 36 * HOUR; at <= target + 36 * HOUR; at += MINUTE) {
    const wall = wallStamp(at)
    if (wall >= target && (wall < bestWall || (wall === bestWall && at < bestAt))) {
      bestWall = wall
      bestAt = at
    }
  }
  if (!Number.isFinite(bestAt)) throw new RangeError('Unresolvable reminder schedule')
  return bestAt
}

export function getReminderOccurrence(schedule: ReminderSchedule, occurrenceDate: string): ReminderOccurrence | null {
  if (!isReminderDateKey(occurrenceDate)) throw new TypeError('Invalid occurrence date')
  if (schedule.kind === 'once' && schedule.date !== occurrenceDate) return null
  const dueAt = resolveReminderWallTime(occurrenceDate, schedule.time, schedule.timezone)
  return { occurrenceDate, dueAt, beforeAt: dueAt - 15 * MINUTE }
}
