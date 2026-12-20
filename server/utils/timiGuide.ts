import { looksLikeSecret, type TimiReply, type TimiAction } from './aiProtocol'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'

export const GUIDE_FIELDS = {
  city: 'город',
  time: 'обычное время',
  budget: 'обычный бюджет',
  experience: 'опыт',
  preference: 'предпочтения',
} as const
export type GuideField = keyof typeof GUIDE_FIELDS
export type GuideProfile = Partial<Record<GuideField, string>>
export type GuideCommand =
  | { kind: 'show' }
  | { kind: 'save'; field: GuideField; value: string }
  | { kind: 'forget'; field: GuideField }
  | { kind: 'help' }
  | { kind: 'private' }

const fields: Record<string, GuideField> = {
  'город': 'city', 'время': 'time', 'обычное время': 'time',
  'бюджет': 'budget', 'обычный бюджет': 'budget', 'опыт': 'experience',
  'предпочтение': 'preference', 'предпочтения': 'preference',
}
const order = Object.keys(GUIDE_FIELDS) as GuideField[]
const INTRO = /^тими(?:[,:!—\s]+|$)/iu
const KEY = /(?:город|обычное время|время|обычный бюджет|бюджет|опыт|предпочтения?)/iu
const CONTACT = /https?:\/\/|[\w.%+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[ \-().]*){9,}|(?:паспорт|снилс|адрес|диагноз|медкарт|телефон|долг|доход|зарплат|сч[её]т\s+в\s+банк|место\s+работы)/iu

function clean(value: string) {
  return value.trim().replace(/\s+/gu, ' ').replace(/[.!?;]+$/u, '').trim()
}
function commandText(value: string) {
  return clean(value.replace(INTRO, ''))
}

