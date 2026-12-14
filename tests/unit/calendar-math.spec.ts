import { describe, expect, it } from 'vitest'
import {
  buildMonthMatrix,
  buildYearMatrix,
  dayAriaLabel,
  dayIntensity,
  dayLoad,
  isOverloaded,
  monthAverage,
  overloadThreshold,
  pluralDays,
  type CalendarTaskLike,
  type HabitLogLike,
} from '~/utils/calendarMath'

const TODAY = '2026-12-06'

function habitTask(id: string): CalendarTaskLike {
  return { id, type: 'HABIT', done: false }
}

function at(date: Date): number {
  return date.getTime()
}

describe('buildMonthMatrix', () => {
  it('декабрь 2026 — 6 недель по 7 дней, неделя с понедельника', () => {
    const matrix = buildMonthMatrix(2026, 11)

    expect(matrix).toHaveLength(6)
    for (const week of matrix) expect(week).toHaveLength(7)
    expect(matrix.flat()).toHaveLength(42)

    for (const week of matrix) expect(week[0]?.date.getDay()).toBe(1)
  })

  it('декабрь 2026 — 31 день в месяце, inMonth только для декабря', () => {
    const matrix = buildMonthMatrix(2026, 11)
    const days = matrix.flat()
    const inMonth = days.filter((day) => day.inMonth)

    expect(inMonth).toHaveLength(31)
    expect(inMonth.every((day) => day.key.startsWith('2026-12-'))).toBe(true)
    expect(days.filter((day) => !day.inMonth).every((day) => !day.key.startsWith('2026-12-'))).toBe(
      true
    )
  })

  it('1 декабря 2026 (вторник) стоит после одного дня предыдущего месяца', () => {
    const matrix = buildMonthMatrix(2026, 11)
    const firstWeek = matrix[0]!

    expect(firstWeek[0]?.key).toBe('2026-11-30')
    expect(firstWeek[0]?.inMonth).toBe(false)
    expect(firstWeek[1]?.key).toBe('2026-12-01')
    expect(firstWeek[1]?.inMonth).toBe(true)
    expect(firstWeek.filter((day) => !day.inMonth)).toHaveLength(1)
    expect(matrix.flat().filter((day) => day.key === '2026-12-01')).toHaveLength(1)
  })

  it('январь и декабрь на границах года дают 42 дня', () => {
    for (const month of [0, 11]) {
      const matrix = buildMonthMatrix(2026, month)
      expect(matrix.flat()).toHaveLength(42)
      expect(matrix).toHaveLength(6)
      expect(matrix.every((week) => week.length === 7)).toBe(true)
    }
  })
})

describe('dayLoad', () => {
  it('невыполненная задача с targetDate — planned и workload', () => {
    const tasks: CalendarTaskLike[] = [
      { id: 'task-1', type: 'TASK', done: false, targetDate: '2026-12-05' },
    ]

    const load = dayLoad('2026-12-05', tasks, [], TODAY)

    expect(load.planned).toBe(1)
    expect(load.done).toBe(0)
    expect(load.workload).toBe(1)
    expect(load.total).toBe(1)
  })

  it('выполненная задача — done и workload', () => {
    const tasks: CalendarTaskLike[] = [
      { id: 'task-1', type: 'TASK', done: true, targetDate: '2026-12-05' },
    ]

    const load = dayLoad('2026-12-05', tasks, [], TODAY)

    expect(load.planned).toBe(0)
    expect(load.done).toBe(1)
    expect(load.workload).toBe(1)
  })

  it('отмеченная привычка входит в habits и total, но не в workload', () => {
    const tasks = [habitTask('habit-1')]
    const habitLog: HabitLogLike[] = [
      { taskId: 'habit-1', at: at(new Date(2026, 11, 5, 12, 0, 0)) },
    ]

    const load = dayLoad('2026-12-05', tasks, habitLog, TODAY)

    expect(load.habits).toBe(1)
    expect(load.total).toBe(1)
    expect(load.workload).toBe(0)
    expect(load.planned).toBe(0)
  })

  it('отметка привычки по dateKey важнее at', () => {
    const tasks = [habitTask('habit-1')]
    const habitLog: HabitLogLike[] = [
      { taskId: 'habit-1', at: at(new Date(2026, 11, 1, 12, 0, 0)), dateKey: '2026-12-05' },
    ]

    const load = dayLoad('2026-12-05', tasks, habitLog, TODAY)

    expect(load.habits).toBe(1)
    expect(load.total).toBe(1)
  })

  it('неотмеченная привычка — ожидание только для сегодняшнего дня', () => {
    const tasks = [habitTask('habit-1')]

    const today = dayLoad(TODAY, tasks, [], TODAY)
    expect(today.planned).toBe(1)
    expect(today.total).toBe(1)
    expect(today.workload).toBe(0)
    expect(today.habits).toBe(0)

    const past = dayLoad('2026-12-05', tasks, [], TODAY)
    expect(past.planned).toBe(0)
    expect(past.total).toBe(0)
    expect(past.workload).toBe(0)
  })
})

