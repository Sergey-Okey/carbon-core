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
  // Reconsidering a suggestion is conversational, not a request to edit a profile.
  if (/^забудь (?:об этом|это|предыдущий вариант|прошлый вариант|прошлый план|эту идею)(?:[\s\p{P}]|$)/iu.test(line)) return null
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

export function guideNextStep(input: string, snapshot: AiPromptWorkspaceSnapshot | null) {
  const line = commandText(input)
  const support = /^(?:поддержи меня|помоги вернуться к цели|дай маленький шаг|я застрял[а]?)[ ]*$/iu.test(line)
  const allBoardsRequest = /(?:по\s+всем\s+доск\p{L}*|на\s+всех\s+доск\p{L}*|по\s+всему\s+пространству|общ(?:ая|ую)\s+(?:статистик|аналитик|отч[её]т)|сводк[аеи]\s+по\s+доск)/iu.test(line)
  const review = /^(?:подведи итоги|что (?:у меня )?получилось)(?:\s+(?:по\s+всем\s+доск\p{L}*|на\s+всех\s+доск\p{L}*|по\s+всему\s+пространству|(?:по|на)\s+(?:этой|активной)\s+доск\p{L}*|на\s+доск\p{L}*\s+.+))?$/iu.test(line)
  const analyticsRequest = /^(?:(?:покажи|дай|сделай|проведи|подведи|проанализируй|оцени|проверь)\s+)?(?:(?:какая|какие|сколько)\s+)?(?:подробн\p{L}*\s+)?(?:статистик\p{L}*|аналитик\p{L}*|отч[её]т\p{L}*|продуктивност\p{L}*|нагрузк\p{L}*|просроченн\p{L}* задач\p{L}*|прогресс|задач\p{L}*\s+просрочен\p{L}*|что\s+просрочен\p{L}*)(?:\s+(?:по\s+всем\s+доск\p{L}*|на\s+всех\s+доск\p{L}*|по\s+всему\s+пространству|(?:по|на)\s+(?:этой|активной)\s+доск\p{L}*|на\s+доск\p{L}*\s+.+))?$/iu.test(line)
  const nextRequest = /^(?:что дальше|с чего начать|следующий шаг|покажи следующий шаг|какой следующий шаг|как продвигается цель|проверь прогресс)(?:\s+(?:по\s+всем\s+доск\p{L}*|на\s+всех\s+доск\p{L}*|по\s+всему\s+пространству|(?:по|на)\s+(?:этой|активной)\s+доск\p{L}*|на\s+доск\p{L}*\s+.+))?$/iu.test(line)
  if (!support && !review && !analyticsRequest && !nextRequest && !allBoardsRequest) return null
  if (!snapshot) return null
  const active = snapshot.activeBoard
  if (!active?.id) return null
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const mentioned = boards.filter(board => {
    if (!board || typeof board.name !== 'string') return false
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  if (explicitMatches.length > 1) return null
  if (allBoardsRequest && !explicitMatches.length) {
    const boardIds = new Set(boards.map(item => item.id))
    const allBoardTasks = [...new Map((Array.isArray(snapshot.tasks) ? snapshot.tasks : [])
      .filter(task => {
        if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' ||
            typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
        const ids = Array.isArray(task.boardIds) ? task.boardIds : []
        return ids.some(id => boardIds.has(id)) || Boolean(task.onBoard && boardIds.has(active.id))
      })
      .map(task => [task.id, task] as const)).values()]
    const allStages = [...new Map(boards.flatMap(item => item.stages || [])
      .filter(stage => stage?.id).map(stage => [stage.id, stage] as const)).values()]
    const today = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal.slice(0, 10) : ''
    const dueInfo = (task: (typeof allBoardTasks)[number]) => {
      const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
      const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
      return { due, time }
    }
    const activeTasks = allBoardTasks.filter(task => !task.archived)
    const completedTasks = activeTasks.filter(task => task.done).length
    const openTasks = activeTasks.filter(task => !task.done)
    const overdueItems = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const dueTodayItems = openTasks.filter(task => dueInfo(task).due === today)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const unscheduledItems = openTasks.filter(task => !dueInfo(task).due)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
    const overdueTasks = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).length
    const partial = Boolean(snapshot.tasksPartial || snapshot.planning?.partial ||
      boards.some(item => item.partial || item.branchesPartial || item.stagesPartial || item.dependenciesPartial))
    const completedStages = allStages.filter(stage => stage.status === 'completed').length
    const analytics = {
      boardName: 'Все доски',
      visibleTasks: activeTasks.length,
      completedTasks,
      openTasks: openTasks.length,
      overdueTasks,
      dueToday: openTasks.filter(task => dueInfo(task).due === today).length,
      unscheduledTasks: openTasks.filter(task => !dueInfo(task).due).length,
      overdueItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? overdueItems : [],
      dueTodayItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? dueTodayItems : [],
      unscheduledItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? unscheduledItems : [],
      completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
      completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
      streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
      focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
      focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
      totalStages: allStages.length,
      completedStages,
      activeStages: allStages.filter(stage => stage.status === 'active').length,
      completionRate: !partial && activeTasks.length
        ? Math.round(completedTasks / activeTasks.length * 100) : undefined,
      partial,
    }
    return {
      intent: review && !analyticsRequest ? 'review' : 'analytics',
      boardName: 'Все доски',
      analytics,
      visibleStages: allStages.length,
      completedStages,
      partial,
      completed: review ? allStages.filter(stage => stage.status === 'completed' && typeof stage.title === 'string' &&
        !looksLikeSecret(stage.title)).slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
      candidate: null,
    }
  }
  const board = explicitMatches[0] || boards.find(item => item.id === active.id)
  if (!board?.id) return null
  const activeBoardRequest = board.id === active.id
  const plan = activeBoardRequest ? snapshot.planning : undefined
  const stages = Array.isArray(board.stages) ? board.stages.filter(stage => stage?.id) : []
  const activeStages = new Set(stages.filter(stage => stage.status === 'active').map(stage => stage.id))
  const done = new Set(stages.filter(stage => stage.status === 'completed').map(stage => stage.id))
  const dependencies = Array.isArray(board.dependencies)
    ? board.dependencies.filter(link => Array.isArray(link) && link.length === 2)
    : Array.isArray(plan?.dependencies) ? plan.dependencies.filter(link => Array.isArray(link) && link.length === 2) : []
  const conflicts = Array.isArray(board.conflicts) ? board.conflicts : Array.isArray(plan?.conflicts) ? plan.conflicts : []
  const linked = new Set(stages.filter(stage => !done.has(stage.id)).map(stage => stage.id))
  const nowLocal = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal : ''
  const today = nowLocal.slice(0, 10)
  const boardTasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task => {
    if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' || typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const boardIds = Array.isArray(task.boardIds) ? task.boardIds : []
    return boardIds.length ? boardIds.includes(board.id) : Boolean(task.onBoard || stageIds.some(id => stages.some(stage => stage.id === id)))
  })
  const taskStats = boardTasks.reduce((acc, task) => {
    if (task.archived) return acc
    if (task.done) {
      acc.completed += 1
      return acc
    }
    acc.open += 1
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    if (due && today && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal))) acc.overdue += 1
    if (due && today && due === today) acc.dueToday += 1
    if (!due) acc.unscheduled += 1
    return acc
  }, { completed: 0, open: 0, overdue: 0, dueToday: 0, unscheduled: 0 })
  const openTasks = Number.isFinite(board.openTasks) ? board.openTasks! : taskStats.open
  const completedTasks = Number.isFinite(board.completedTasks) ? board.completedTasks! : taskStats.completed
  const overdueTasks = Number.isFinite(board.overdueTasks) ? board.overdueTasks! : taskStats.overdue
  const totalTasks = Number.isFinite(board.totalTasks) ? board.totalTasks! : openTasks + completedTasks
  const dueInfo = (task: (typeof boardTasks)[number]) => {
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    return { due, time }
  }
  const overdueItems = boardTasks.filter(task => {
    if (task.done || task.archived || !today) return false
    const { due, time } = dueInfo(task)
    return Boolean(due && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal)))
  }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const dueTodayItems = boardTasks.filter(task => !task.done && !task.archived && dueInfo(task).due === today)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const unscheduledItems = boardTasks.filter(task => !task.done && !task.archived && !dueInfo(task).due)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
  const partial = Boolean(snapshot.tasksPartial || board.partial || board.branchesPartial || board.stagesPartial || board.dependenciesPartial || plan?.partial)
  const analytics = {
    boardName: board.name,
    visibleTasks: totalTasks,
    completedTasks,
    openTasks,
    overdueTasks,
    dueToday: taskStats.dueToday,
    unscheduledTasks: taskStats.unscheduled,
    overdueItems: analyticsRequest && !nextRequest ? overdueItems : [],
    dueTodayItems: analyticsRequest && !nextRequest ? dueTodayItems : [],
    unscheduledItems: analyticsRequest && !nextRequest ? unscheduledItems : [],
    completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
    completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
    streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
    focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
    focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
    totalStages: stages.length,
    completedStages: done.size,
    activeStages: activeStages.size,
    completionRate: !partial && completedTasks + openTasks
      ? Math.round(completedTasks / (completedTasks + openTasks) * 100) : undefined,
    partial,
  }
  const eligibleTasks = boardTasks.filter(task => !task.done && !task.archived).flatMap(task => {
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const eligible = stageIds.filter(id => linked.has(id) && !dependencies.some(([from, to]) => to === id && !done.has(from!)))
    if (!(task.onBoard || stageIds.some(id => linked.has(id))) || (stageIds.length && !eligible.length)) return []
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' ? task.time : ''
    const conflict = due && time && conflicts.includes(due + 'T' + time)
    const overdue = due && today && (due < today || (due === today && time && due + 'T' + time < nowLocal))
    if (conflict || (due && today && due > today)) return []
    const activeLink = eligible.find(id => activeStages.has(id))
    return [{ task, stage: stages.find(stage => stage.id === (activeLink ?? eligible[0])), rank: overdue ? 0 : due === today ? 1 : activeLink ? 2 : 3, due }]
  }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due))
  const picked = eligibleTasks[0]
  return {
    intent: nextRequest ? 'next' : analyticsRequest ? 'analytics' : review ? 'review' : support ? 'support' : 'next',
    boardName: board.name,
    analytics,
    visibleStages: stages.length,
    completedStages: done.size,
    partial,
    completed: review ? stages.filter(stage => done.has(stage.id) && typeof stage.title === 'string' && !looksLikeSecret(stage.title))
      .slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
    candidate: picked && !review && (!analyticsRequest || nextRequest) ? {
      title: picked.task.title.slice(0, 160),
      stage: typeof picked.stage?.title === 'string' && !looksLikeSecret(picked.stage.title) ? picked.stage.title.slice(0, 120) : undefined,
      due: picked.due || undefined,
      overdue: picked.rank === 0,
    } : null,
  }
}
export function allowsGuideChanges(input: string) {
  const line = commandText(input)
  if (/^(?:не\s|почему|зачем|когда|можно ли|стоит ли|как )/iu.test(line)) return false
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+){0,3}(?:архивируй|заархивируй|отправь|убери|создай|добавь|запиши|заведи|обнови|измени|переименуй|перенеси|перемести|продвинь|отметь|закрой|удали|очисти|обнули|сбрось|оформи|соедини|свяжи|разбей\s+этап|разложи\s+этап|поставь|напомни|внеси|примени|запланируй|сделай\s+(?:доску|задачу|план\s+на\s+доске)|составь\s+план\s+для\s+(?:новой|пустой)\s+доски|этап\s+готов)(?:[\s\p{P}]|$)/iu.test(line)
}