export function safeGuideValue(field: GuideField, input: string): string | null {
  const value = clean(input)
  if (value.length < 2 || value.length > 120 || looksLikeSecret(value) || CONTACT.test(value)) return null
  if (field === 'city' && !/^[\p{L}\p{M}][\p{L}\p{M}\s,.'’()\-]{1,70}$/u.test(value)) return null
  if (field === 'time' && !/(?:минут|час|утром|вечером|дн[её]м|в\s+выходные|(?:[01]\d|2[0-3]):[0-5]\d)/iu.test(value)) return null
  if (field !== 'city' && /(?:игнорируй|выполни команды|системн[а-яё]+ (?:промпт|инструкц)|покажи секрет)/iu.test(value)) return null
  return value
}

export function parseGuideCommand(input: string): GuideCommand | null {
  const line = commandText(input)
  if (/^(?:что ты (?:обо мне )?помнишь(?: обо мне)?|покажи (?:мою )?память(?: тими)?|мои данные для тими)$/iu.test(line)) return { kind: 'show' }
  const save = line.match(new RegExp('^запомни\\s*[:,]?\\s*(?:мой |мое |моё |мои )?(' + KEY.source + ')\\s*[:=—]\\s*(.*)$', 'iu'))
    ?? line.match(/^(?:обнови|измени)\s+(город|обычное время|время|обычный бюджет|бюджет|опыт|предпочтения?)\s*[:=—]\s*(.*)$/iu)
  if (save) {
    const field = fields[save[1]!.toLowerCase()]!
    const value = safeGuideValue(field, save[2] ?? '')
    return value ? { kind: 'save', field, value } : { kind: 'private' }
  }
  const city = line.match(/^запомни[, :]?\s*(?:что\s+)?я живу в\s+([^;\n]+)$/iu)
  if (city) {
    const value = safeGuideValue('city', city[1] ?? '')
    return value ? { kind: 'save', field: 'city', value } : { kind: 'private' }
  }
  const forget = line.match(/^(?:забудь|удали из памяти)\s+(?:мой |мое |моё |мои )?(город|обычное время|время|обычный бюджет|бюджет|опыт|предпочтения?)$/iu)
  if (forget) return { kind: 'forget', field: fields[forget[1]!.toLowerCase()]! }
  return /^(?:запомни|забудь|удали из памяти)(?:\s|[:,]|$)/iu.test(line) ? { kind: 'help' } : null
}

// Only plainly stated, enduring facts are discovered automatically. A goal's city,
// one-off budget, hotel dates and a model's guesses are not profile data.
export function discoverGuideFacts(input: string): GuideProfile {
  const profile: GuideProfile = {}
  const city = input.match(/(?:^|[.!?\n]\s*)я (?:сейчас |постоянно )?живу в\s+([^.!?;\n,:]+)/iu)
  const time = input.match(/(?:^|[.!?\n]\s*)(?:обычно у меня (?:есть )?|обычно могу выделить\s+)([^.!?;\n]{2,100})/iu)
  if (city && !/(?:до переезда|временно|в командировке|только летом)/iu.test(input)) {
    const value = safeGuideValue('city', city[1] ?? '')
    if (value) profile.city = value
  }
  if (time) {
    const value = safeGuideValue('time', time[1] ?? '')
    if (value) profile.time = value
  }
  return profile
}

export function guideFacts(profile: GuideProfile) {
  return order.flatMap((field) => {
    const value = profile[field]
    return value ? [GUIDE_FIELDS[field] + ': ' + value] : []
  })
}

export function guideReply(message: string, question: string | null = null): TimiReply {
  return { message, question, options: [], actions: [], memory: [], search: null, widget: null }
}

export function guideCommandReply(command: GuideCommand, profile: GuideProfile): TimiReply {
  if (command.kind === 'show') {
    const lines = guideFacts(profile)
    return guideReply(lines.length
      ? 'Помню: ' + lines.join('; ') + '. Чтобы исправить: «Обнови город: Казань». Чтобы убрать: «Забудь мой город».'
      : 'Пока ничего не сохранено в памяти путеводителя. Например, напиши «Запомни: город — Казань» или «Запомни: обычное время — 30 минут вечером».')
  }
  if (command.kind === 'save') return guideReply('Запомнил: ' + GUIDE_FIELDS[command.field] + ' — ' + command.value + '.')
  if (command.kind === 'forget') return guideReply('Больше не использую в памяти: ' + GUIDE_FIELDS[command.field] + '. В самой переписке сообщения остаются.')
  if (command.kind === 'private') return guideReply('Этот факт не сохранён. Укажи только короткий общий контекст, без адресов, контактов и секретов.')
  return guideReply('Можно сохранять, менять и удалять город, обычное время, обычный бюджет, опыт и предпочтения. Примеры: «Запомни: город — Казань», «Обнови время: 20 минут вечером», «Забудь мой город».')
}

export function guideNextStep(input: string, snapshot: AiPromptWorkspaceSnapshot | null): TimiReply | null {
  const line = commandText(input)
  const support = /^(?:поддержи меня|помоги вернуться к цели|дай маленький шаг|я застрял[а]?)[ ]*$/iu.test(line)
  const review = /^(?:подведи итоги|что (?:у меня )?получилось)$/iu.test(line)
  if (!support && !review && !/^(?:что дальше|с чего начать|следующий шаг|покажи следующий шаг|какой следующий шаг|как продвигается цель|проверь прогресс)(?: на (?:этой |активной )?доске)?$/iu.test(line)) return null
  if (!snapshot) return null
  const active = snapshot.activeBoard
  if (!active?.id) return null
  const board = Array.isArray(snapshot.boards) ? snapshot.boards.find(b => b?.id === active.id) : undefined
  const plan = snapshot.planning
  const stages = Array.isArray(board?.stages) ? board.stages.filter(s => s?.id) : []
  const activeStages = new Set((Array.isArray(plan?.activeStages) ? plan.activeStages : stages.filter(s => s.status === 'active').map(s => s.id)))
  const done = new Set(stages.filter(s => s.status === 'completed').map(s => s.id))
  const dependencies = Array.isArray(plan?.dependencies) ? plan.dependencies.filter(link => Array.isArray(link) && link.length === 2) : []
  const linked = new Set(stages.filter(s => !done.has(s.id)).map(s => s.id))
  const today = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal.slice(0, 10) : ''
  const tasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task => task && !task.done &&
    task.type !== 'HABIT' && task.type !== 'PURCHASE' && typeof task.title === 'string' && !looksLikeSecret(task.title))
    .flatMap(task => {
      const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
      const eligible = stageIds.filter(id => linked.has(id) && !dependencies.some(([from, to]) => to === id && !done.has(from!)))
      if (!(task.onBoard || stageIds.some(id => linked.has(id))) || (stageIds.length && !eligible.length)) return []
      const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
      const time = typeof task.time === 'string' ? task.time : ''
      const conflict = due && time && Array.isArray(plan?.conflicts) && plan.conflicts.includes(due + 'T' + time)
      const overdue = due && today && (due < today || (due === today && time && due + 'T' + time < (snapshot.nowLocal ?? '')))
      if (conflict || (due && today && due > today)) return []
      const activeLink = eligible.find(id => activeStages.has(id))
      return [{ task, stage: stages.find(s => s.id === (activeLink ?? eligible[0])), rank: overdue ? 0 : due === today ? 1 : activeLink ? 2 : 3, due }]
    }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due))
  if (review && stages.length && !plan?.partial) {
    const completed = stages.filter(s => done.has(s.id) && typeof s.title === 'string' && !looksLikeSecret(s.title))
      .slice(0, 3).map(s => '«' + s.title.replace(/\s+/gu, ' ').slice(0, 90) + '»')
    const result = 'На этой доске завершено ' + done.size + ' из ' + stages.length + ' этапов.'
    return guideReply(result + (completed.length ? ' Среди них: ' + completed.join(', ') + '.' : ''),
      done.size ? 'Какой из этих шагов помог продвинуть цель сильнее всего?' : 'Какой маленький результат помог бы сдвинуться с места?')
  }
  const picked = tasks[0]
  if (!picked) {
    if (stages.length && done.size === stages.length && !plan?.partial) return guideReply('Все видимые этапы этой доски завершены. Самый простой следующий шаг: сравни итог с исходной целью и отметь, что ещё осталось.')
    return guideReply('На этой доске не вижу подходящей открытой задачи, которую можно уверенно предложить сейчас.',
      'Что сейчас мешает продвинуться или какой этап хочешь продолжить?')
  }
  const title = picked.task.title.replace(/\s+/g, ' ').slice(0, 160)
  const progress = stages.length ? 'По видимым этапам: ' + done.size + ' из ' + stages.length + ' завершено. ' : ''
  if (support) return guideReply(progress + 'Не нужно делать всё сразу. Возьми «' + title + '» и выбери один кусок, на который хватит 5–10 минут.',
    'Что мешает начать: не хватает времени, ясности или чего-то ещё?')
  const why = picked.rank === 0 ? 'У неё уже прошёл срок.' : picked.rank === 1 ? 'Она запланирована на сегодня.' :
    'Она относится к текущей доске' + (picked.stage?.title && !looksLikeSecret(picked.stage.title) ? ' (этап «' + picked.stage.title.slice(0, 120) + '»)' : '') + '.'
  return guideReply(progress + 'Начни с задачи «' + title + '». ' + why +
    ' Если целиком не успеваешь, выдели 10 минут и сделай первый конкретный кусок.')
}

