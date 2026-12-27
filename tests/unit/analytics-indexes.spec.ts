import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import { useAnalyticsMetrics } from '~/composables/useAnalyticsMetrics'
import { useTasksStore, type CompletionLogEntry } from '~/stores/tasks.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTagsStore } from '~/stores/tags.store'
import { getLocalDateKey } from '~/utils/analyticsMath'
import type { Branch } from '~/types/branch.types'
import type { Task } from '~/types/task.types'

function task(id: string, patch: Partial<Task> = {}): Task {
  return { id, title: id, type: 'TASK_DAY', tagIds: [], done: false, createdAt: 1, ...patch }
}
function branch(id: string, patch: Partial<Branch> = {}): Branch {
  return { id, displayName: id, icon: 'circle', taskIds: [], milestones: [], order: 0, ...patch }
}

it('keeps linked branch weights, habit days, and unique per-task tags reactive', () => {
  setActivePinia(createPinia())
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const tags = useTagsStore()
  const now = new Date()
  const today = getLocalDateKey(now)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12)
  const hour = now.getHours()
  tasks.$patch({ tasks: [
    task('one', { done: true, tagIds: ['tag', 'tag'] }),
    task('two', { tagIds: ['tag'] }),
    task('habit', { type: 'HABIT', tagIds: ['habit-tag'], lastCompletedAt: now.getTime() }),
    task('reward', { type: 'PURCHASE', done: true, tagIds: ['tag'] }),
  ], completionLog: [
    { id: 'h1', at: yesterday.getTime(), dateKey: getLocalDateKey(yesterday), taskId: 'habit', type: 'HABIT', title: 'habit' },
    { id: 'h2', at: now.getTime(), dateKey: today, taskId: 'habit', type: 'HABIT', title: 'habit' },
    { id: 'duplicate', at: now.getTime() - 100, dateKey: today, taskId: 'habit', type: 'HABIT', title: 'habit' },
  ] })
  tags.$patch({ tags: [{ id: 'tag', name: 'Работа', color: '#222222', order: 0 }, { id: 'habit-tag', name: 'Привычки', color: '#333333', order: 1 }] })
  branches.$patch({ branches: [
    branch('plan', { milestones: [ {id: 'm1', name: 'start', status: 'pending', taskIds: ['one', 'two', 'missing'], position: {x: 0,y: 0}} ] }),
  ] })
  const metrics = useAnalyticsMetrics()
  expect(metrics.branchStats.value.map(({ id, total, done, progress }) => ({ id, total, done, progress }))).toEqual([
    { id: 'plan', total: 1, done: 0, progress: 50 },
  ])
  expect(metrics.habitStats.value[0]).toMatchObject({ id: 'habit', completions: 2, streak: 2, longest: 2, activeToday: true })
  expect(metrics.tagStats.value.map(({ id, total, done, percent }) => ({ id, total, done, percent }))).toEqual([
    { id: 'tag', total: 2, done: 1, percent: 50 }, { id: 'habit-tag', total: 1, done: 1, percent: 100 },
  ])
  expect(metrics.productiveHourSeries.value[hour].value).toBeGreaterThanOrEqual(1)
  tasks.tasks[1].done = true
  tasks.tasks[1].tagIds = ['habit-tag']
  expect(metrics.branchStats.value[0].progress).toBe(100)
  expect(metrics.tagStats.value.find(tag => tag.id === 'tag')).toMatchObject({ total: 1, done: 1 })
  expect(metrics.tagStats.value.find(tag => tag.id === 'habit-tag')).toMatchObject({ total: 2, done: 2 })
  tasks.tasks[2].lastCompletedAt = undefined
  tasks.completionLog = []
  expect(metrics.habitStats.value[0]).toMatchObject({ completions: 0, streak: 0, activeToday: false })
})

// Synthetic max-completion-log fixture; timing is diagnostic, not a flaky
// machine-specific threshold. Existing calculation semantics stay asserted.
it('handles a large personal planning and habit history fixture', () => {
  setActivePinia(createPinia())
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const now = new Date()
  const taskCount = 1500
  const habitCount = 100
  tasks.tasks = Array.from({ length: taskCount }, (_, index) => task(`t${index}`, { done: index % 2 === 0 }))
  tasks.tasks.push(...Array.from({ length: habitCount }, (_, index) => task(`h${index}`, { type: 'HABIT' })))
  tasks.completionLog = Array.from({ length: 3000 }, (_, index): CompletionLogEntry => {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Math.floor(index / habitCount), 12).getTime()
    return { id: `c${index}`, taskId: `h${index % habitCount}`, at, type: 'HABIT', dateKey: getLocalDateKey(new Date(at)), title: 'habit' }
  })
  branches.branches = [branch('plan', { milestones: Array.from({ length: 120 }, (_, index) => ({
    id: `m${index}`, name:'stage', status:'pending', taskIds: Array.from({ length: 10 }, (_, j) => `t${index * 10 + j}`), position:{x:0,y:0},
  })) })]
  const times: number[] = []
  for (let i=0; i<3; i++) {
    const metrics = useAnalyticsMetrics()
    const start = performance.now()
    expect(metrics.branchStats.value[0]).toMatchObject({ total: 120, done: 0, progress: 50 })
    expect(metrics.habitStats.value).toHaveLength(habitCount)
    expect(metrics.habitStats.value[0]).toMatchObject({ completions: 30, streak: 30, longest: 30, activeToday: true })
    times.push(performance.now()-start)
  }
  console.info('analytics-index fixture ms', times.map(value => Math.round(value)))
})