export function maySearchGuideWeb(query: string) {
  return !looksLikeSecret(query) && !CONTACT.test(query)
}

export type PlanWriteMode = 'new' | 'refine' | null

/** Implicit writes are scoped to a user's concrete goal, never generic examples. */
export function isPlanRefinement(input: string) {
  const line = commandText(input)
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:переделай|переработай|перестрой|исправь|улучш\p{L}*|редактируй|отредактируй|переставь|скорректируй|дополни|пересмотри|сократи)(?:[\s\p{P}]|$)/iu.test(line) && /(?:план|этап|ветк|доск|задач|структур)/iu.test(line)
}

export function permitsImplicitPlan(input: string) {
  return !/(?:гипотетическ|условный пример|для примера|в качестве примера|просто пример|пример плана|как составить план|не (?:создавай|записывай|меняй|добавляй)|без записи|только (?:текст|в чате)|не на доске|для вымышленн)/iu.test(input)
}

export function scopedPlanActions(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null, mode: PlanWriteMode, input = ''): TimiAction[] {
  if (!mode) return actions
  if (!snapshot?.activeBoard?.id) return []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const line = input.toLocaleLowerCase()
  const mentioned = boards.filter(board => {
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  const explicitBoard = explicitMatches.length === 1 ? explicitMatches[0] : undefined
  return actions.flatMap(action => {
    const p = action.payload
    const id = typeof p.id === 'string' ? p.id : ''
    const boardId = typeof p.boardId === 'string' ? p.boardId : explicitBoard?.id || snapshot.activeBoard?.id
    const board = boards.find(item => item.id === boardId)
    if (!board || (board.id === snapshot.activeBoard?.id && snapshot.readOnly) ||
        board.role === 'viewer' || board.role === 'copy' ||
        (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return []
    const stageRows = Array.isArray(board.stages) ? board.stages.filter(stage => stage && typeof stage.id === 'string') : []
    const stageIds = new Set(stageRows.map(stage => stage.id))
    const branchRows = Array.isArray(board.branchNodes)
      ? board.branchNodes
      : board.id === snapshot.activeBoard?.id ? (snapshot.activeBoardBranches || []) : []
    const branchIds = new Set(branchRows.filter(branch => branch && typeof branch.id === 'string').map(branch => branch.id))
    const tasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task =>
      task && task.type?.startsWith('TASK_') &&
      (Array.isArray(task.boardIds) ? task.boardIds.includes(board.id) : board.id === snapshot.activeBoard?.id && (task.onBoard || (task.stageIds || []).some(stageId => stageIds.has(stageId)))),
    )
    const taskIds = new Set(tasks.map(task => task.id))
    const withBoard = (payload: Record<string, unknown>) => ({ ...payload, boardId: board.id })
    if (action.kind === 'createBoardPlan') {
      if (mode === 'refine') return []
      const { name: _name, ...payload } = p
      return [{ ...action, payload: withBoard(payload) }]
    }
    if (action.kind === 'createBranch' || action.kind === 'createTask') {
      return mode === 'new' ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'createMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return (branch || (!branchQuery && branchIds.size <= 1))
        ? [{ ...action, payload: withBoard(p) }]
        : []
    }
    if (mode !== 'refine') return []
    // Explicit deletion/archiving is separate from automatic refinement. Exact targets only.
    if (/удали|архивируй|заархивируй/iu.test(input)) {
      if (action.kind === 'archiveTask' && /архив/iu.test(input) && taskIds.has(id) && !tasks.find(task => task.id === id)?.done) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteTask' && /удали/iu.test(input) && taskIds.has(id)) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteMilestone' && /удали.{0,30}этап/iu.test(input) && stageIds.has(id)) return [{ ...action, payload: withBoard(p) }]
    }
    if (action.kind === 'updateTask') return taskIds.has(id)
      ? [{ ...action, payload: withBoard(p) }] : []
    if (action.kind === 'updateMilestone') {
      if (!stageIds.has(id)) return []
      // Do not replace/remove existing task links or mark work done on inference.
      const { taskIds: _links, status: _status, ...payload } = p
      return payload.name || payload.description ? [{ ...action, payload: withBoard(payload) }] : []
    }
    if (action.kind === 'moveMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return stageIds.has(id) && branch ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'addStageTasks') {
      const query = id || String(p.stage ?? '')
      if (board.stagesPartial && (!stageRows.some(row => row.id === query) || !input.includes(query))) return []
      const stageMatches = stageRows.filter(row => row.id === query || row.title.toLocaleLowerCase() === query.toLocaleLowerCase())
      const stage = stageMatches.length === 1 ? stageMatches[0] : undefined
      return stage ? [{ ...action, payload: withBoard({ ...p, id: stage.id }) }] : []
    }
    if (action.kind === 'linkStages') return stageIds.has(String(p.from)) && stageIds.has(String(p.to)) && p.from !== p.to
      ? [{ ...action, payload: withBoard(p) }] : []
    return []
  })
}

export function allowedGuideActions(input: string, actions: TimiAction[], mode: PlanWriteMode = null): TimiAction[] {
  if (mode) return actions
  if (!allowsGuideChanges(input)) return []
  const line = commandText(input)
  const reminderOnly = /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:напомни|поставь\s+напоминание)/iu.test(line)
  return actions.filter(({ kind }) => {
    if (reminderOnly) return kind === 'createReminder'
    const archive = /(?:архивируй|заархивируй|(?:перенеси|отправь|убери)\s+.+\s+в архив)/iu.test(line)
    if (archive) return kind === 'archiveTask'
    if (kind === 'archiveTask') return false
    if (kind === 'createReminder') return /(?:напомни|напоминани)/iu.test(line)
    if (kind === 'deleteTask' || kind === 'deleteTasks' || kind === 'deleteBoard' || kind === 'deleteMilestone')
      return /(?:^|\s)(?:удали|очисти)(?:\s|$)/iu.test(line) &&
        (kind !== 'deleteBoard' || /(?:доск[ауи]|досок)/iu.test(line)) &&
        (kind !== 'deleteMilestone' || /этап/iu.test(line)) &&
        (kind !== 'deleteTasks' || /(?:все|всё|остальные)/iu.test(line))
    if (kind === 'resetAnalytics') return /(?:обнули|сбрось|очисти)\s+(?:аналитику|статистику|историю выполнений)/iu.test(line)
    if (kind === 'createBoardPlan' || kind === 'createBoard') return /доск[ауи]|createBoardPlan/i.test(line)
    return true
  }).map(action => {
    if (action.kind !== 'createBoard') return action
    const name = action.payload.name
    const explicitShare = /(?:совместн|общую|общий доступ|пригласи|поделись)/iu.test(line)
    const collaborators = explicitShare && Array.isArray(action.payload.collaborators)
      ? action.payload.collaborators.filter((item): item is string => typeof item === 'string' && item.length > 1 && line.toLowerCase().includes(item.toLowerCase())) : []
    return { kind: 'createBoard', payload: { name, ...(explicitShare && action.payload.shared === true ? { shared: true } : {}), ...(collaborators.length ? { collaborators } : {}) } }
  })
}
, 'iu').test(line)
  const analyticsRequest = new RegExp(
    /^(?:(?:покажи|дай|сделай|проведи|подведи|проанализируй|оцени|проверь)\s+)?(?:(?:какая|какие|сколько)\s+)?(?:подробн\p{L}*\s+)?(?:статистик\p{L}*|аналитик\p{L}*|отч[её]т\p{L}*|продуктивност\p{L}*|нагрузк\p{L}*|просроченн\p{L}* задач\p{L}*|прогресс|задач\p{L}*\s+просрочен\p{L}*|что\s+просрочен\p{L}*)/iu.source + boardSuffix + '
  if (!support && !review && !analyticsRequest && !nextRequest && !allBoardsRequest) return null
  if (!snapshot) return null
  const active = snapshot.activeBoard
  if (!active?.id) return null
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const mentioned = boards.filter(board => {
    if (!board || typeof board.name !== 'string') return false
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  if (explicitMatches.length > 1) return null
  if (allBoardsRequest && !explicitMatches.length) {
    const boardIds = new Set(boards.map(item => item.id))
    const allBoardTasks = [...new Map((Array.isArray(snapshot.tasks) ? snapshot.tasks : [])
      .filter(task => {
        if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' ||
            typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
        const ids = Array.isArray(task.boardIds) ? task.boardIds : []
        return ids.some(id => boardIds.has(id)) || Boolean(task.onBoard && boardIds.has(active.id))
      })
      .map(task => [task.id, task] as const)).values()]
    const allStages = [...new Map(boards.flatMap(item => item.stages || [])
      .filter(stage => stage?.id).map(stage => [stage.id, stage] as const)).values()]
    const today = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal.slice(0, 10) : ''
    const dueInfo = (task: (typeof allBoardTasks)[number]) => {
      const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
      const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
      return { due, time }
    }
    const activeTasks = allBoardTasks.filter(task => !task.archived)
    const completedTasks = activeTasks.filter(task => task.done).length
    const openTasks = activeTasks.filter(task => !task.done)
    const overdueItems = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const dueTodayItems = openTasks.filter(task => dueInfo(task).due === today)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const unscheduledItems = openTasks.filter(task => !dueInfo(task).due)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
    const overdueTasks = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).length
    const partial = Boolean(snapshot.tasksPartial || snapshot.planning?.partial ||
      boards.some(item => item.partial || item.branchesPartial || item.stagesPartial || item.dependenciesPartial))
    const completedStages = allStages.filter(stage => stage.status === 'completed').length
    const analytics = {
      boardName: 'Все доски',
      visibleTasks: activeTasks.length,
      completedTasks,
      openTasks: openTasks.length,
      overdueTasks,
      dueToday: openTasks.filter(task => dueInfo(task).due === today).length,
      unscheduledTasks: openTasks.filter(task => !dueInfo(task).due).length,
      overdueItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? overdueItems : [],
      dueTodayItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? dueTodayItems : [],
      unscheduledItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? unscheduledItems : [],
      completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
      completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
      streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
      focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
      focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
      totalStages: allStages.length,
      completedStages,
      activeStages: allStages.filter(stage => stage.status === 'active').length,
      completionRate: !partial && activeTasks.length
        ? Math.round(completedTasks / activeTasks.length * 100) : undefined,
      partial,
    }
    return {
      intent: review && !analyticsRequest ? 'review' : 'analytics',
      boardName: 'Все доски',
      analytics,
      visibleStages: allStages.length,
      completedStages,
      partial,
      completed: review ? allStages.filter(stage => stage.status === 'completed' && typeof stage.title === 'string' &&
        !looksLikeSecret(stage.title)).slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
      candidate: null,
    }
  }
  const board = explicitMatches[0] || boards.find(item => item.id === active.id)
  if (!board?.id) return null
  const activeBoardRequest = board.id === active.id
  const plan = activeBoardRequest ? snapshot.planning : undefined
  const stages = Array.isArray(board.stages) ? board.stages.filter(stage => stage?.id) : []
  const activeStages = new Set(stages.filter(stage => stage.status === 'active').map(stage => stage.id))
  const done = new Set(stages.filter(stage => stage.status === 'completed').map(stage => stage.id))
  const dependencies = Array.isArray(board.dependencies)
    ? board.dependencies.filter(link => Array.isArray(link) && link.length === 2)
    : Array.isArray(plan?.dependencies) ? plan.dependencies.filter(link => Array.isArray(link) && link.length === 2) : []
  const conflicts = Array.isArray(board.conflicts) ? board.conflicts : Array.isArray(plan?.conflicts) ? plan.conflicts : []
  const linked = new Set(stages.filter(stage => !done.has(stage.id)).map(stage => stage.id))
  const nowLocal = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal : ''
  const today = nowLocal.slice(0, 10)
  const boardTasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task => {
    if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' || typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const boardIds = Array.isArray(task.boardIds) ? task.boardIds : []
    return boardIds.length ? boardIds.includes(board.id) : Boolean(task.onBoard || stageIds.some(id => stages.some(stage => stage.id === id)))
  })
  const taskStats = boardTasks.reduce((acc, task) => {
    if (task.archived) return acc
    if (task.done) {
      acc.completed += 1
      return acc
    }
    acc.open += 1
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    if (due && today && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal))) acc.overdue += 1
    if (due && today && due === today) acc.dueToday += 1
    if (!due) acc.unscheduled += 1
    return acc
  }, { completed: 0, open: 0, overdue: 0, dueToday: 0, unscheduled: 0 })
  const openTasks = Number.isFinite(board.openTasks) ? board.openTasks! : taskStats.open
  const completedTasks = Number.isFinite(board.completedTasks) ? board.completedTasks! : taskStats.completed
  const overdueTasks = Number.isFinite(board.overdueTasks) ? board.overdueTasks! : taskStats.overdue
  const totalTasks = Number.isFinite(board.totalTasks) ? board.totalTasks! : openTasks + completedTasks
  const dueInfo = (task: (typeof boardTasks)[number]) => {
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    return { due, time }
  }
  const overdueItems = boardTasks.filter(task => {
    if (task.done || task.archived || !today) return false
    const { due, time } = dueInfo(task)
    return Boolean(due && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal)))
  }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const dueTodayItems = boardTasks.filter(task => !task.done && !task.archived && dueInfo(task).due === today)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const unscheduledItems = boardTasks.filter(task => !task.done && !task.archived && !dueInfo(task).due)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
  const partial = Boolean(snapshot.tasksPartial || board.partial || board.branchesPartial || board.stagesPartial || board.dependenciesPartial || plan?.partial)
  const analytics = {
    boardName: board.name,
    visibleTasks: totalTasks,
    completedTasks,
    openTasks,
    overdueTasks,
    dueToday: taskStats.dueToday,
    unscheduledTasks: taskStats.unscheduled,
    overdueItems: analyticsRequest && !nextRequest ? overdueItems : [],
    dueTodayItems: analyticsRequest && !nextRequest ? dueTodayItems : [],
    unscheduledItems: analyticsRequest && !nextRequest ? unscheduledItems : [],
    completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
    completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
    streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
    focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
    focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
    totalStages: stages.length,
    completedStages: done.size,
    activeStages: activeStages.size,
    completionRate: !partial && completedTasks + openTasks
      ? Math.round(completedTasks / (completedTasks + openTasks) * 100) : undefined,
    partial,
  }
  const eligibleTasks = boardTasks.filter(task => !task.done && !task.archived).flatMap(task => {
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const eligible = stageIds.filter(id => linked.has(id) && !dependencies.some(([from, to]) => to === id && !done.has(from!)))
    if (!(task.onBoard || stageIds.some(id => linked.has(id))) || (stageIds.length && !eligible.length)) return []
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' ? task.time : ''
    const conflict = due && time && conflicts.includes(due + 'T' + time)
    const overdue = due && today && (due < today || (due === today && time && due + 'T' + time < nowLocal))
    if (conflict || (due && today && due > today)) return []
    const activeLink = eligible.find(id => activeStages.has(id))
    return [{ task, stage: stages.find(stage => stage.id === (activeLink ?? eligible[0])), rank: overdue ? 0 : due === today ? 1 : activeLink ? 2 : 3, due }]
  }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due))
  const picked = eligibleTasks[0]
  return {
    intent: nextRequest ? 'next' : analyticsRequest ? 'analytics' : review ? 'review' : support ? 'support' : 'next',
    boardName: board.name,
    analytics,
    visibleStages: stages.length,
    completedStages: done.size,
    partial,
    completed: review ? stages.filter(stage => done.has(stage.id) && typeof stage.title === 'string' && !looksLikeSecret(stage.title))
      .slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
    candidate: picked && !review && (!analyticsRequest || nextRequest) ? {
      title: picked.task.title.slice(0, 160),
      stage: typeof picked.stage?.title === 'string' && !looksLikeSecret(picked.stage.title) ? picked.stage.title.slice(0, 120) : undefined,
      due: picked.due || undefined,
      overdue: picked.rank === 0,
    } : null,
  }
}
export function allowsGuideChanges(input: string) {
  const line = commandText(input)
  if (/^(?:не\s|почему|зачем|когда|можно ли|стоит ли|как )/iu.test(line)) return false
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+){0,3}(?:архивируй|заархивируй|отправь|убери|создай|добавь|запиши|заведи|обнови|измени|переименуй|перенеси|перемести|продвинь|отметь|закрой|удали|очисти|обнули|сбрось|оформи|соедини|свяжи|разбей\s+этап|разложи\s+этап|поставь|напомни|внеси|примени|запланируй|сделай\s+(?:доску|задачу|план\s+на\s+доске)|составь\s+план\s+для\s+(?:новой|пустой)\s+доски|этап\s+готов)(?:[\s\p{P}]|$)/iu.test(line)
}

