import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'
import { getLocalDateKey } from '~/utils/analyticsMath'

const NOW = new Date(2026, 10, 15, 12).getTime()
const TODAY = new Date(2026, 10, 15, 12)
const YESTERDAY = new Date(2026, 10, 14, 12)

function habitEntries(taskId: string) {
  return useTasksStore().completionLog.filter((entry) => entry.taskId === taskId)
}

describe('привычка с выбранной датой выполнения', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function newHabit() {
    const tasks = useTasksStore()
    const habit = tasks.addTask({ title: 'Зарядка', type: 'HABIT', tagIds: [] })!
    return { tasks, habit }
  }

  it('пишет отметку на выбранный день, а не на сегодняшний', () => {
    const { tasks, habit } = newHabit()
    tasks.completeTask(habit.id, YESTERDAY)

    const key = getLocalDateKey(YESTERDAY)
    expect(habitEntries(habit.id)).toHaveLength(1)
    expect(getLocalDateKey(new Date(habitEntries(habit.id)[0].at))).toBe(key)
    expect(tasks.completedTasksHistory).toContainEqual({ date: key, count: 1 })
    expect(getLocalDateKey(new Date(habit.lastCompletedAt!))).toBe(key)
  })

  it('не отмечает один и тот же день дважды', () => {
    const { tasks, habit } = newHabit()
    tasks.completeTask(habit.id, TODAY)
    const points = useUserStore().leaguePoints

    tasks.completeTask(habit.id, TODAY)

    expect(habitEntries(habit.id)).toHaveLength(1)
    expect(useUserStore().leaguePoints).toBe(points)
  })

  it('бэкдейт не откатывает свежую отметку, но попадает в журнал', () => {
    const { tasks, habit } = newHabit()
    tasks.completeTask(habit.id, TODAY)
    tasks.completeTask(habit.id, YESTERDAY)

    expect(habit.lastCompletedAt).toBe(TODAY.getTime())
    expect(habitEntries(habit.id)).toHaveLength(2)
  })

  it('после отметки за вчера сегодняшняя всё ещё ставится', () => {
    const { tasks, habit } = newHabit()
    tasks.completeTask(habit.id, YESTERDAY)
    tasks.completeTask(habit.id, TODAY)

    expect(habitEntries(habit.id)).toHaveLength(2)
    expect(getLocalDateKey(new Date(habit.lastCompletedAt!))).toBe(getLocalDateKey(TODAY))
  })
})
