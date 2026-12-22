export const TIMI_OPTION_ICON_IDS = [
  'sparkles', 'target', 'flame', 'clock', 'check', 'chart', 'wallet',
  'heart', 'star', 'list', 'calendar', 'zap', 'trophy', 'rocket', 'leaf',
  'search', 'book', 'users', 'briefcase', 'map', 'settings', 'layers',
  'shield', 'arrow-right', 'pause', 'help', 'brain',
] as const

export type TimiOptionIconId = typeof TIMI_OPTION_ICON_IDS[number]
const allowed = new Set<string>(TIMI_OPTION_ICON_IDS)

export function normalizeTimiIconId(value: unknown): TimiOptionIconId | undefined {
  if (typeof value !== 'string') return undefined
  const key = value.trim().toLowerCase()
  return allowed.has(key) ? key as TimiOptionIconId : undefined
}

const meanings: Array<[RegExp, TimiOptionIconId]> = [
  [/бюджет|цен[аыу]|стоимост|деньг|финанс|доход|расход|эконом|budget|cost|money/iu, 'wallet'],
  [/сегодня|завтра|недел|месяц|срок|дат[ауые]|календар|расписани|deadline|schedule/iu, 'calendar'],
  [/час|минут|быстр|времен|сейчас|позже|таймер|time|quick/iu, 'clock'],
  [/отлож|пауза|перерыв|отдох|pause|later/iu, 'pause'],
  [/поиск|найт|искать|исслед|рынок|research|search/iu, 'search'],
  [/учеб|учиться|обуч|книг|читать|урок|курс|learn|study/iu, 'book'],
  [/команд|люд|друз|семь|аудитор|клиент|сотруд|team|people/iu, 'users'],
  [/работ[аыуе]|бизнес|проект|дело|карьер|business|job/iu, 'briefcase'],
  [/маршрут|город|поезд|путешеств|адрес|место|travel|map/iu, 'map'],
  [/настрой|параметр|исправ|settings/iu, 'settings'],
  [/этап|разби[ть]|шаг|список|действи|checklist|steps/iu, 'list'],
  [/сравн|статист|график|аналит|рост|результат|chart|compare/iu, 'chart'],
  [/рис[к]|безопас|защит|safety|risk/iu, 'shield'],
  [/здоров|забот|heart|health/iu, 'heart'],
  [/спорт|тренир|сил[ауые]|размин|fitness/iu, 'flame'],
  [/отдых|сон|природ|спокой|relax/iu, 'leaf'],
  [/достиг|побед|наград|успех|achievement/iu, 'trophy'],
  [/цель|главн|приоритет|план|target|goal|plan/iu, 'target'],
  [/решить|подум|анализ|иде[яи]|стратег|think|strategy/iu, 'brain'],
  [/запуст|нача[ть]|старт|launch|start/iu, 'rocket'],
  [/готов|сделан|заверш|соглас|да[, ]|yes|done/iu, 'check'],
  [/вопрос|уточн|не знаю|другое|help|other|why/iu, 'help'],
]

/** Only catalogue IDs can select artwork. Legacy, invalid and repeated IDs
 * get a distinct semantic fallback, without interpreting model markup. */
export function resolveTimiChoiceIcons(options: ReadonlyArray<{ label: string; icon?: unknown }>): TimiOptionIconId[] {
  const used = new Set<TimiOptionIconId>()
  return options.map(option => {
    const requested = normalizeTimiIconId(option.icon)
    const semantic = meanings.find(([pattern, id]) => pattern.test(option.label) && !used.has(id))?.[1]
    const fallback = TIMI_OPTION_ICON_IDS.find(id => id !== 'sparkles' && !used.has(id))
    const icon = requested && !used.has(requested) ? requested : semantic ?? fallback ?? 'arrow-right'
    used.add(icon)
    return icon
  })
}