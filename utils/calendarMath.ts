// Математика календаря: только Date/Intl, без Vue и без обращений к сторам.
// Нагрузка дня считается из реальных данных: запланированные задачи с targetDate
// и отмеченные привычки. «Ожидание» привычки известно только для сегодняшнего дня —
// в модели привычек нет недельного расписания, поэтому выдумывать его нельзя.

export type CalendarTaskLike = {
  id: string
  title?: string
  type?: string
  done?: boolean
  targetDate?: string
  targetTime?: string
  archivedAt?: number
}

export type HabitLogLike = {
  taskId: string
  at: number
  dateKey?: string
  type?: string
}

export type CalendarDay = {
  key: string
  date: Date
  day: number
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
}

export type DayLoad = {
  // Невыполненные задачи дня + привычки, ожидаемые сегодня, но ещё не отмеченные.
  planned: number
  // Выполненные задачи с targetDate в этот день.
  done: number
  // Отмеченные привычки за этот день.
  habits: number
  // Нагрузка для оценки перегруза: только задачи.
  // Привычки — ежедневная рутина, их количество не делает день тяжёлым.
  workload: number
  total: number
}

export type YearDay = {
  key: string
  day: number
  weekday: number
  total: number
  level: 0 | 1 | 2 | 3 | 4
  activityColor?: string
}

export type YearMonthSummary = {
  year: number
  month: number
  label: string
  shortLabel: string
  leadingBlanks: number
  eventCount: number
  days: YearDay[]
}

export const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

const MONTHS_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const

const MONTHS_SHORT_RU = [
  'янв',
  'фев',
  'мар',
  'апр',
  'май',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const monthFormatter = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' })
const dayFormatter = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' })

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function capitalize(value: string): string {
  if (!value) return value
  return value.charAt(0).toLocaleUpperCase('ru-RU') + value.slice(1)
}

export function getDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value) || value.startsWith('0000')) {
    return false
  }
  const date = new Date(`${value}T12:00:00`)
  return Number.isFinite(date.getTime()) && getDateKey(date) === value
}

export function dateFromKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year || 1970, (month || 1) - 1, day || 1, 12)
}

export function toDateKey(year: number, month: number, day: number): string {
  return getDateKey(new Date(year, month, day))
}

export function shiftDateKey(key: string, days: number): string {
  const date = dateFromKey(key)
  date.setDate(date.getDate() + days)
  return getDateKey(date)
}

// Дата-ключ отметки привычки: явный dateKey важнее отметки времени,
// потому что привычка могла быть отмечена на другой день вручную.
function completionDateKey(entry: HabitLogLike): string | null {
  if (isDateKey(entry.dateKey)) return entry.dateKey
  if (!Number.isFinite(entry.at)) return null
  const date = new Date(entry.at)
  if (!Number.isFinite(date.getTime())) return null
  return getDateKey(date)
}

export function startOfMonth(year: number, month: number): Date {
  return new Date(year, month, 1)
}

export function buildMonthMatrix(
  year: number,
  month: number,
  weekStartsOn = 1,
  todayKey = getDateKey(new Date())
): CalendarDay[][] {
  const first = startOfMonth(year, month)
  const offset = (first.getDay() - weekStartsOn + 7) % 7
  const matrix: CalendarDay[][] = []

  for (let row = 0; row < 6; row += 1) {
    const days: CalendarDay[] = []
    for (let column = 0; column < 7; column += 1) {
      const date = new Date(
        first.getFullYear(),
        first.getMonth(),
        first.getDate() - offset + row * 7 + column
      )
      const key = getDateKey(date)
      days.push({
        key,
        date,
        day: date.getDate(),
        inMonth: date.getFullYear() === first.getFullYear() && date.getMonth() === first.getMonth(),
        isToday: key === todayKey,
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
      })
    }
    matrix.push(days)
  }

  return matrix
}

export function dayIntensity(total: number, average: number): 0 | 1 | 2 | 3 | 4 {
  if (total <= 0) return 0
  if (average <= 0) return 1
  if (total < average) return 1
  if (total < average * 1.5) return 2
  if (total < average * 2.5) return 3
  return 4
}

