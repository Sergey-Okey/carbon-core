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

test('all-board analytics aggregates unique tasks and stages across writable and read-only boards', () => {
  const workspace = {
    ...snapshot,
    boards: [
      {
        id: 'board-1', name: 'Проект', totalTasks: 2, openTasks: 1, completedTasks: 1, overdueTasks: 1,
        stages: [
          { id: 'stage-done', title: 'Исследование', status: 'completed' },
          { id: 'stage-active', title: 'Запуск', status: 'active' },
        ],
      },
      {
        id: 'board-2', name: 'Работа', role: 'viewer', shared: true,
        totalTasks: 2, openTasks: 1, completedTasks: 1, overdueTasks: 0,
        stages: [{ id: 'stage-review', title: 'Проверка', status: 'active' }],
      },
    ],
    tasks: [
      { id: 'one', title: 'Просроченная', type: 'TASK_DAY', due: '2026-12-24', boardIds: ['board-1'], stageIds: ['stage-active'] },
      { id: 'shared', title: 'Общая задача', type: 'TASK_WEEK', done: true, boardIds: ['board-1', 'board-2'] },
      { id: 'two', title: 'На сегодня', type: 'TASK_DAY', due: '2026-12-25', boardIds: ['board-2'], stageIds: ['stage-review'] },
      { id: 'archived', title: 'Архивная', type: 'TASK_DAY', archived: true, boardIds: ['board-2'] },
      { id: 'habit', title: 'Привычка', type: 'HABIT', boardIds: ['board-1'] },
    ],
  }
  const result = guideNextStep('Покажи статистику по всем доскам', workspace)
  assert.equal(result.intent, 'analytics')
  assert.equal(result.analytics.boardName, 'Все доски')
  assert.equal(result.analytics.visibleTasks, 3)
  assert.equal(result.analytics.completedTasks, 1)
  assert.equal(result.analytics.openTasks, 2)
  assert.equal(result.analytics.overdueTasks, 1)
  assert.equal(result.analytics.dueToday, 1)
  assert.equal(result.analytics.totalStages, 3)
  assert.equal(result.analytics.completedStages, 1)
  assert.equal(result.analytics.activeStages, 2)
  assert.equal(result.analytics.partial, false)
  assert.equal(result.analytics.completionRate, 33)
  const generic = guideNextStep('Общая статистика', workspace)
  assert.equal(generic.intent, 'analytics')
  assert.equal(generic.analytics.overdueItems.length, 1)
  const review = guideNextStep('Подведи итоги по всем доскам', workspace)
  assert.equal(review.intent, 'review')
  assert.equal(review.analytics.boardName, 'Все доски')
  assert.deepEqual(review.analytics.overdueItems, [])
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

test('named board case-insensitive scope does not include unrelated active tasks or writes',()=>{
  const workspace={...snapshot,boards:[...snapshot.boards,{id:'business',name:'Бизнес',taskIds:['business-task']}],tasks:[...snapshot.tasks,{id:'business-task',title:'Расходы',type:'TASK_DAY',due:'2026-12-25',time:'13:00'}]}
  const result=guideNextStep('Покажи статистику на доске БИЗНЕС',workspace)
  assert.equal(result.analytics.boardName,'Бизнес')
  assert.equal(result.analytics.visibleTasks,1)
  assert.equal(result.analytics.overdueTasks,1)
  assert.equal(guideNextStep('Покажи статистику на доске Неизвестная',workspace),null)
  assert.equal(guideNextStep('Удали задачи по всем доскам',workspace),null)
  assert.equal(guideNextStep('Общая статистика',{...workspace,boardsPartial:true}).analytics.partial,true)
})

test('analytics scope is explicit, never inferred from generic words that happen to name a board', () => {
  const workspace = {
    activeBoard: { id: 'b', name: 'Other' },
    boards: [{ id: 'a', name: 'Прогресс', taskIds: ['x'] }, { id: 'b', name: 'Other', taskIds: ['y'] }, { id: 'c', name: 'Общая статистика', taskIds: ['z'] }],
    tasks: [{ id: 'x', title: 'X', boardIds: ['a'] }, { id: 'y', title: 'Y', boardIds: ['b'] }, { id: 'z', title: 'Z', boardIds: ['c'] }],
    nowLocal: '2026-12-28T08:00',
  }
  for (const [query, name, count] of [
    ['Покажи прогресс по всем доскам', 'Все доски', 3],
    ['Покажи прогресс', 'Other', 1],
    ['Покажи статистику по доске Other', 'Other', 1],
    ['Покажи статистику по доске «Общая статистика»', 'Общая статистика', 1],
    ['Покажи статистику на этой доске', 'Other', 1],
  ]) {
    const actual = guideNextStep(query, workspace)
    assert.equal(actual.analytics.boardName, name, query)
    assert.equal(actual.analytics.visibleTasks, count, query)
  }
  assert.equal(guideNextStep('Покажи прогресс по всем доскам', { ...workspace, activeBoard: null }).analytics.visibleTasks, 3)
  assert.equal(guideNextStep('Покажи статистику по доске Other', { ...workspace, activeBoard: null }).analytics.boardName, 'Other')
  assert.equal(guideNextStep('Покажи статистику по доске Unknown', workspace), null)
  assert.equal(guideNextStep('Покажи статистику по доске Other', { ...workspace, boards: [...workspace.boards, { id: 'd',name:'Other' }] }), null)
  assert.equal(guideNextStep('Покажи прогресс по всем доскам', { ...workspace, activeBoardOnly: true }).analytics.partial, true)
})

test('all-board next-step request stays a next-step request; missing date does not label unscheduled tasks as today', () => {
  assert.equal(guideNextStep('Что дальше по всем доскам', snapshot).intent, 'next')
  assert.equal(guideNextStep('Проверь прогресс по всем доскам', snapshot).intent, 'next')
  for (const q of ['Покажи статистику', 'Покажи статистику по всем доскам']) {
    const noDate = guideNextStep(q, { ...snapshot, nowLocal: undefined }).analytics
    assert.equal(noDate.dueToday, 0)
    assert.deepEqual(noDate.dueTodayItems, [])
    assert.equal(noDate.unscheduledTasks, 1)
    const validDate = guideNextStep(q, { ...snapshot, nowLocal: '2026-12-25T15:01:00' }).analytics
    assert.equal(validDate.overdueTasks, 2)
  }
})
