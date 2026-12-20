import { readAnalyticsConsent } from '~/composables/useAnalytics'
import { isYandexMetrikaInitialized, YANDEX_METRIKA_ID } from '~/utils/yandexMetrika'

// Only these identifiers may cross the analytics boundary. No event payloads.
const events = [
  'landing_view', 'goal_entered', 'plan_preview',
  'registration_complete', 'plan_accepted', 'first_task_completed', 'return_day_one',
] as const
type FunnelEvent = typeof events[number]

// app.vue reports a successful registration before removing the OAuth flags.
// Keep it for that single route replacement, never persist or report the flags.
let pendingRegistration: { account: string; today: string } | undefined

export function flushRegistrationMilestone() {
  const registration = pendingRegistration
  pendingRegistration = undefined
  if (!registration || location.pathname !== '/app' || location.search || location.hash) return
  recordMilestone(registration.account, 'registration', registration.today)
}

export function trackFunnel(event: FunnelEvent): boolean {
  if (!import.meta.client || !events.includes(event) || readAnalyticsConsent() !== 'granted') return false
  if (!isYandexMetrikaInitialized() || typeof window.ym !== 'function') return false
  try {
    window.ym(YANDEX_METRIKA_ID, 'reachGoal', event)
    return true
  } catch {
    return false
  }
}

// Registration cohorts are local to this browser. Dates are local calendar days,
// so the next day still counts when the clock changes overnight.
export function recordMilestone(
  account: string, action: 'registration' | 'visit' | 'completion', today: string,
) {
  if (!import.meta.client || !account || readAnalyticsConsent() !== 'granted') return
  if (action === 'registration' && location.pathname === '/app' &&
    location.search === '?oauth=success&refresh=1&welcome=1' && !location.hash) {
    pendingRegistration = { account, today }
    return
  }
  const key = 'cof-activation:' + account
  try {
    const stored = localStorage.getItem(key)
    if (!stored) {
      if (action === 'registration' && trackFunnel('registration_complete')) {
        localStorage.setItem(key, JSON.stringify({ day: today }))
      }
      return
    }
    const state = JSON.parse(stored)
    if (typeof state?.day !== 'string') return
    if (action === 'completion' && !state.completed && trackFunnel('first_task_completed')) {
      state.completed = true
    } else if (action === 'visit' && !state.returned &&
      Date.parse(today) - Date.parse(state.day) === 86_400_000 && trackFunnel('return_day_one')) {
      state.returned = true
    } else return
    localStorage.setItem(key, JSON.stringify(state))
  } catch {
    // A blocked counter or storage cannot prevent onboarding.
  }
}
