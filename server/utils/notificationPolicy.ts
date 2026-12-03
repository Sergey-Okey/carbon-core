import type { NotificationPriority } from './notificationsStorage'

export type PolicyAction = 'push' | 'digest' | 'silent'

export interface PolicyVerdict {
  action: PolicyAction
  reason: 'allowed' | 'budget' | 'quiet' | 'invalid'
}

export interface PushPresentation {
  tag: string
  title: string
  body: string
}

const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const DEDUPE_KEY_MAX = 160

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function envHour(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 23 ? Math.floor(parsed) : fallback
}

const maxKeys = envInt('NOTIFICATION_POLICY_MAX_KEYS', 20_000)

interface BudgetCell {
  hourCount: number
  hourResetAt: number
  dayCount: number
  dayResetAt: number
}

const budgets = new Map<string, BudgetCell>()
const quietPending = new Map<string, number>()
const digestResetAt = new Map<string, number>()
let nextSweepAt = 0

function sweep(now: number) {
  for (const [key, cell] of budgets) {
    if (cell.dayResetAt <= now) budgets.delete(key)
  }
  for (const [key, resetAt] of digestResetAt) {
    if (resetAt <= now) {
      digestResetAt.delete(key)
      quietPending.delete(key)
    }
  }
}

function trim(now: number) {
  if (budgets.size + quietPending.size <= maxKeys) return
  sweep(now)
  if (budgets.size + quietPending.size <= maxKeys) return
  budgets.clear()
  quietPending.clear()
  digestResetAt.clear()
}

function maybeSweep(now: number) {
  if (now >= nextSweepAt) {
    nextSweepAt = now + 60_000
    sweep(now)
  }
}

function budgetTier(priority: NotificationPriority): 'low' | 'normal' | 'high' {
  if (priority === 'low') return 'low'
  if (priority === 'high' || priority === 'critical') return 'high'
  return 'normal'
}

function budgetLimits(tier: 'low' | 'normal' | 'high'): { perHour: number; perDay: number } {
  if (tier === 'low') {
    return {
      perHour: envInt('NOTIFICATION_BUDGET_LOW_PER_HOUR', 2),
      perDay: envInt('NOTIFICATION_BUDGET_LOW_PER_DAY', 6),
    }
  }
  if (tier === 'high') {
    return {
      perHour: envInt('NOTIFICATION_BUDGET_HIGH_PER_HOUR', 12),
      perDay: envInt('NOTIFICATION_BUDGET_HIGH_PER_DAY', 40),
    }
  }
  return {
    perHour: envInt('NOTIFICATION_BUDGET_NORMAL_PER_HOUR', 6),
    perDay: envInt('NOTIFICATION_BUDGET_NORMAL_PER_DAY', 20),
  }
}

const formatCache = new Map<string, Intl.DateTimeFormat>()

function localHour(now: Date, timeZone: string | null | undefined): number {
  const zone = timeZone && timeZone.trim() ? timeZone.trim() : 'UTC'
  let formatter = formatCache.get(zone)
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hour: '2-digit',
        hourCycle: 'h23',
      })
    } catch {
      formatter = new Intl.DateTimeFormat('en-US', { hour: '2-digit', hourCycle: 'h23' })
    }
    formatCache.set(zone, formatter)
  }
  if (formatCache.size > 64) formatCache.clear()
  const part = formatter.formatToParts(now).find((item) => item.type === 'hour')
  const hour = Number(part?.value ?? '0')
  return Number.isFinite(hour) ? hour % 24 : 0
}

export function inQuietHours(now: Date = new Date(), timeZone?: string | null): boolean {
  const start = envHour('NOTIFICATION_QUIET_START_HOUR', 23)
  const end = envHour('NOTIFICATION_QUIET_END_HOUR', 7)
  if (start === end) return false
  const hour = localHour(now, timeZone)
  return start < end
    ? hour >= start && hour < end
    : hour >= start || hour < end
}

function normalizePriority(value: unknown): NotificationPriority {
  const text = String(value ?? '').trim()
  return text === 'low' || text === 'normal' || text === 'high' || text === 'critical'
    ? text
    : 'normal'
}

export function decidePush(input: {
  userId: string
  priority?: NotificationPriority | string
  now?: Date
  timeZone?: string | null
}): PolicyVerdict {
  const owner = String(input.userId ?? '').trim()
  if (!owner) return { action: 'silent', reason: 'invalid' }

  const now = input.now instanceof Date && !Number.isNaN(input.now.getTime())
    ? input.now
    : new Date()
  const timestamp = now.getTime()
  maybeSweep(timestamp)
  trim(timestamp)

  const priority = normalizePriority(input.priority)
  if (priority === 'critical') return { action: 'push', reason: 'allowed' }

  const tier = budgetTier(priority)
  const cell = budgets.get(`${owner}:${tier}`)
  const limits = budgetLimits(tier)
  if (cell && (cell.hourResetAt > timestamp && cell.hourCount >= limits.perHour
    || cell.dayResetAt > timestamp && cell.dayCount >= limits.perDay)) {
    return { action: 'silent', reason: 'budget' }
  }

  if (inQuietHours(now, input.timeZone)) {
    const pending = (quietPending.get(owner) ?? 0) + 1
    quietPending.set(owner, pending)
    if (!digestResetAt.has(owner)) digestResetAt.set(owner, timestamp + DAY_MS)
    return { action: 'digest', reason: 'quiet' }
  }

  return { action: 'push', reason: 'allowed' }
}

