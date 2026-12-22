import type { StoredSyncState } from './syncStorage'

type Row = Record<string, unknown>
const rows = (items: unknown): Row[] => Array.isArray(items)
  ? items.filter((item): item is Row => item !== null && typeof item === 'object')
  : []
const ids = (value: unknown) => Array.isArray(value)
  ? value.filter((id): id is string => typeof id === 'string') : []
const taskTypes = new Set(['TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR'])
const clock = (hour: number) => String(hour).padStart(2, '0') + ':00'
const hasTime = (time: unknown): time is string =>
  typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)

function taskKind(title: string) {
  if (/написать|позвонить|ответить|обсудить|отправить|связаться/iu.test(title)) return 'общение'
  if (/сравнить|изучить|проверить|найти|исследовать|подобрать/iu.test(title)) return 'поиск или проверка'
  if (/черновик|подготовить|собрать|составить|нарисовать/iu.test(title)) return 'подготовка материала'
  if (/забронировать|доставить|записаться|забрать|заказать/iu.test(title)) return 'организация'
  return null
}

function daySummary(count: number) {
  if (!count) return 'Выберите главное дело на сегодня.'
  const tail = count % 10
  const teens = count % 100 >= 11 && count % 100 <= 14
  if (!teens && tail === 1) return `На сегодня осталась ${count} задача.`
  return `На сегодня осталось ${count} ${!teens && tail >= 2 && tail <= 4 ? 'задачи' : 'задач'}.`
}