export function maySearchGuideWeb(query: string) {
  return !looksLikeSecret(query) && !CONTACT.test(query)
}

export type PlanWriteMode = 'new' | 'refine' | null

/** Implicit writes are scoped to a user's concrete goal, never generic examples. */
export function isPlanRefinement(input: string) {
  const line = commandText(input)
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:переделай|переработай|перестрой|исправь|улучш\p{L}*|редактируй|отредактируй|переставь|скорректируй|дополни|пересмотри|сократи)(?:[\s\p{P}]|$)/iu.test(line) && /(?:план|этап|ветк|доск|задач|структур)/iu.test(line)
}

export function permitsImplicitPlan(input: string) {
  return !/(?:гипотетическ|условный пример|для примера|в качестве примера|просто пример|пример плана|как составить план|не (?:создавай|записывай|меняй|добавляй)|без записи|только (?:текст|в чате)|не на доске|для вымышленн)/iu.test(input)
}

export function scopedPlanActions(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null, mode: PlanWriteMode, input = ''): TimiAction[] {
  if (!mode) return actions
  if (!snapshot?.activeBoard?.id) return []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const line = input.toLocaleLowerCase()
  const mentioned = boards.filter(board => {
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  const explicitBoard = explicitMatches.length === 1 ? explicitMatches[0] : undefined
  return actions.flatMap(action => {
    const p = action.payload
    const id = typeof p.id === 'string' ? p.id : ''
    const boardId = typeof p.boardId === 'string' ? p.boardId : explicitBoard?.id || snapshot.activeBoard?.id
    const board = boards.find(item => item.id === boardId)
    if (!board || (board.id === snapshot.activeBoard?.id && snapshot.readOnly) ||
        board.role === 'viewer' || board.role === 'copy' ||
        (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return []
    const stageRows = Array.isArray(board.stages) ? board.stages.filter(stage => stage && typeof stage.id === 'string') : []
    const stageIds = new Set(stageRows.map(stage => stage.id))
    const branchRows = Array.isArray(board.branchNodes)
      ? board.branchNodes
      : board.id === snapshot.activeBoard?.id ? (snapshot.activeBoardBranches || []) : []
    const branchIds = new Set(branchRows.filter(branch => branch && typeof branch.id === 'string').map(branch => branch.id))
    const tasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task =>
      task && task.type?.startsWith('TASK_') &&
      (Array.isArray(task.boardIds) ? task.boardIds.includes(board.id) : board.id === snapshot.activeBoard?.id && (task.onBoard || (task.stageIds || []).some(stageId => stageIds.has(stageId)))),
    )
    const taskIds = new Set(tasks.map(task => task.id))
    const withBoard = (payload: Record<string, unknown>) => ({ ...payload, boardId: board.id })
    if (action.kind === 'createBoardPlan') {
      if (mode === 'refine') return []
      const { name: _name, ...payload } = p
      return [{ ...action, payload: withBoard(payload) }]
    }
    if (action.kind === 'createBranch' || action.kind === 'createTask') {
      return mode === 'new' ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'createMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return (branch || (!branchQuery && branchIds.size <= 1))
        ? [{ ...action, payload: withBoard(p) }]
        : []
    }
    if (mode !== 'refine') return []
    // Explicit deletion/archiving is separate from automatic refinement. Exact targets only.
    if (/удали|архивируй|заархивируй/iu.test(input)) {
      if (action.kind === 'archiveTask' && /архив/iu.test(input) && taskIds.has(id) && !tasks.find(task => task.id === id)?.done) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteTask' && /удали/iu.test(input) && taskIds.has(id)) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteMilestone' && /удали.{0,30}этап/iu.test(input) && stageIds.has(id)) return [{ ...action, payload: withBoard(p) }]
    }
    if (action.kind === 'updateTask') return taskIds.has(id)
      ? [{ ...action, payload: withBoard(p) }] : []
    if (action.kind === 'updateMilestone') {
      if (!stageIds.has(id)) return []
      // Do not replace/remove existing task links or mark work done on inference.
      const { taskIds: _links, status: _status, ...payload } = p
      return payload.name || payload.description ? [{ ...action, payload: withBoard(payload) }] : []
    }
    if (action.kind === 'moveMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return stageIds.has(id) && branch ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'addStageTasks') {
      const query = id || String(p.stage ?? '')
      if (board.stagesPartial && (!stageRows.some(row => row.id === query) || !input.includes(query))) return []
      const stageMatches = stageRows.filter(row => row.id === query || row.title.toLocaleLowerCase() === query.toLocaleLowerCase())
      const stage = stageMatches.length === 1 ? stageMatches[0] : undefined
      return stage ? [{ ...action, payload: withBoard({ ...p, id: stage.id }) }] : []
    }
    if (action.kind === 'linkStages') return stageIds.has(String(p.from)) && stageIds.has(String(p.to)) && p.from !== p.to
      ? [{ ...action, payload: withBoard(p) }] : []
    return []
  })
}

export function allowedGuideActions(input: string, actions: TimiAction[], mode: PlanWriteMode = null): TimiAction[] {
  if (mode) return actions
  if (!allowsGuideChanges(input)) return []
  const line = commandText(input)
  const reminderOnly = /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:напомни|поставь\s+напоминание)/iu.test(line)
  return actions.filter(({ kind }) => {
    if (reminderOnly) return kind === 'createReminder'
    const archive = /(?:архивируй|заархивируй|(?:перенеси|отправь|убери)\s+.+\s+в архив)/iu.test(line)
    if (archive) return kind === 'archiveTask'
    if (kind === 'archiveTask') return false
    if (kind === 'createReminder') return /(?:напомни|напоминани)/iu.test(line)
    if (kind === 'deleteTask' || kind === 'deleteTasks' || kind === 'deleteBoard' || kind === 'deleteMilestone')
      return /(?:^|\s)(?:удали|очисти)(?:\s|$)/iu.test(line) &&
        (kind !== 'deleteBoard' || /(?:доск[ауи]|досок)/iu.test(line)) &&
        (kind !== 'deleteMilestone' || /этап/iu.test(line)) &&
        (kind !== 'deleteTasks' || /(?:все|всё|остальные)/iu.test(line))
    if (kind === 'resetAnalytics') return /(?:обнули|сбрось|очисти)\s+(?:аналитику|статистику|историю выполнений)/iu.test(line)
    if (kind === 'createBoardPlan' || kind === 'createBoard') return /доск[ауи]|createBoardPlan/i.test(line)
    return true
  }).map(action => {
    if (action.kind !== 'createBoard') return action
    const name = action.payload.name
    const explicitShare = /(?:совместн|общую|общий доступ|пригласи|поделись)/iu.test(line)
    const collaborators = explicitShare && Array.isArray(action.payload.collaborators)
      ? action.payload.collaborators.filter((item): item is string => typeof item === 'string' && item.length > 1 && line.toLowerCase().includes(item.toLowerCase())) : []
    return { kind: 'createBoard', payload: { name, ...(explicitShare && action.payload.shared === true ? { shared: true } : {}), ...(collaborators.length ? { collaborators } : {}) } }
  })
}
,
    'iu',
  ).test(line)
  const nextRequest = new RegExp(/^(?:что дальше|с чего начать|следующий шаг|покажи следующий шаг|какой следующий шаг|как продвигается цель|проверь прогресс)/.source + boardSuffix + '
  if (!support && !review && !analyticsRequest && !nextRequest && !allBoardsRequest) return null
  if (!snapshot) return null
  const active = snapshot.activeBoard
  if (!active?.id) return null
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const mentioned = boards.filter(board => {
    if (!board || typeof board.name !== 'string') return false
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  if (explicitMatches.length > 1) return null
  if (allBoardsRequest && !explicitMatches.length) {
    const boardIds = new Set(boards.map(item => item.id))
    const allBoardTasks = [...new Map((Array.isArray(snapshot.tasks) ? snapshot.tasks : [])
      .filter(task => {
        if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' ||
            typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
        const ids = Array.isArray(task.boardIds) ? task.boardIds : []
        return ids.some(id => boardIds.has(id)) || Boolean(task.onBoard && boardIds.has(active.id))
      })
      .map(task => [task.id, task] as const)).values()]
    const allStages = [...new Map(boards.flatMap(item => item.stages || [])
      .filter(stage => stage?.id).map(stage => [stage.id, stage] as const)).values()]
    const today = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal.slice(0, 10) : ''
    const dueInfo = (task: (typeof allBoardTasks)[number]) => {
      const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
      const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
      return { due, time }
    }
    const activeTasks = allBoardTasks.filter(task => !task.archived)
    const completedTasks = activeTasks.filter(task => task.done).length
    const openTasks = activeTasks.filter(task => !task.done)
    const overdueItems = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const dueTodayItems = openTasks.filter(task => dueInfo(task).due === today)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const unscheduledItems = openTasks.filter(task => !dueInfo(task).due)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
    const overdueTasks = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).length
    const partial = Boolean(snapshot.tasksPartial || snapshot.planning?.partial ||
      boards.some(item => item.partial || item.branchesPartial || item.stagesPartial || item.dependenciesPartial))
    const completedStages = allStages.filter(stage => stage.status === 'completed').length
    const analytics = {
      boardName: 'Все доски',
      visibleTasks: activeTasks.length,
      completedTasks,
      openTasks: openTasks.length,
      overdueTasks,
      dueToday: openTasks.filter(task => dueInfo(task).due === today).length,
      unscheduledTasks: openTasks.filter(task => !dueInfo(task).due).length,
      overdueItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? overdueItems : [],
      dueTodayItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? dueTodayItems : [],
      unscheduledItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? unscheduledItems : [],
      completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
      completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
      streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
      focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
      focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
      totalStages: allStages.length,
      completedStages,
      activeStages: allStages.filter(stage => stage.status === 'active').length,
      completionRate: !partial && activeTasks.length
        ? Math.round(completedTasks / activeTasks.length * 100) : undefined,
      partial,
    }
    return {
      intent: review && !analyticsRequest ? 'review' : 'analytics',
      boardName: 'Все доски',
      analytics,
      visibleStages: allStages.length,
      completedStages,
      partial,
      completed: review ? allStages.filter(stage => stage.status === 'completed' && typeof stage.title === 'string' &&
        !looksLikeSecret(stage.title)).slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
      candidate: null,
    }
  }
  const board = explicitMatches[0] || boards.find(item => item.id === active.id)
  if (!board?.id) return null
  const activeBoardRequest = board.id === active.id
  const plan = activeBoardRequest ? snapshot.planning : undefined
  const stages = Array.isArray(board.stages) ? board.stages.filter(stage => stage?.id) : []
  const activeStages = new Set(stages.filter(stage => stage.status === 'active').map(stage => stage.id))
  const done = new Set(stages.filter(stage => stage.status === 'completed').map(stage => stage.id))
  const dependencies = Array.isArray(board.dependencies)
    ? board.dependencies.filter(link => Array.isArray(link) && link.length === 2)
    : Array.isArray(plan?.dependencies) ? plan.dependencies.filter(link => Array.isArray(link) && link.length === 2) : []
  const conflicts = Array.isArray(board.conflicts) ? board.conflicts : Array.isArray(plan?.conflicts) ? plan.conflicts : []
  const linked = new Set(stages.filter(stage => !done.has(stage.id)).map(stage => stage.id))
  const nowLocal = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal : ''
  const today = nowLocal.slice(0, 10)
  const boardTasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task => {
    if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' || typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const boardIds = Array.isArray(task.boardIds) ? task.boardIds : []
    return boardIds.length ? boardIds.includes(board.id) : Boolean(task.onBoard || stageIds.some(id => stages.some(stage => stage.id === id)))
  })
  const taskStats = boardTasks.reduce((acc, task) => {
    if (task.archived) return acc
    if (task.done) {
      acc.completed += 1
      return acc
    }
    acc.open += 1
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    if (due && today && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal))) acc.overdue += 1
    if (due && today && due === today) acc.dueToday += 1
    if (!due) acc.unscheduled += 1
    return acc
  }, { completed: 0, open: 0, overdue: 0, dueToday: 0, unscheduled: 0 })
  const openTasks = Number.isFinite(board.openTasks) ? board.openTasks! : taskStats.open
  const completedTasks = Number.isFinite(board.completedTasks) ? board.completedTasks! : taskStats.completed
  const overdueTasks = Number.isFinite(board.overdueTasks) ? board.overdueTasks! : taskStats.overdue
  const totalTasks = Number.isFinite(board.totalTasks) ? board.totalTasks! : openTasks + completedTasks
  const dueInfo = (task: (typeof boardTasks)[number]) => {
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    return { due, time }
  }
  const overdueItems = boardTasks.filter(task => {
    if (task.done || task.archived || !today) return false
    const { due, time } = dueInfo(task)
    return Boolean(due && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal)))
  }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const dueTodayItems = boardTasks.filter(task => !task.done && !task.archived && dueInfo(task).due === today)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const unscheduledItems = boardTasks.filter(task => !task.done && !task.archived && !dueInfo(task).due)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
  const partial = Boolean(snapshot.tasksPartial || board.partial || board.branchesPartial || board.stagesPartial || board.dependenciesPartial || plan?.partial)
  const analytics = {
    boardName: board.name,
    visibleTasks: totalTasks,
    completedTasks,
    openTasks,
    overdueTasks,
    dueToday: taskStats.dueToday,
    unscheduledTasks: taskStats.unscheduled,
    overdueItems: analyticsRequest && !nextRequest ? overdueItems : [],
    dueTodayItems: analyticsRequest && !nextRequest ? dueTodayItems : [],
    unscheduledItems: analyticsRequest && !nextRequest ? unscheduledItems : [],
    completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
    completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
    streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
    focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
    focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
    totalStages: stages.length,
    completedStages: done.size,
    activeStages: activeStages.size,
    completionRate: !partial && completedTasks + openTasks
      ? Math.round(completedTasks / (completedTasks + openTasks) * 100) : undefined,
    partial,
  }
  const eligibleTasks = boardTasks.filter(task => !task.done && !task.archived).flatMap(task => {
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const eligible = stageIds.filter(id => linked.has(id) && !dependencies.some(([from, to]) => to === id && !done.has(from!)))
    if (!(task.onBoard || stageIds.some(id => linked.has(id))) || (stageIds.length && !eligible.length)) return []
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' ? task.time : ''
    const conflict = due && time && conflicts.includes(due + 'T' + time)
    const overdue = due && today && (due < today || (due === today && time && due + 'T' + time < nowLocal))
    if (conflict || (due && today && due > today)) return []
    const activeLink = eligible.find(id => activeStages.has(id))
    return [{ task, stage: stages.find(stage => stage.id === (activeLink ?? eligible[0])), rank: overdue ? 0 : due === today ? 1 : activeLink ? 2 : 3, due }]
  }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due))
  const picked = eligibleTasks[0]
  return {
    intent: nextRequest ? 'next' : analyticsRequest ? 'analytics' : review ? 'review' : support ? 'support' : 'next',
    boardName: board.name,
    analytics,
    visibleStages: stages.length,
    completedStages: done.size,
    partial,
    completed: review ? stages.filter(stage => done.has(stage.id) && typeof stage.title === 'string' && !looksLikeSecret(stage.title))
      .slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
    candidate: picked && !review && (!analyticsRequest || nextRequest) ? {
      title: picked.task.title.slice(0, 160),
      stage: typeof picked.stage?.title === 'string' && !looksLikeSecret(picked.stage.title) ? picked.stage.title.slice(0, 120) : undefined,
      due: picked.due || undefined,
      overdue: picked.rank === 0,
    } : null,
  }
}
export function allowsGuideChanges(input: string) {
  const line = commandText(input)
  if (/^(?:не\s|почему|зачем|когда|можно ли|стоит ли|как )/iu.test(line)) return false
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+){0,3}(?:архивируй|заархивируй|отправь|убери|создай|добавь|запиши|заведи|обнови|измени|переименуй|перенеси|перемести|продвинь|отметь|закрой|удали|очисти|обнули|сбрось|оформи|соедини|свяжи|разбей\s+этап|разложи\s+этап|поставь|напомни|внеси|примени|запланируй|сделай\s+(?:доску|задачу|план\s+на\s+доске)|составь\s+план\s+для\s+(?:новой|пустой)\s+доски|этап\s+готов)(?:[\s\p{P}]|$)/iu.test(line)
}

