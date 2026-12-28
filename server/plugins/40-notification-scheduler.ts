import { readTimiAiConfig } from '../utils/aiConfig'
import { loadSupportApproach } from '../utils/aiMemory'
import { isDatabaseConfigured } from '../utils/database'
import { isLocalRuntime } from '../utils/runtimeMode'
import { readSyncState, readSyncStateStrict } from '../utils/syncStorage'
import { TIMI_CHECK_IN_KIND } from '../utils/timiGuideCheckIn'
import { timiDailyPlan } from '../utils/timiDailyPlan'
import { generateTimiCheckIn, timiMomentum } from '../utils/timiMomentum'
import {
  claimTimiCheckIn,
  readTimiCheckIn,
  listDueReminders,
  listDueRules,
  markReminderDelivered,
  markRuleFired,
  notifyWithPush,
  sendBudgetedPush,
  type DueNotificationRule,
} from '../utils/notificationsStorage'
import {
  inQuietHours,
  takeQuietDigest,
} from '../utils/notificationPolicy'

const SCHEDULER_INTERVAL_MS = 60_000
const RULE_PRIORITY = 'normal'
const GUIDE_CONCURRENCY = 4
const GUIDE_PER_PASS = 16

const digestWatch = new Map<string, string | null>()

async function fireRule(rule: DueNotificationRule, now: Date) {
  // Legacy generic reminders have no useful context; retire their delivery
  // without deleting user rules or existing records.
  if (rule.kind !== 'daily-plan') return true
  // An unavailable snapshot is not an empty plan. Retry on the next pass.
  const plan = timiDailyPlan(await readSyncStateStrict(rule.userId), now, rule.timezone)
  if (!plan) return true
  const dedupeKey = 'daily-plan:' + plan.day
  const outcome = await notifyWithPush({
    userId: rule.userId,
    kind: rule.kind,
    title: 'План на сегодня',
    body: plan.body,
    pushBody: plan.pushBody,
    dedupeKey,
    priority: RULE_PRIORITY,
    timeZone: rule.timezone,
  })
  if (outcome.action === 'digest') {
    digestWatch.set(rule.userId, rule.timezone ?? null)
  }
  // A nonempty ID proves a durable inbox row, including a deduped retry.
  return Boolean(outcome.id)
}

async function fireGuide(rule: DueNotificationRule, now: Date) {
  if (!await claimTimiCheckIn(rule, now)) return
  const config = readTimiAiConfig()
  if (!config) return
  const state = await readSyncState(rule.userId)
  const guide = timiMomentum(state, now, rule)
  if (!guide) return
  const style = await loadSupportApproach(rule.userId).catch(() => null)
  const body = await generateTimiCheckIn(config, guide.context, style)
  if (!body) return
  const current = await readTimiCheckIn(rule.userId)
  if (!current || current.at_time !== rule.atTime || Number(current.weekday_mask) !== rule.weekdayMask || current.timezone !== rule.timezone) return
  const outcome = await notifyWithPush({
    userId: rule.userId,
    kind: TIMI_CHECK_IN_KIND,
    title: 'Тими · Поддержка',
    body,
    pushBody: 'Личная подсказка по твоей цели.',
    dedupeKey: 'timi-guide:' + rule.id + ':' + guide.date,
    priority: RULE_PRIORITY,
    timeZone: rule.timezone,
  })
  if (outcome.action === 'digest') digestWatch.set(rule.userId, rule.timezone ?? null)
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

export async function schedulerPass(now: Date) {
  const rules = await listDueRules(now)
  for (const rule of rules) {
    if (rule.kind === TIMI_CHECK_IN_KIND) continue
    try {
      if (await fireRule(rule, now)) await markRuleFired(rule.id, now)
    } catch (error) {
      console.warn('[cof] notification rule failed', rule.id, error)
    }
  }
  const reminders = await listDueReminders(now)
  for (const reminder of reminders) {
    try {
      const outcome = await notifyWithPush({
        userId: reminder.userId,
        kind: 'personal-reminder',
        title: 'Напоминание',
        body: reminder.body,
        dedupeKey: `reminder:${reminder.id}`,
        priority: RULE_PRIORITY,
      })
      // Do not advance delivered_at until the notification exists. A push
      // failure after insert is safely deduped on the next scheduler pass.
      if (outcome.id) await markReminderDelivered(reminder.id)
    } catch (error) {
      console.warn('[cof] personal reminder failed', reminder.id, error)
    }
  }
  await drainDigests(now)
  const checks = rules.filter(rule => rule.kind === TIMI_CHECK_IN_KIND).slice(0, GUIDE_PER_PASS)
  for (let i = 0; i < checks.length; i += GUIDE_CONCURRENCY) {
    await Promise.all(checks.slice(i, i + GUIDE_CONCURRENCY).map(rule => fireGuide(rule, now).catch(() => {
      console.warn('[cof] Timi check-in unavailable')
    })))
  }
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
