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


function mismatchedLiveScope(kind: TimiContextWidget, phrase: string): boolean {
  const otherDay = /(?:^|\s)(?:на\s+)?(?:завтра|послезавтра|вчера|позавчера)(?=$|[\s\p{P}])|(?:на|за)\s+(?:\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?|\d{4}-\d{2}-\d{2})/iu.test(phrase)
  const namedBoard = /(?:на|по)\s+доск\p{L}*\s+.+/iu.test(phrase)
  const allBoards = /(?:по|на)\s+(?:всем|всех)\s+доск\p{L}*/iu.test(phrase)
  if (kind === 'tasks') return otherDay || namedBoard || allBoards ||
    /(?:^|[\s\p{P}])(?:просроченн\p{L}*|открыт\p{L}*|выполненн\p{L}*|невыполненн\p{L}*|готов\p{L}*|незаверш[её]нн\p{L}*)\s+задач|задач\p{L}*\s+(?:без\s+срока|на\s+(?:недел|месяц)|за\s+(?:недел|месяц))/iu.test(phrase)
  if (kind === 'calendar') return otherDay
  const period = phrase.match(/(?:за|на)\s+(\d+)\s+дн/iu)
  if (kind === 'stats') return namedBoard || Boolean(period && Number(period[1]) !== 7) ||
    /(?:за|на)\s+(?:сегодня|вчера|месяц|год)/iu.test(phrase)
  return false
}

export function selectContextWidget(input: string, proposal: unknown, precedingUserTurns: readonly string[], workspace: boolean) {
  if (!workspace || wantsNoTimiWidget(input)) return null
  const phrase = input.trim().replace(/^тими[,:\s-]+/iu, '').replace(/[.!?]+$/u, '').trim()
  const explicit = phrase.replace(/^(?:покажи(?:те)?|открой(?:те)?|посмотреть|показать|открыть)\s+/iu, '').trim()
  const requested = TIMI_CONTEXT_WIDGETS.find(kind => direct[kind].test(explicit))
  if (requested) return mismatchedLiveScope(requested, phrase) ? null : requested
  const candidate = parseContextWidget(proposal)
  if (!candidate || mismatchedLiveScope(candidate, phrase)) return null
  if (details[candidate].test(phrase)) return candidate
  const followup = /^(?:(?:да|давай|а)[,:]?\s+)?(?:покажи|открой|а\s+на\s+завтра|по\s+дням|можно\s+подробнее)(?:\s+(?:это|наглядно|оттуда))?$/iu
  const previous = precedingUserTurns.slice(-2).reverse().find(turn => details[candidate].test(turn) || mismatchedLiveScope(candidate, turn))
  return followup.test(phrase) && previous && !wantsNoTimiWidget(previous) && !mismatchedLiveScope(candidate, previous) ? candidate : null
}
