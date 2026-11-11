import { isDatabaseConfigured } from '../utils/database'
import { isLocalRuntime } from '../utils/runtimeMode'
import {
  listDueReminders,
  listDueRules,
  markReminderDelivered,
  markRuleFired,
  notifyWithPush,
  sendBudgetedPush,
  type DueNotificationRule,
} from '../utils/notificationsStorage'
import {
  buildDedupeKey,
  inQuietHours,
  takeQuietDigest,
} from '../utils/notificationPolicy'

const SCHEDULER_INTERVAL_MS = 60_000
const RULE_PRIORITY = 'normal'

const ruleCopy: Record<string, { title: string; body: string }> = {
  'daily-plan': { title: 'План дня', body: 'Разбери входящие задачи и расставь приоритеты.' },
  'habit-check': { title: 'Время привычки', body: 'Отметь привычку — прогресс подтянется на всех устройствах.' },
  'focus-checkin': { title: 'Время фокуса', body: 'Короткая фокус-сессия, чтобы не сбиться с ритма.' },
  'weekly-review': { title: 'Обзор недели', body: 'Посмотри, что закрылось за неделю и что отвалилось.' },
}

const fallbackCopy = { title: 'Напоминание', body: 'Подошло время из твоего расписания.' }

const digestWatch = new Map<string, string | null>()

async function fireRule(rule: DueNotificationRule, now: Date) {
  const copy = ruleCopy[rule.kind] ?? fallbackCopy
  const dedupeKey = rule.dedupeKey ?? buildDedupeKey(`rule:${rule.id}`, now)
  const outcome = await notifyWithPush({
    userId: rule.userId,
    kind: rule.kind,
    title: copy.title,
    body: copy.body,
    dedupeKey,
    priority: RULE_PRIORITY,
    timeZone: rule.timezone,
  })
  if (outcome.action === 'digest') {
    digestWatch.set(rule.userId, rule.timezone ?? null)
  }
}

async function drainDigests(now: Date) {
  for (const [userId, timeZone] of digestWatch) {
    if (inQuietHours(now, timeZone)) continue
    digestWatch.delete(userId)
    const pending = takeQuietDigest(userId)
    if (pending <= 0) continue
    await sendBudgetedPush({ userId, priority: RULE_PRIORITY, now, timeZone })
  }
}

async function schedulerPass(now: Date) {
  const rules = await listDueRules(now)
  for (const rule of rules) {
    try {
      await fireRule(rule, now)
    } catch (error) {
      console.warn('[cof] notification rule failed', rule.id, error)
    } finally {
      await markRuleFired(rule.id).catch(() => false)
    }
  }
  const reminders = await listDueReminders(now)
  for (const reminder of reminders) {
    try {
      await notifyWithPush({
        userId: reminder.userId,
        kind: 'personal-reminder',
        title: 'Напоминание',
        body: reminder.body,
        dedupeKey: `reminder:${reminder.id}`,
        priority: RULE_PRIORITY,
      })
    } catch (error) {
      console.warn('[cof] personal reminder failed', reminder.id, error)
    } finally {
      await markReminderDelivered(reminder.id).catch(() => false)
    }
  }
  await drainDigests(now)
}

export default defineNitroPlugin((nitroApp) => {
  if (isLocalRuntime() || !isDatabaseConfigured()) return

  let busy = false
  const runPass = () => {
    if (busy) return
    busy = true
    schedulerPass(new Date())
      .catch((error) => {
        console.warn('[cof] notification scheduler pass failed', error)
      })
      .finally(() => {
        busy = false
      })
  }

  const timer = setInterval(runPass, SCHEDULER_INTERVAL_MS) as unknown as NodeJS.Timeout
  timer.unref?.()

  nitroApp.hooks.hook('close', async () => {
    clearInterval(timer)
  })
})