describe('перегруз', () => {
  it('12 привычек и 0 задач не делают день перегруженным', () => {
    const tasks = Array.from({ length: 12 }, (_, index) => habitTask(`habit-${index}`))

    const load = dayLoad(TODAY, tasks, [], TODAY)

    expect(load.planned).toBe(12)
    expect(load.total).toBe(12)
    expect(load.workload).toBe(0)
    expect(isOverloaded(load, 4)).toBe(false)
  })

  it('overloadThreshold держит минимум 4 и полуторный запас', () => {
    expect(overloadThreshold(1)).toBe(4)
    expect(overloadThreshold(4)).toBe(6)
  })
})

describe('monthAverage', () => {
  it('не учитывает привычки', () => {
    const matrix = buildMonthMatrix(2026, 11, 1, TODAY)
    const tasks = Array.from({ length: 12 }, (_, index) => habitTask(`habit-${index}`))
    const habitLog: HabitLogLike[] = []
    for (const day of matrix.flat().filter((entry) => entry.inMonth)) {
      for (const task of tasks) {
        habitLog.push({ taskId: task.id, at: at(new Date(2026, 11, day.day, 12, 0, 0)) })
      }
    }

    expect(monthAverage(matrix, tasks, habitLog, TODAY)).toBe(0)

    const withTask: CalendarTaskLike[] = [
      ...tasks,
      { id: 'task-1', type: 'TASK', done: false, targetDate: '2026-12-05' },
    ]
    expect(monthAverage(matrix, withTask, habitLog, TODAY)).toBeCloseTo(1 / 31, 10)
  })
})

describe('dayAriaLabel', () => {
  it('содержит дату, задачи, привычки и просрочку', () => {
    const label = dayAriaLabel(new Date(2026, 11, 5), 2, 3, 1)

    expect(label).toContain('5 декабря')
    expect(label).toContain('2 задачи')
    expect(label).toContain('3 привычки')
    expect(label).toContain('просрочено 1')
  })

  it('без просрочки слово «просрочено» не появляется', () => {
    expect(dayAriaLabel(new Date(2026, 11, 5), 0, 0, 0)).not.toContain('просрочено')
  })

  it('праздник вставляется после даты и не обязателен', () => {
    const withHoliday = dayAriaLabel(new Date(2026, 0, 1), 1, 0, 0, 'Новый год')

    expect(withHoliday).toContain('праздник: Новый год')
    expect(withHoliday.indexOf('1 января')).toBeLessThan(
      withHoliday.indexOf('праздник: Новый год')
    )
    expect(withHoliday.indexOf('праздник: Новый год')).toBeLessThan(
      withHoliday.indexOf('1 задача')
    )

    const withoutHoliday = dayAriaLabel(new Date(2026, 0, 1), 1, 0, 0)
    expect(withoutHoliday).not.toContain('праздник:')
  })
})

describe('pluralDays', () => {
  it('склоняет по русским правилам', () => {
    expect(pluralDays(1)).toBe('1 день')
    expect(pluralDays(2)).toBe('2 дня')
    expect(pluralDays(5)).toBe('5 дней')
    expect(pluralDays(11)).toBe('11 дней')
    expect(pluralDays(21)).toBe('21 день')
  })
})

describe('buildYearMatrix', () => {
  it('12 месяцев с числом дней месяца', () => {
    const months = buildYearMatrix(2026)
    const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

    expect(months).toHaveLength(12)
    months.forEach((month, index) => {
      expect(month.year).toBe(2026)
      expect(month.month).toBe(index)
      expect(month.days).toHaveLength(lengths[index]!)
      expect(month.days[0]?.day).toBe(1)
      expect(month.days.at(-1)?.day).toBe(lengths[index])
    })
    expect(months[0]?.label).toBe('Январь')
    expect(months[11]?.label).toBe('Декабрь')
  })
})

describe('dayIntensity', () => {
  it('0 — уровень 0, максимум — уровень 4', () => {
    expect(dayIntensity(0, 3)).toBe(0)
    expect(dayIntensity(10, 1)).toBe(4)
  })
})
