export const TIMI_CONTEXT_WIDGETS = ['tasks', 'habits', 'calendar', 'stats', 'boards'] as const
export type TimiContextWidget = typeof TIMI_CONTEXT_WIDGETS[number]

export function parseContextWidget(value: unknown): TimiContextWidget | null {
  return typeof value === 'string' && (TIMI_CONTEXT_WIDGETS as readonly string[]).includes(value) ? value as TimiContextWidget : null
}

const noCard = /(?:без\s+(?:виджет[а-я]*|карточ[а-я]*|визуализации)|только\s+текст|(?:не|не\s+надо)\s+(?:показывай|открывай)\s+(?:виджет[а-я]*|карточ[а-я]*|календар[а-я]*|спис[а-я]*|доск[а-я]*|статистик[а-я]*|задач[а-я]*|привыч[а-я]*))/iu
const details: Record<TimiContextWidget, RegExp> = {
  tasks: /(?:задач|дела\s+на|что\s+(?:сделать|успеть|закрыть)\s+(?:сегодня|завтра)|дедлайн|просроч)/iu,
  habits: /(?:привыч|ритуал|серия\s+дней|серия\s+отметок)/iu,
  calendar: /(?:календар|в\s+какое\s+время|свободн[а-я]+\s+окн|можно\s+встретиться|мо[её]\s+расписание|что\s+у\s+меня\s+(?:на|сегодня|завтра))/iu,
  stats: /(?:статистик|аналитик|активност|динамик|сколько\s+(?:я\s+)?(?:выполнил|выполнила|сделал|закрыл))/iu,
  boards: /(?:доск|этап[а-я]*\s+цели|прогресс\s+(?:досок|по\s+целям))/iu,
}
const direct: Record<TimiContextWidget, RegExp> = {
  tasks: /^(?:(?:мои|открытые|просроченные)\s+)?(?:задач[иу]|список\s+задач)(?:\s+на\s+(?:сегодня|завтра))?$/iu,
  habits: /^(?:мои\s+)?(?:привычки|список\s+привычек)(?:\s+на\s+сегодня)?$/iu,
  calendar: /^(?:(?:мой\s+)?календарь|мо[её]\s+расписание)$/iu,
  stats: /^(?:мо[яю]\s+)?(?:статистик[ау]|аналитик[ау]|активност[ьи])$/iu,
  boards: /^(?:мои\s+)?(?:доски|прогресс\s+по\s+доскам)$/iu,
}

export function wantsNoTimiWidget(input: string) { return noCard.test(input) }

export function shouldRenderSummaryWidget(input: string) {
  return !wantsNoTimiWidget(input) && /(?:покаж|сравни|сводк|список|напоминани|статистик|календар|расписани|разложи|составь\s+план|итог|прогресс|по\s+дням|сроки)/iu.test(input)
}

export function selectContextWidget(input: string, proposal: unknown, precedingUserTurns: readonly string[], workspace: boolean) {
  if (!workspace || wantsNoTimiWidget(input)) return null
  const phrase = input.trim().replace(/^тими[,:\s-]+/iu, '').replace(/[.!?]+$/u, '').trim()
  const explicit = phrase.replace(/^(?:покажи(?:те)?|открой(?:те)?|посмотреть|показать|открыть)\s+/iu, '').trim()
  const requested = TIMI_CONTEXT_WIDGETS.find(kind => direct[kind].test(explicit))
  if (requested) return requested
  const candidate = parseContextWidget(proposal)
  if (!candidate) return null
  if (details[candidate].test(phrase)) return candidate
  const followup = /^(?:(?:да|давай|а)[,:]?\s+)?(?:покажи|открой|а\s+на\s+завтра|по\s+дням|можно\s+подробнее)(?:\s+(?:это|наглядно|оттуда))?$/iu
  return followup.test(phrase) && precedingUserTurns.slice(-2).some(turn => !wantsNoTimiWidget(turn) && details[candidate].test(turn)) ? candidate : null
}