export function maySearchGuideWeb(query: string) {
  return !looksLikeSecret(query) && !CONTACT.test(query)
}

export type PlanWriteMode = 'new' | 'refine' | null

/** Implicit writes are scoped to a user's concrete goal, never generic examples. */
export function isPlanRefinement(input: string) {
  const line = commandText(input)
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:переделай|переработай|перестрой|исправь|улучш\p{L}*|редактируй|отредактируй|переставь|скорректируй|дополни|пересмотри|сократи)(?:[\s\p{P}]|$)/iu.test(line) && /(?:план|этап|ветк|доск|задач|структур)/iu.test(line)
}

export function permitsImplicitPlan(input: string) {
  return !/(?:гипотетическ|условный пример|для примера|в качестве примера|просто пример|пример плана|как составить план|не (?:создавай|записывай|меняй|добавляй)|без записи|только (?:текст|в чате)|не на доске|для вымышленн)/iu.test(input)
}

export function scopedPlanActions(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null, mode: PlanWriteMode, input = ''): TimiAction[] {
  if (!mode) return actions
  if (!snapshot?.activeBoard?.id) return []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const line = input.toLocaleLowerCase()
  const mentioned = boards.filter(board => {
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  const explicitBoard = explicitMatches.length === 1 ? explicitMatches[0] : undefined
  return actions.flatMap(action => {
    const p = action.payload
    const id = typeof p.id === 'string' ? p.id : ''
    const boardId = typeof p.boardId === 'string' ? p.boardId : explicitBoard?.id || snapshot.activeBoard?.id
    const board = boards.find(item => item.id === boardId)
    if (!board || (board.id === snapshot.activeBoard?.id && snapshot.readOnly) ||
        board.role === 'viewer' || board.role === 'copy' ||
        (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return []
    const stageRows = Array.isArray(board.stages) ? board.stages.filter(stage => stage && typeof stage.id === 'string') : []
    const stageIds = new Set(stageRows.map(stage => stage.id))
    const branchRows = Array.isArray(board.branchNodes)
      ? board.branchNodes
      : board.id === snapshot.activeBoard?.id ? (snapshot.activeBoardBranches || []) : []
    const branchIds = new Set(branchRows.filter(branch => branch && typeof branch.id === 'string').map(branch => branch.id))
    const tasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task =>
      task && task.type?.startsWith('TASK_') &&
      (Array.isArray(task.boardIds) ? task.boardIds.includes(board.id) : board.id === snapshot.activeBoard?.id && (task.onBoard || (task.stageIds || []).some(stageId => stageIds.has(stageId)))),
    )
    const taskIds = new Set(tasks.map(task => task.id))
    const withBoard = (payload: Record<string, unknown>) => ({ ...payload, boardId: board.id })
    if (action.kind === 'createBoardPlan') {
      if (mode === 'refine') return []
      const { name: _name, ...payload } = p
      return [{ ...action, payload: withBoard(payload) }]
    }
    if (action.kind === 'createBranch' || action.kind === 'createTask') {
      return mode === 'new' ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'createMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return (branch || (!branchQuery && branchIds.size <= 1))
        ? [{ ...action, payload: withBoard(p) }]
        : []
    }
    if (mode !== 'refine') return []
    // Explicit deletion/archiving is separate from automatic refinement. Exact targets only.
    if (/удали|архивируй|заархивируй/iu.test(input)) {
      if (action.kind === 'archiveTask' && /архив/iu.test(input) && taskIds.has(id) && !tasks.find(task => task.id === id)?.done) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteTask' && /удали/iu.test(input) && taskIds.has(id)) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteMilestone' && /удали.{0,30}этап/iu.test(input) && stageIds.has(id)) return [{ ...action, payload: withBoard(p) }]
    }
    if (action.kind === 'updateTask') return taskIds.has(id)
      ? [{ ...action, payload: withBoard(p) }] : []
    if (action.kind === 'updateMilestone') {
      if (!stageIds.has(id)) return []
      // Do not replace/remove existing task links or mark work done on inference.
      const { taskIds: _links, status: _status, ...payload } = p
      return payload.name || payload.description ? [{ ...action, payload: withBoard(payload) }] : []
    }
    if (action.kind === 'moveMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return stageIds.has(id) && branch ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'addStageTasks') {
      const query = id || String(p.stage ?? '')
      if (board.stagesPartial && (!stageRows.some(row => row.id === query) || !input.includes(query))) return []
      const stageMatches = stageRows.filter(row => row.id === query || row.title.toLocaleLowerCase() === query.toLocaleLowerCase())
      const stage = stageMatches.length === 1 ? stageMatches[0] : undefined
      return stage ? [{ ...action, payload: withBoard({ ...p, id: stage.id }) }] : []
    }
    if (action.kind === 'linkStages') return stageIds.has(String(p.from)) && stageIds.has(String(p.to)) && p.from !== p.to
      ? [{ ...action, payload: withBoard(p) }] : []
    return []
  })
}

export function allowedGuideActions(input: string, actions: TimiAction[], mode: PlanWriteMode = null): TimiAction[] {
  if (mode) return actions
  if (!allowsGuideChanges(input)) return []
  const line = commandText(input)
  const reminderOnly = /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:напомни|поставь\s+напоминание)/iu.test(line)
  return actions.filter(({ kind }) => {
    if (reminderOnly) return kind === 'createReminder'
    const archive = /(?:архивируй|заархивируй|(?:перенеси|отправь|убери)\s+.+\s+в архив)/iu.test(line)
    if (archive) return kind === 'archiveTask'
    if (kind === 'archiveTask') return false
    if (kind === 'createReminder') return /(?:напомни|напоминани)/iu.test(line)
    if (kind === 'deleteTask' || kind === 'deleteTasks' || kind === 'deleteBoard' || kind === 'deleteMilestone')
      return /(?:^|\s)(?:удали|очисти)(?:\s|$)/iu.test(line) &&
        (kind !== 'deleteBoard' || /(?:доск[ауи]|досок)/iu.test(line)) &&
        (kind !== 'deleteMilestone' || /этап/iu.test(line)) &&
        (kind !== 'deleteTasks' || /(?:все|всё|остальные)/iu.test(line))
    if (kind === 'resetAnalytics') return /(?:обнули|сбрось|очисти)\s+(?:аналитику|статистику|историю выполнений)/iu.test(line)
    if (kind === 'createBoardPlan' || kind === 'createBoard') return /доск[ауи]|createBoardPlan/i.test(line)
    return true
  }).map(action => {
    if (action.kind !== 'createBoard') return action
    const name = action.payload.name
    const explicitShare = /(?:совместн|общую|общий доступ|пригласи|поделись)/iu.test(line)
    const collaborators = explicitShare && Array.isArray(action.payload.collaborators)
      ? action.payload.collaborators.filter((item): item is string => typeof item === 'string' && item.length > 1 && line.toLowerCase().includes(item.toLowerCase())) : []
    return { kind: 'createBoard', payload: { name, ...(explicitShare && action.payload.shared === true ? { shared: true } : {}), ...(collaborators.length ? { collaborators } : {}) } }
  })
}
, 'iu').test(line)
  if (!support && !review && !analyticsRequest && !nextRequest && !allBoardsRequest) return null
  if (!snapshot) return null
  const active = snapshot.activeBoard
  if (!active?.id) return null
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const mentioned = boards.filter(board => {
    if (!board || typeof board.name !== 'string') return false
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  if (explicitMatches.length > 1) return null
  if (allBoardsRequest && !explicitMatches.length) {
    const boardIds = new Set(boards.map(item => item.id))
    const allBoardTasks = [...new Map((Array.isArray(snapshot.tasks) ? snapshot.tasks : [])
      .filter(task => {
        if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' ||
            typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
        const ids = Array.isArray(task.boardIds) ? task.boardIds : []
        return ids.some(id => boardIds.has(id)) || Boolean(task.onBoard && boardIds.has(active.id))
      })
      .map(task => [task.id, task] as const)).values()]
    const allStages = [...new Map(boards.flatMap(item => item.stages || [])
      .filter(stage => stage?.id).map(stage => [stage.id, stage] as const)).values()]
    const today = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal.slice(0, 10) : ''
    const dueInfo = (task: (typeof allBoardTasks)[number]) => {
      const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
      const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
      return { due, time }
    }
    const activeTasks = allBoardTasks.filter(task => !task.archived)
    const completedTasks = activeTasks.filter(task => task.done).length
    const openTasks = activeTasks.filter(task => !task.done)
    const overdueItems = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const dueTodayItems = openTasks.filter(task => dueInfo(task).due === today)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
    const unscheduledItems = openTasks.filter(task => !dueInfo(task).due)
      .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
    const overdueTasks = openTasks.filter(task => {
      const { due, time } = dueInfo(task)
      return Boolean(today && due && (due < today ||
        (due === today && time && snapshot.nowLocal && due + 'T' + time < snapshot.nowLocal)))
    }).length
    const partial = Boolean(snapshot.tasksPartial || snapshot.planning?.partial ||
      boards.some(item => item.partial || item.branchesPartial || item.stagesPartial || item.dependenciesPartial))
    const completedStages = allStages.filter(stage => stage.status === 'completed').length
    const analytics = {
      boardName: 'Все доски',
      visibleTasks: activeTasks.length,
      completedTasks,
      openTasks: openTasks.length,
      overdueTasks,
      dueToday: openTasks.filter(task => dueInfo(task).due === today).length,
      unscheduledTasks: openTasks.filter(task => !dueInfo(task).due).length,
      overdueItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? overdueItems : [],
      dueTodayItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? dueTodayItems : [],
      unscheduledItems: (analyticsRequest || (allBoardsRequest && !review)) && !nextRequest ? unscheduledItems : [],
      completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
      completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
      streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
      focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
      focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
      totalStages: allStages.length,
      completedStages,
      activeStages: allStages.filter(stage => stage.status === 'active').length,
      completionRate: !partial && activeTasks.length
        ? Math.round(completedTasks / activeTasks.length * 100) : undefined,
      partial,
    }
    return {
      intent: review && !analyticsRequest ? 'review' : 'analytics',
      boardName: 'Все доски',
      analytics,
      visibleStages: allStages.length,
      completedStages,
      partial,
      completed: review ? allStages.filter(stage => stage.status === 'completed' && typeof stage.title === 'string' &&
        !looksLikeSecret(stage.title)).slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
      candidate: null,
    }
  }
  const board = explicitMatches[0] || boards.find(item => item.id === active.id)
  if (!board?.id) return null
  const activeBoardRequest = board.id === active.id
  const plan = activeBoardRequest ? snapshot.planning : undefined
  const stages = Array.isArray(board.stages) ? board.stages.filter(stage => stage?.id) : []
  const activeStages = new Set(stages.filter(stage => stage.status === 'active').map(stage => stage.id))
  const done = new Set(stages.filter(stage => stage.status === 'completed').map(stage => stage.id))
  const dependencies = Array.isArray(board.dependencies)
    ? board.dependencies.filter(link => Array.isArray(link) && link.length === 2)
    : Array.isArray(plan?.dependencies) ? plan.dependencies.filter(link => Array.isArray(link) && link.length === 2) : []
  const conflicts = Array.isArray(board.conflicts) ? board.conflicts : Array.isArray(plan?.conflicts) ? plan.conflicts : []
  const linked = new Set(stages.filter(stage => !done.has(stage.id)).map(stage => stage.id))
  const nowLocal = typeof snapshot.nowLocal === 'string' ? snapshot.nowLocal : ''
  const today = nowLocal.slice(0, 10)
  const boardTasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task => {
    if (!task || task.type === 'HABIT' || task.type === 'PURCHASE' || typeof task.title !== 'string' || looksLikeSecret(task.title)) return false
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const boardIds = Array.isArray(task.boardIds) ? task.boardIds : []
    return boardIds.length ? boardIds.includes(board.id) : Boolean(task.onBoard || stageIds.some(id => stages.some(stage => stage.id === id)))
  })
  const taskStats = boardTasks.reduce((acc, task) => {
    if (task.archived) return acc
    if (task.done) {
      acc.completed += 1
      return acc
    }
    acc.open += 1
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    if (due && today && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal))) acc.overdue += 1
    if (due && today && due === today) acc.dueToday += 1
    if (!due) acc.unscheduled += 1
    return acc
  }, { completed: 0, open: 0, overdue: 0, dueToday: 0, unscheduled: 0 })
  const openTasks = Number.isFinite(board.openTasks) ? board.openTasks! : taskStats.open
  const completedTasks = Number.isFinite(board.completedTasks) ? board.completedTasks! : taskStats.completed
  const overdueTasks = Number.isFinite(board.overdueTasks) ? board.overdueTasks! : taskStats.overdue
  const totalTasks = Number.isFinite(board.totalTasks) ? board.totalTasks! : openTasks + completedTasks
  const dueInfo = (task: (typeof boardTasks)[number]) => {
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/u.test(task.time) ? task.time : ''
    return { due, time }
  }
  const overdueItems = boardTasks.filter(task => {
    if (task.done || task.archived || !today) return false
    const { due, time } = dueInfo(task)
    return Boolean(due && (due < today || (due === today && time && nowLocal && due + 'T' + time < nowLocal)))
  }).slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const dueTodayItems = boardTasks.filter(task => !task.done && !task.archived && dueInfo(task).due === today)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120), ...dueInfo(task) }))
  const unscheduledItems = boardTasks.filter(task => !task.done && !task.archived && !dueInfo(task).due)
    .slice(0, 5).map(task => ({ title: task.title.slice(0, 120) }))
  const partial = Boolean(snapshot.tasksPartial || board.partial || board.branchesPartial || board.stagesPartial || board.dependenciesPartial || plan?.partial)
  const analytics = {
    boardName: board.name,
    visibleTasks: totalTasks,
    completedTasks,
    openTasks,
    overdueTasks,
    dueToday: taskStats.dueToday,
    unscheduledTasks: taskStats.unscheduled,
    overdueItems: analyticsRequest && !nextRequest ? overdueItems : [],
    dueTodayItems: analyticsRequest && !nextRequest ? dueTodayItems : [],
    unscheduledItems: analyticsRequest && !nextRequest ? unscheduledItems : [],
    completedToday: Number.isFinite(snapshot.stats?.doneToday) ? snapshot.stats!.doneToday : undefined,
    completedThisWeek: Number.isFinite(snapshot.stats?.doneWeek) ? snapshot.stats!.doneWeek : undefined,
    streak: Number.isFinite(snapshot.stats?.streak) ? snapshot.stats!.streak : undefined,
    focusMinutesToday: Number.isFinite(snapshot.focus?.todayMinutes) ? snapshot.focus!.todayMinutes : undefined,
    focusSessionsToday: Number.isFinite(snapshot.focus?.sessions) ? snapshot.focus!.sessions : undefined,
    totalStages: stages.length,
    completedStages: done.size,
    activeStages: activeStages.size,
    completionRate: !partial && completedTasks + openTasks
      ? Math.round(completedTasks / (completedTasks + openTasks) * 100) : undefined,
    partial,
  }
  const eligibleTasks = boardTasks.filter(task => !task.done && !task.archived).flatMap(task => {
    const stageIds = Array.isArray(task.stageIds) ? task.stageIds : []
    const eligible = stageIds.filter(id => linked.has(id) && !dependencies.some(([from, to]) => to === id && !done.has(from!)))
    if (!(task.onBoard || stageIds.some(id => linked.has(id))) || (stageIds.length && !eligible.length)) return []
    const due = typeof task.due === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(task.due) ? task.due : ''
    const time = typeof task.time === 'string' ? task.time : ''
    const conflict = due && time && conflicts.includes(due + 'T' + time)
    const overdue = due && today && (due < today || (due === today && time && due + 'T' + time < nowLocal))
    if (conflict || (due && today && due > today)) return []
    const activeLink = eligible.find(id => activeStages.has(id))
    return [{ task, stage: stages.find(stage => stage.id === (activeLink ?? eligible[0])), rank: overdue ? 0 : due === today ? 1 : activeLink ? 2 : 3, due }]
  }).sort((a, b) => a.rank - b.rank || a.due.localeCompare(b.due))
  const picked = eligibleTasks[0]
  return {
    intent: nextRequest ? 'next' : analyticsRequest ? 'analytics' : review ? 'review' : support ? 'support' : 'next',
    boardName: board.name,
    analytics,
    visibleStages: stages.length,
    completedStages: done.size,
    partial,
    completed: review ? stages.filter(stage => done.has(stage.id) && typeof stage.title === 'string' && !looksLikeSecret(stage.title))
      .slice(0, 3).map(stage => stage.title.slice(0, 90)) : undefined,
    candidate: picked && !review && (!analyticsRequest || nextRequest) ? {
      title: picked.task.title.slice(0, 160),
      stage: typeof picked.stage?.title === 'string' && !looksLikeSecret(picked.stage.title) ? picked.stage.title.slice(0, 120) : undefined,
      due: picked.due || undefined,
      overdue: picked.rank === 0,
    } : null,
  }
}
export function allowsGuideChanges(input: string) {
  const line = commandText(input)
  if (/^(?:не\s|почему|зачем|когда|можно ли|стоит ли|как )/iu.test(line)) return false
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+){0,3}(?:архивируй|заархивируй|отправь|убери|создай|добавь|запиши|заведи|обнови|измени|переименуй|перенеси|перемести|продвинь|отметь|закрой|удали|очисти|обнули|сбрось|оформи|соедини|свяжи|разбей\s+этап|разложи\s+этап|поставь|напомни|внеси|примени|запланируй|сделай\s+(?:доску|задачу|план\s+на\s+доске)|составь\s+план\s+для\s+(?:новой|пустой)\s+доски|этап\s+готов)(?:[\s\p{P}]|$)/iu.test(line)
}

