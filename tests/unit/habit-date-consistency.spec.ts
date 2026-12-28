import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import TaskCard from '~/components/task/TaskCard.vue'
import { useDayKey } from '~/composables/useDayKey'
import { useTasksStore } from '~/stores/tasks.store'
import { computeHabitStat } from '~/utils/habitStats'
import { isHabitCompletedForOccurrence } from '~/utils/reminderSchedule'
import type { Task } from '~/types/task.types'

it('uses the explicit habit calendar date rather than the timestamp after a timezone change', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const dayKey = useDayKey(), previous = dayKey.value
  const at = new Date(2026, 11, 27, 12).getTime()
  const habit: Task = { id: 'h', title: 'Чтение', type: 'HABIT', tagIds: [], done: false, createdAt: at, lastCompletedAt: at }
  useTasksStore(pinia).completionLog = [{ id: 'event', taskId: habit.id, type: 'HABIT', title: habit.title, at, dateKey: '2026-12-28' }]
  dayKey.value = '2026-12-28'
  const wrapper = mount(TaskCard, { props: { task: habit }, global: { plugins: [pinia], stubs: { TimiAskButton: true } } })
  try {
    expect(wrapper.classes()).toContain('habit-checked')
    dayKey.value = '2026-12-27'
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).not.toContain('habit-checked')
    expect(isHabitCompletedForOccurrence(habit, [], '2026-12-27')).toBe(true)
  } finally { wrapper.unmount(); dayKey.value = previous }
})

it('marks a task overdue immediately when the reactive local day advances', async () => {
  const pinia = createPinia(), dayKey = useDayKey(), previous = dayKey.value
  setActivePinia(pinia)
  const task: Task = { id: 't', title: 'План', type: 'TASK_DAY', tagIds: [], done: false, createdAt: 0, targetDate: '2026-12-27' }
  dayKey.value = '2026-12-27'
  const wrapper = mount(TaskCard, { props: { task }, global: { plugins: [pinia], stubs: { TimiAskButton: true } } })
  try {
    expect(wrapper.classes()).not.toContain('overdue')
    dayKey.value = '2026-12-28'
    await wrapper.vm.$nextTick()
    expect(wrapper.classes()).toContain('overdue')
  } finally { wrapper.unmount(); dayKey.value = previous }
})

it('counts one valid completion per habit per explicit calendar day', () => {
  const at = new Date(2026, 11, 27, 12).getTime()
  const log = [
    { taskId: 'h', at, dateKey: '2026-12-27' },
    { taskId: 'h', at: at + 86400000, dateKey: '2026-12-28' },
    { taskId: 'h', at: at + 86400100, dateKey: '2026-12-28' },
    { taskId: 'h', at: NaN },
    { taskId: 'other', at, dateKey: '2026-12-27' },
  ]
  expect(computeHabitStat(log, 'h', '2026-12-28')).toEqual({ completions: 2, streak: 2, longest: 2 })
})
