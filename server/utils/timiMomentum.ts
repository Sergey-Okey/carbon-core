import type { AiConfig } from './aiConfig'
import { requestOnce } from './aiProvider'
import { looksLikeSecret } from './aiProtocol'
import { buildTimiDay } from './timiDailyPlan'
import { supportApproaches, type SupportApproach } from './timiSupportFeedback'
import type { StoredSyncState } from './syncStorage'

const minuteOfDay = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5))

export function timiMomentum(state: StoredSyncState, now: Date, schedule: {
  atTime: string; timezone?: string | null; weekdayMask: number
}) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.atTime)) return null
  const { signals } = buildTimiDay(state, now, schedule.timezone)
  const lateBy = minuteOfDay(signals.time!) - minuteOfDay(schedule.atTime)
  if (lateBy < 0 || lateBy >= 60) return null
  if (!(signals.hasCandidate || signals.completedToday || (signals.completedThisWeek && weekly(schedule.weekdayMask)))) return null

  return {
    date: signals.today!,
    context: {
      openToday: Math.min(signals.count, 99),
      hasOtherEligibleWork: signals.hasCandidate && signals.count === 0,
      overdue: Math.min(signals.overdueCount, 99),
      hasTimedDeadlineToday: signals.hasTimedDeadline,
      completedToday: Math.min(signals.completedToday, 99),
      completedLastSevenDays: Math.min(signals.completedThisWeek, 99),
      weeklyReview: weekly(schedule.weekdayMask),
      timeOfDay: minuteOfDay(signals.time!) < 720 ? 'утро' : minuteOfDay(signals.time!) < 1080 ? 'день' : 'вечер',
      nextTaskType: signals.taskKind,
      observedCompletionPeriod: signals.observedCompletionPeriod,
    },
  }
}

function weekly(mask: number) {
  return mask > 0 && (mask & (mask - 1)) === 0
}

type Signals = NonNullable<ReturnType<typeof timiMomentum>>['context']

export async function generateTimiCheckIn(config: AiConfig, signals: Signals, style: SupportApproach | null) {
  const raw = await requestOnce({ ...config, timeoutMs: Math.min(config.timeoutMs, 15_000), reasoningEffort: 'none', thinking: false }, [
    { role: 'system', content: [
      'Ты Тими, личный помощник по целям. Напиши одно полезное напоминание на русском по фактам, а не случайный мотивационный совет.',
      'Сам реши, что полезнее сейчас: разобрать срок, уменьшить шаг, предложить один приоритет, отметить результат или задать вопрос. Можно выбрать другой подход.',
      'Если nextTaskType известен, привяжи подсказку к типу работы: предложи действие, уместное именно для этого типа. Не выдумывай название задачи, расписание, настроение, людей или выполненные действия.',
      'observedCompletionPeriod — наблюдение по реальным отметкам, не график и не вывод о причинах. Упоминай только если это поможет.',
      'Опирайся на факты, не ругай за просрочки. Один конкретный следующий ход. Не повторяй все цифры из входа. Приветствия и общие похвалы без полезного действия не отправляй.',
      'Только JSON {"message":"до 220 символов, без ссылок или разметки"} или {"message":null}, если новой полезной подсказки нет.',
      style ? 'Что помогает пользователю: ' + supportApproaches[style] : '',
    ].join('\n') },
    { role: 'user', content: JSON.stringify(signals) },
  ], 720)
  const payload = JSON.parse(raw) as { message?: unknown; actions?: unknown }
  if (!payload || Object.hasOwn(payload, 'actions') || typeof payload.message !== 'string') return null
  const message = payload.message.replace(/\s+/gu, ' ').trim()
  if (message.length < 12 || message.length > 220 || /https?:|www\.|[\w.%+-]+@[\w.-]+\.[a-z]{2,}|[<>]/iu.test(message) || looksLikeSecret(message)) return null
  if (/^(?:ты молодец|отличная работа|всё получится|продолжай в том же духе|хорошая идея|удачи)[.!\s]*$/iu.test(message)) return null
  return message
}