export function maySearchGuideWeb(query: string) {
  return !looksLikeSecret(query) && !CONTACT.test(query)
}

export type PlanWriteMode = 'new' | 'refine' | null

/** Implicit writes are scoped to a user's concrete goal, never generic examples. */
export function isPlanRefinement(input: string) {
  const line = commandText(input)
  return /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:переделай|переработай|перестрой|исправь|улучш\p{L}*|редактируй|отредактируй|переставь|скорректируй|дополни|пересмотри|сократи)(?:[\s\p{P}]|$)/iu.test(line) && /(?:план|этап|ветк|доск|задач|структур)/iu.test(line)
}

export function permitsImplicitPlan(input: string) {
  return !/(?:гипотетическ|условный пример|для примера|в качестве примера|просто пример|пример плана|как составить план|не (?:создавай|записывай|меняй|добавляй)|без записи|только (?:текст|в чате)|не на доске|для вымышленн)/iu.test(input)
}

export function scopedPlanActions(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null, mode: PlanWriteMode, input = ''): TimiAction[] {
  if (!mode) return actions
  if (!snapshot?.activeBoard?.id) return []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const line = input.toLocaleLowerCase()
  const mentioned = boards.filter(board => {
    const name = board.name.trim().toLocaleLowerCase()
    return name && (line.includes('«' + name + '»') || line.includes('"' + name + '"') ||
      line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name)))
  })
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  const explicitBoard = explicitMatches.length === 1 ? explicitMatches[0] : undefined
  return actions.flatMap(action => {
    const p = action.payload
    const id = typeof p.id === 'string' ? p.id : ''
    const boardId = typeof p.boardId === 'string' ? p.boardId : explicitBoard?.id || snapshot.activeBoard?.id
    const board = boards.find(item => item.id === boardId)
    if (!board || (board.id === snapshot.activeBoard?.id && snapshot.readOnly) ||
        board.role === 'viewer' || board.role === 'copy' ||
        (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return []
    const stageRows = Array.isArray(board.stages) ? board.stages.filter(stage => stage && typeof stage.id === 'string') : []
    const stageIds = new Set(stageRows.map(stage => stage.id))
    const branchRows = Array.isArray(board.branchNodes)
      ? board.branchNodes
      : board.id === snapshot.activeBoard?.id ? (snapshot.activeBoardBranches || []) : []
    const branchIds = new Set(branchRows.filter(branch => branch && typeof branch.id === 'string').map(branch => branch.id))
    const tasks = (Array.isArray(snapshot.tasks) ? snapshot.tasks : []).filter(task =>
      task && task.type?.startsWith('TASK_') &&
      (Array.isArray(task.boardIds) ? task.boardIds.includes(board.id) : board.id === snapshot.activeBoard?.id && (task.onBoard || (task.stageIds || []).some(stageId => stageIds.has(stageId)))),
    )
    const taskIds = new Set(tasks.map(task => task.id))
    const withBoard = (payload: Record<string, unknown>) => ({ ...payload, boardId: board.id })
    if (action.kind === 'createBoardPlan') {
      if (mode === 'refine') return []
      const { name: _name, ...payload } = p
      return [{ ...action, payload: withBoard(payload) }]
    }
    if (action.kind === 'createBranch' || action.kind === 'createTask') {
      return mode === 'new' ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'createMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return (branch || (!branchQuery && branchIds.size <= 1))
        ? [{ ...action, payload: withBoard(p) }]
        : []
    }
    if (mode !== 'refine') return []
    // Explicit deletion/archiving is separate from automatic refinement. Exact targets only.
    if (/удали|архивируй|заархивируй/iu.test(input)) {
      if (action.kind === 'archiveTask' && /архив/iu.test(input) && taskIds.has(id) && !tasks.find(task => task.id === id)?.done) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteTask' && /удали/iu.test(input) && taskIds.has(id)) return [{ ...action, payload: withBoard(p) }]
      if (action.kind === 'deleteMilestone' && /удали.{0,30}этап/iu.test(input) && stageIds.has(id)) return [{ ...action, payload: withBoard(p) }]
    }
    if (action.kind === 'updateTask') return taskIds.has(id)
      ? [{ ...action, payload: withBoard(p) }] : []
    if (action.kind === 'updateMilestone') {
      if (!stageIds.has(id)) return []
      // Do not replace/remove existing task links or mark work done on inference.
      const { taskIds: _links, status: _status, ...payload } = p
      return payload.name || payload.description ? [{ ...action, payload: withBoard(payload) }] : []
    }
    if (action.kind === 'moveMilestone') {
      const branchQuery = typeof p.branch === 'string' ? p.branch : ''
      const branchMatches = branchQuery
        ? branchRows.filter(row => row.id === branchQuery || row.name.toLocaleLowerCase() === branchQuery.toLocaleLowerCase())
        : []
      const branch = branchMatches.length === 1 ? branchMatches[0] : undefined
      return stageIds.has(id) && branch ? [{ ...action, payload: withBoard(p) }] : []
    }
    if (action.kind === 'addStageTasks') {
      const query = id || String(p.stage ?? '')
      if (board.stagesPartial && (!stageRows.some(row => row.id === query) || !input.includes(query))) return []
      const stageMatches = stageRows.filter(row => row.id === query || row.title.toLocaleLowerCase() === query.toLocaleLowerCase())
      const stage = stageMatches.length === 1 ? stageMatches[0] : undefined
      return stage ? [{ ...action, payload: withBoard({ ...p, id: stage.id }) }] : []
    }
    if (action.kind === 'linkStages') return stageIds.has(String(p.from)) && stageIds.has(String(p.to)) && p.from !== p.to
      ? [{ ...action, payload: withBoard(p) }] : []
    return []
  })
}

export function allowedGuideActions(input: string, actions: TimiAction[], mode: PlanWriteMode = null): TimiAction[] {
  if (mode) return actions
  if (!allowsGuideChanges(input)) return []
  const line = commandText(input)
  const reminderOnly = /^(?:(?:да|хорошо|ок|пожалуйста|давай)[,\s]+)*(?:напомни|поставь\s+напоминание)/iu.test(line)
  return actions.filter(({ kind }) => {
    if (reminderOnly) return kind === 'createReminder'
    const archive = /(?:архивируй|заархивируй|(?:перенеси|отправь|убери)\s+.+\s+в архив)/iu.test(line)
    if (archive) return kind === 'archiveTask'
    if (kind === 'archiveTask') return false
    if (kind === 'createReminder') return /(?:напомни|напоминани)/iu.test(line)
    if (kind === 'deleteTask' || kind === 'deleteTasks' || kind === 'deleteBoard' || kind === 'deleteMilestone')
      return /(?:^|\s)(?:удали|очисти)(?:\s|$)/iu.test(line) &&
        (kind !== 'deleteBoard' || /(?:доск[ауи]|досок)/iu.test(line)) &&
        (kind !== 'deleteMilestone' || /этап/iu.test(line)) &&
        (kind !== 'deleteTasks' || /(?:все|всё|остальные)/iu.test(line))
    if (kind === 'resetAnalytics') return /(?:обнули|сбрось|очисти)\s+(?:аналитику|статистику|историю выполнений)/iu.test(line)
    if (kind === 'createBoardPlan' || kind === 'createBoard') return /доск[ауи]|createBoardPlan/i.test(line)
    return true
  }).map(action => {
    if (action.kind !== 'createBoard') return action
    const name = action.payload.name
    const explicitShare = /(?:совместн|общую|общий доступ|пригласи|поделись)/iu.test(line)
    const collaborators = explicitShare && Array.isArray(action.payload.collaborators)
      ? action.payload.collaborators.filter((item): item is string => typeof item === 'string' && item.length > 1 && line.toLowerCase().includes(item.toLowerCase())) : []
    return { kind: 'createBoard', payload: { name, ...(explicitShare && action.payload.shared === true ? { shared: true } : {}), ...(collaborators.length ? { collaborators } : {}) } }
  })
}