// Единственный источник названий — личные задачи. В push уходит только сводка.
export function buildTimiDay(state: StoredSyncState, now: Date, zone?: string | null) {
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  const [today, time] = format.format(now).split(' ')
  const occupied = new Set<number>()
  const available = (hour: number) => clock(hour) > time && !occupied.has(hour)
  const removed = new Set(ids(state.tasks?.purgedTaskIds))
  function reserveTaskTime(task: Row) {
    if (task.done !== false || task.deletedAt || task.archivedAt || typeof task.id !== 'string'
      || removed.has(task.id) || !taskTypes.has(String(task.type))) return
    if (task.targetDate === today && hasTime(task.targetTime)) {
      occupied.add(Number(task.targetTime.slice(0, 2)))
    }
  }
  const active = new Map<string, string>()
  const linked = new Set<string>()
  const shared = new Set<string>()
  const boards = rows(state.branches?.boards)
  const boardId = state.branches?.activeBoardId
  const current = boards.find(board => board.id === boardId)
  const branches = rows(state.branches?.branches)
  for (const board of boards) {
    const isCurrent = board === current
    if (board.shared) {
      for (const task of rows(board.tasks)) {
        if (typeof task.id === 'string') shared.add(task.id)
        reserveTaskTime(task)
      }
    }
    for (const branch of isCurrent && branches.length ? branches : rows(board.branches)) {
      const stages = rows(branch.milestones)
      const taskIds = [...ids(branch.taskIds), ...ids(branch.directTaskIds), ...stages.flatMap(stage => ids(stage.taskIds))]
      if (board.shared) {
        taskIds.forEach(id => shared.add(id))
        continue
      }
      if (!isCurrent) continue
      taskIds.forEach(id => linked.add(id))
      const stage = stages.find(item => item.status === 'active' && !item.achieved)
        ?? stages.find(item => item.status === 'pending' && !item.achieved)
      if (stage && typeof stage.name === 'string') {
        for (const id of ids(stage.taskIds)) active.set(id, stage.name.slice(0, 60))
      }
    }
  }
  const seen = new Set<string>()
  const candidates: { title: string; score: number; reason: string; due: string }[] = []
  const privateTasks = new Map<string, Row>()
  let count = 0
  let overdueCount = 0
  let hasTimedDeadline = false
  for (const event of rows(state.calendarEvents?.events ?? state.tasks?.calendarEvents)) {
    if (event.dateKey === today && hasTime(event.time)) occupied.add(Number(event.time.slice(0, 2)))
  }
  for (const task of rows(state.tasks?.tasks)) {
    reserveTaskTime(task)
    const id = task.id
    if (typeof id !== 'string' || seen.has(id) || removed.has(id) || shared.has(id)
      || (task.sharedBoardIds !== undefined && (!Array.isArray(task.sharedBoardIds) || task.sharedBoardIds.length))
      || !taskTypes.has(String(task.type)) || task.deletedAt || task.archivedAt
      || typeof task.title !== 'string' || !task.title.trim()) continue
    seen.add(id)
    privateTasks.set(id, task)
    if (task.done !== false) continue
    const date = typeof task.targetDate === 'string' ? task.targetDate : ''
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today)) continue
    const stage = active.get(id)
    if (!date && !stage && !linked.has(id) && task.type !== 'TASK_DAY') continue
    const due = date === today && hasTime(task.targetTime) ? task.targetTime : ''
    if ((date && date < today) || (due && due < time)) overdueCount++
    if (due && due >= time) hasTimedDeadline = true
    if (date === today || (!date && task.type === 'TASK_DAY')) count++
    const reason = stage ? `Этап «${stage}»` : date && date < today ? 'Срок прошёл'
      : date === today ? 'Срок сегодня' : linked.has(id) ? 'На текущей доске' : 'Задача на день'
    const score = (stage ? 6 : linked.has(id) ? 2 : 0) + (date ? (date < today ? 5 : 4) : 0)
    candidates.push({ title: task.title.trim().slice(0, 90), reason, score, due })
  }
  const first = candidates.sort((a, b) => b.score - a.score || (a.due || '24').localeCompare(b.due || '24'))[0]
  const completedToday = new Set<string>()
  const completedThisWeek = new Set<string>()
  const weekStart = new Date(Date.parse(today + 'T00:00:00Z') - 6 * 86400000).toISOString().slice(0, 10)
  const hours = new Map<number, Set<string>>()
  const completionPeriods = new Map<string, Set<string>>()
  for (const entry of rows(state.tasks?.completionLog).slice(-3000)) {
    if (typeof entry.at !== 'number' || !Number.isFinite(entry.at) || entry.at >= now.getTime()
      || entry.at < now.getTime() - 30 * 86400000 || !taskTypes.has(String(entry.type))) continue
    const [day, at] = format.format(entry.at).split(' ')
    const hour = Number(at.slice(0, 2))
    if (typeof entry.taskId === 'string' && privateTasks.get(entry.taskId)?.done === true) {
      const period = hour < 12 ? 'утром' : hour < 18 ? 'днём' : 'вечером'
      const days = completionPeriods.get(period) ?? new Set<string>()
      days.add(day)
      completionPeriods.set(period, days)
      if (day === today) completedToday.add(entry.taskId)
      if (day >= weekStart && day <= today) completedThisWeek.add(entry.taskId)
    }
    if (hour < 8 || hour > 20 || !available(hour)) continue
    const days = hours.get(hour) ?? new Set<string>()
    days.add(day)
    hours.set(hour, days)
  }
  const [most, second] = [...completionPeriods].sort((a, b) => b[1].size - a[1].size)
  const observedCompletionPeriod = most && most[1].size >= 3 && most[1].size > (second?.[1].size ?? 0) ? most[0] : null
  const signals = { today, time, count, overdueCount, hasTimedDeadline, hasCandidate: Boolean(first),
    completedToday: completedToday.size, completedThisWeek: completedThisWeek.size, taskKind: first ? taskKind(first.title) : null, observedCompletionPeriod }
  if (!first) return { body: daySummary(0), pushBody: daySummary(0), signals }
  const usual = [...hours].filter(([, days]) => days.size >= 3)
    .sort(([a, x], [b, y]) => y.size - x.size || a - b)[0]?.[0]
  const free = Array.from({ length: 13 }, (_, index) => index + 8).find(available)
  const proposed = usual ?? free
  const scheduled = first.due && first.due >= time
  const when = scheduled ? first.due : proposed === undefined ? '' : clock(proposed)
  const note = scheduled ? `В плане на ${when}.` : !when ? '' : usual !== undefined
    ? `Попробуйте в ${when} — в этот час вы часто завершаете задачи.`
    : `Можно начать в ${when} — этот час свободен в календаре.`
  const summary = count ? daySummary(count) : 'Есть незавершённое дело.'
  return {
    body: `${first.reason}. «${first.title}». ${note}`.trim(),
    signals,
    pushBody: when ? `${summary} ${scheduled ? 'В плане на' : 'Можно начать в'} ${when}.` : summary,
  }
}

export function timiDailyPlan(state: StoredSyncState, now: Date, zone?: string | null) {
  const { body, pushBody, signals } = buildTimiDay(state, now, zone)
  if (!signals.hasCandidate || !signals.today) return null
  return { body, pushBody, day: signals.today }
}
