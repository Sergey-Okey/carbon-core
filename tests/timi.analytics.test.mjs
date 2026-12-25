import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const jiti = createJiti(import.meta.url, {
  alias: {
    '~': fileURLToPath(new URL('../', import.meta.url)),
    '@': fileURLToPath(new URL('../', import.meta.url)),
  },
})
const { guideNextStep } = await jiti.import('../server/utils/timiGuide.ts')

const snapshot = {
  activeBoard: { id: 'board-1', name: 'Проект' },
  nowLocal: '2026-12-25T14:00:00',
  planning: { openTasks: 99, overdueTasks: 50, activeStages: ['stage-active'], dependencies: [], events: [], conflicts: [], partial: false },
  boards: [{
    id: 'board-1',
    name: 'Проект',
    stages: [
      { id: 'stage-done', title: 'Исследование', status: 'completed' },
      { id: 'stage-active', title: 'Запуск', status: 'active' },
    ],
  }],
  tasks: [
    { id: 'done', title: 'Завершённая задача', done: true, onBoard: true },
    { id: 'late', title: 'Просроченная задача', done: false, due: '2026-12-24', onBoard: true },
    { id: 'today', title: 'Задача на сегодня', done: false, due: '2026-12-25', time: '15:00', onBoard: true },
    { id: 'unscheduled', title: 'Задача без срока', done: false, onBoard: true },
    { id: 'archived', title: 'Архивная просроченная', done: false, archived: true, due: '2026-12-01', onBoard: true },
    { id: 'habit', title: 'Привычка', done: false, type: 'HABIT', onBoard: true },
    { id: 'foreign', title: 'Чужая задача', done: false, stageIds: ['foreign-stage'] },
  ],
  stats: { doneToday: 2, doneWeek: 7, streak: 4 },
  focus: { todayMinutes: 45, sessions: 3 },
}

test('analytics request returns board-scoped metrics and excludes habits/foreign tasks', () => {
  const result = guideNextStep('Покажи статистику', snapshot)
  assert.equal(result.intent, 'analytics')
  assert.deepEqual(result.analytics, {
    boardName: 'Проект',
    visibleTasks: 4,
    completedTasks: 1,
    openTasks: 3,
    overdueTasks: 1,
    dueToday: 1,
    unscheduledTasks: 1,
    overdueItems: [{ title: 'Просроченная задача', due: '2026-12-24', time: '' }],
    dueTodayItems: [{ title: 'Задача на сегодня', due: '2026-12-25', time: '15:00' }],
    unscheduledItems: [{ title: 'Задача без срока' }],
    completedToday: 2,
    completedThisWeek: 7,
    streak: 4,
    focusMinutesToday: 45,
    focusSessionsToday: 3,
    totalStages: 2,
    completedStages: 1,
    activeStages: 1,
    completionRate: 25,
    partial: false,
  })
  assert.equal(result.candidate, null)
  assert.equal(guideNextStep('Какая статистика?', snapshot).intent, 'analytics')
  assert.equal(guideNextStep('Что просрочено?', snapshot).intent, 'analytics')
  assert.equal(guideNextStep('Сколько задач просрочено?', snapshot).intent, 'analytics')
})

test('partial analytics never reports a misleading completion percentage', () => {
  const result = guideNextStep('Проанализируй прогресс', {
    ...snapshot,
    planning: { ...snapshot.planning, partial: true },
  })
  assert.equal(result.intent, 'analytics')
  assert.equal(result.analytics.partial, true)
  assert.equal(result.analytics.completionRate, undefined)
})

test('progress request keeps next-step behavior and does not propose writes', () => {
  const result = guideNextStep('Проверь прогресс', snapshot)
  assert.equal(result.intent, 'next')
  assert.equal(result.analytics.overdueTasks, 1)
  assert.equal(result.candidate.title, 'Просроченная задача')
})