export function recordPushSent(
  userId: string,
  priority?: NotificationPriority | string,
  now?: Date,
): void {
  const owner = String(userId ?? '').trim()
  if (!owner) return
  const normalized = normalizePriority(priority)
  if (normalized === 'critical') return

  const timestamp = now instanceof Date && !Number.isNaN(now.getTime())
    ? now.getTime()
    : Date.now()
  maybeSweep(timestamp)
  const tier = budgetTier(normalized)
  const key = `${owner}:${tier}`
  const cell = budgets.get(key)
  if (!cell) {
    budgets.set(key, {
      hourCount: 1,
      hourResetAt: timestamp + HOUR_MS,
      dayCount: 1,
      dayResetAt: timestamp + DAY_MS,
    })
    return
  }
  if (cell.hourResetAt <= timestamp) {
    cell.hourCount = 0
    cell.hourResetAt = timestamp + HOUR_MS
  }
  if (cell.dayResetAt <= timestamp) {
    cell.dayCount = 0
    cell.dayResetAt = timestamp + DAY_MS
  }
  cell.hourCount += 1
  cell.dayCount += 1
}

export function takeQuietDigest(userId: string): number {
  const owner = String(userId ?? '').trim()
  if (!owner) return 0
  const pending = quietPending.get(owner) ?? 0
  quietPending.delete(owner)
  digestResetAt.delete(owner)
  return pending
}

export function buildDedupeKey(
  kind: string,
  now: Date = new Date(),
  windowMs?: number,
): string {
  const clean = String(kind ?? '').trim().slice(0, 64)
  const window = envInt('NOTIFICATION_DEDUPE_WINDOW_MS', DAY_MS)
  const effective = Number.isFinite(windowMs) && (windowMs as number) > 0
    ? Math.max(60_000, Math.floor(windowMs as number))
    : window
  const bucket = Math.floor(now.getTime() / effective)
  return `${clean}:${bucket}`.slice(0, DEDUPE_KEY_MAX)
}

const PUSH_TAG_PREFIX = 'cof-'
const PUSH_GENERIC_TAG = 'cof-notifications'
const PUSH_KIND_MAX = 64
const PUSH_TAG_MAX = 48

const pushCopy: Record<string, { title: string; body: string; staticOnly?: boolean }> = {
  'daily-plan': { title: 'План дня', body: 'Разбери входящие задачи и расставь приоритеты.' },
  'habit-check': { title: 'Время привычки', body: 'Отметь привычку — прогресс подтянется на всех устройствах.' },
  'focus-checkin': { title: 'Время фокуса', body: 'Короткая фокус-сессия, чтобы не сбиться с ритма.' },
  'weekly-review': { title: 'Обзор недели', body: 'Посмотри, что закрылось за неделю и что отвалилось.' },
  'personal-reminder': { title: 'Напоминание', body: 'Подошло время из твоего расписания.', staticOnly: true },
  'board_invite': { title: 'Приглашение на доску', body: 'Тебя приглашают на общую доску.' },
  'board_member_joined': { title: 'Новый участник доски', body: 'На общую доску пришёл новый участник.' },
  'friend_request': { title: 'Запрос дружбы', body: 'Тебя хотят добавить в друзья.' },
  'friend_accepted': { title: 'Заявка принята', body: 'Твою заявку на дружбу приняли.' },
}

function pushText(value: unknown, fallback: string): string {
  const text = String(value ?? '').trim()
  return text || fallback
}

function pushTagFor(cleanKind: string): string {
  return `${PUSH_TAG_PREFIX}${cleanKind.replace(/_/g, '-')}`.slice(0, PUSH_TAG_MAX)
}

export function pushPresentationFor(
  kind: unknown,
  callerTitle?: unknown,
  callerBody?: unknown,
): PushPresentation {
  const clean = String(kind ?? '').trim().toLowerCase().slice(0, PUSH_KIND_MAX)
  const copy = clean ? pushCopy[clean] : undefined
  if (!copy) {
    return {
      tag: PUSH_GENERIC_TAG,
      title: pushText(callerTitle, ''),
      body: pushText(callerBody, ''),
    }
  }
  if (copy.staticOnly) return { tag: pushTagFor(clean), title: copy.title, body: copy.body }
  return {
    tag: pushTagFor(clean),
    title: pushText(callerTitle, copy.title),
    body: pushText(callerBody, copy.body),
  }
}

export const PUSH_TAG_KINDS = Object.keys(pushCopy)

// Напоминания (правила расписания и личные) доставляются пушем и тостом, но в
// историю уведомлений не попадают: в истории только важное — заявки в друзья,
// приглашения на доски, ответы на них. Список — единственный источник правды:
// по нему фильтруют и лента, и счётчик непрочитанных.
export const REMINDER_KINDS = [
  'daily-plan',
  'habit-check',
  'focus-checkin',
  'weekly-review',
  'personal-reminder',
] as const

export function resetNotificationPolicyState(): void {
  budgets.clear()
  quietPending.clear()
  digestResetAt.clear()
  formatCache.clear()
  nextSweepAt = 0
}