export function buildYearMatrix(
  year: number,
  tasks: CalendarTaskLike[] = [],
  habitLog: HabitLogLike[] = [],
  todayKey = getDateKey(new Date())
): YearMonthSummary[] {
  const taskCountByDay = new Map<string, number>()
  const habitIds = new Set<string>()

  for (const task of tasks) {
    if (task.type === 'HABIT') {
      if (!(task.archivedAt && !task.done)) habitIds.add(task.id)
      continue
    }
    if (task.type === 'PURCHASE') continue
    if (task.archivedAt && !task.done) continue
    if (!isDateKey(task.targetDate)) continue
    taskCountByDay.set(task.targetDate, (taskCountByDay.get(task.targetDate) ?? 0) + 1)
  }

  const habitDoneByDay = new Map<string, Set<string>>()
  for (const entry of habitLog) {
    if (!habitIds.has(entry.taskId)) continue
    const key = completionDateKey(entry)
    if (!key) continue
    const done = habitDoneByDay.get(key) ?? new Set<string>()
    done.add(entry.taskId)
    habitDoneByDay.set(key, done)
  }

  return Array.from({ length: 12 }, (_, month) => {
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7
    const rawDays = Array.from({ length: daysInMonth }, (_, index) => {
      const day = index + 1
      const key = toDateKey(year, month, day)
      const completedHabits = habitDoneByDay.get(key)?.size ?? 0
      const expectedHabits =
        key === todayKey ? Math.max(0, habitIds.size - completedHabits) : 0
      const scheduledTasks = taskCountByDay.get(key) ?? 0
      return {
        key,
        day,
        weekday: (firstWeekday + index) % 7,
        total: scheduledTasks + completedHabits + expectedHabits,
        events: scheduledTasks + completedHabits,
      }
    })

    const average = rawDays.reduce((sum, day) => sum + day.total, 0) / Math.max(rawDays.length, 1)
    const days: YearDay[] = rawDays.map((day) => ({
      key: day.key,
      day: day.day,
      weekday: day.weekday,
      total: day.total,
      level: dayIntensity(day.total, average),
    }))

    return {
      year,
      month,
      label: MONTHS_RU[month],
      shortLabel: MONTHS_SHORT_RU[month],
      leadingBlanks: firstWeekday,
      eventCount: rawDays.reduce((sum, day) => sum + day.events, 0),
      days,
    }
  })
}

export function dayLoad(
  dayKey: string,
  tasks: CalendarTaskLike[],
  habitLog: HabitLogLike[],
  todayKey = getDateKey(new Date())
): DayLoad {
  const habitIds = new Set<string>()
  for (const task of tasks) {
    if (task.type !== 'HABIT') continue
    if (task.archivedAt && !task.done) continue
    habitIds.add(task.id)
  }

  let planned = 0
  let done = 0
  for (const task of tasks) {
    if (task.targetDate !== dayKey) continue
    if (task.type === 'HABIT' || task.type === 'PURCHASE') continue
    if (task.archivedAt && !task.done) continue
    if (task.done) done += 1
    else planned += 1
  }

  const doneHabits = new Set<string>()
  for (const entry of habitLog) {
    if (!habitIds.has(entry.taskId)) continue
    if (completionDateKey(entry) !== dayKey) continue
    doneHabits.add(entry.taskId)
  }

  const habits = doneHabits.size
  // Сегодняшние привычки, которые ещё не отмечены, — ожидаемая нагрузка дня.
  const expected = dayKey === todayKey ? Math.max(0, habitIds.size - habits) : 0

  return {
    planned: planned + expected,
    done,
    habits,
    workload: planned + done,
    total: planned + done + habits + expected,
  }
}

export function weekPulse(
  week: CalendarDay[],
  loadByDay: Map<string, DayLoad> = new Map()
): number[] {
  // Пульс — ритм активности недели, поэтому считает всё сделанное и запланированное,
  // включая привычки. Перегруз считается отдельно, только по задачам.
  return week.map((day) => loadByDay.get(day.key)?.total ?? 0)
}

export function monthAverage(
  matrix: CalendarDay[][],
  tasks: CalendarTaskLike[],
  habitLog: HabitLogLike[],
  todayKey = getDateKey(new Date())
): number {
  const days = matrix.flat().filter((day) => day.inMonth)
  if (!days.length) return 0
  const total = days.reduce(
    (sum, day) => sum + dayLoad(day.key, tasks, habitLog, todayKey).workload,
    0
  )
  return total / days.length
}

export function overloadThreshold(average: number): number {
  return Math.max(4, average * 1.5)
}

export function isOverloaded(load: DayLoad, threshold: number): boolean {
  return load.workload >= threshold
}

export function pluralDays(count: number): string {
  const n = Math.abs(Math.trunc(count)) % 100
  const n1 = n % 10
  if (n > 10 && n < 20) return `${count} дней`
  if (n1 > 1 && n1 < 5) return `${count} дня`
  if (n1 === 1) return `${count} день`
  return `${count} дней`
}

export function formatMonthRu(date: Date): string {
  const label = monthFormatter.format(date).replace(/\s*г\.$/, '').trim()
  return capitalize(label)
}

export function formatDayRu(date: Date): string {
  return dayFormatter.format(date)
}

export function dayAriaLabel(
  day: CalendarDay | Date,
  taskCount: number,
  habitCount: number,
  overdue: number
): string {
  const date = day instanceof Date ? day : day.date
  const tasks = pluralRuCount(taskCount, 'задача', 'задачи', 'задач')
  const habits = pluralRuCount(habitCount, 'привычка', 'привычки', 'привычек')
  const parts = [formatDayRu(date), `${taskCount} ${tasks}`, `${habitCount} ${habits}`]
  if (overdue > 0) parts.push(`просрочено ${overdue}`)
  return parts.join(', ')
}

// Локальная плюрализация: calendarMath остаётся без импортов, чтобы его
// можно было проверять node --experimental-strip-types без алиасов Nuxt.
function pluralRuCount(count: number, one: string, few: string, many: string): string {
  const n = Math.abs(Math.trunc(count)) % 100
  const n1 = n % 10
  if (n > 10 && n < 20) return many
  if (n1 > 1 && n1 < 5) return few
  if (n1 === 1) return one
  return many
}