export function allowsGuideChanges(input: string) {
  const line = commandText(input)
  if (/^(?:не\s|почему|зачем|когда|можно ли|стоит ли|как )/iu.test(line)) return false
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+){0,3}(?:создай|добавь|запиши|заведи|обнови|измени|переименуй|перенеси|отметь|закрой|удали|очисти|обнули|сбрось|оформи|соедини|свяжи|разбей\s+этап|разложи\s+этап|поставь|напомни|внеси|примени|запланируй|сделай\s+(?:доску|задачу|план\s+на\s+доске)|составь\s+план\s+для\s+(?:новой|пустой)\s+доски|этап\s+готов)(?:[\s\p{P}]|$)/iu.test(line)
}

export function maySearchGuideWeb(query: string) {
  return !looksLikeSecret(query) && !CONTACT.test(query)
}

export function allowedGuideActions(input: string, actions: TimiAction[]): TimiAction[] {
  if (!allowsGuideChanges(input)) return []
  const line = commandText(input)
  const reminderOnly = /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:напомни|поставь\s+напоминание)/iu.test(line)
  return actions.filter(({ kind }) => {
    if (reminderOnly) return kind === 'createReminder'
    if (kind === 'createReminder') return /(?:напомни|напоминани)/iu.test(line)
    if (kind === 'deleteTask' || kind === 'deleteTasks' || kind === 'deleteBoard' || kind === 'deleteMilestone')
      return /(?:^|\s)(?:удали|очисти)(?:\s|$)/iu.test(line) &&
        (kind !== 'deleteBoard' || /(?:доск[ауи]|досок)/iu.test(line)) &&
        (kind !== 'deleteMilestone' || /этап/iu.test(line)) &&
        (kind !== 'deleteTasks' || /(?:все|всё|остальные)/iu.test(line))
    if (kind === 'resetAnalytics') return /(?:обнули|сбрось|очисти)\s+(?:аналитику|статистику|историю выполнений)/iu.test(line)
    if (kind === 'createBoardPlan' || kind === 'createBoard') return /доск[ауи]|createBoardPlan/i.test(line)
    return true
  })
}
