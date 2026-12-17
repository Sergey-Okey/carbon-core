import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { buildTimiPlanning, timiProgression, resolveTimiItem } = await jiti.import('../utils/timiPlanning.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')

const stage = (id, status = 'pending', taskIds = []) => ({ id, status, taskIds })
const branch = (...milestones) => ({ milestones, taskIds: [] })
const link = (source, target) => ({ source, target })
const task = (id, extras) => ({ id, title: id, done: false, type: 'TASK_DAY', ...extras })
const now = '2026-12-16T11:00'

test('active-stage work and deadlines survive the forty-task snapshot limit', () => {
  const many = Array.from({ length: 60 }, (_, i) => task('other' + i))
  const items = [
    ...many, task('archived', { archivedAt: 12 }), task('done', { done: true }),
    task('habit', { type: 'HABIT' }), task('active'),
    task('due', { targetDate: '2026-12-16', targetTime: '15:00' }),
    task('late', { targetDate: '2026-12-16', targetTime: '08:00' }),
  ]
  const board = [branch(stage('s1', 'active', ['active']), stage('s2'))]
  const data = buildTimiPlanning(items, board, [link('s1', 's2'), link('root', 's1')], [], now)
  assert.equal(data.planning.openTasks, 63)
  assert.equal(data.planning.overdueTasks, 1)
  assert.equal(data.planning.partial, true)
  assert.equal(data.tasks.length, 40)
  assert.deepEqual(data.tasks.slice(0, 3).map(item => item.id), ['late', 'due', 'active'])
  assert.deepEqual(data.tasks[2].stageIds, ['s1'])
  assert.deepEqual(data.planning.dependencies, [['s1', 's2']])
  assert.deepEqual(data.habits.map(item => item.id), ['habit'])
})

test('calendar conflicts use exact date and time, with no private event labels or invented durations', () => {
  const agenda = [
    { dateKey: '2026-12-16', title: 'Private event', time: '13:00' },
    { dateKey: '2026-12-16', title: 'All day' },
    { dateKey: '2026-12-15', time: '13:00' },
    { dateKey: '2026-12-17', time: '13:00' },
  ]
  const { planning } = buildTimiPlanning([
    task('call', { targetDate: '2026-12-16', targetTime: '13:00' }),
  ], [], [], agenda, now)
  assert.deepEqual(planning.conflicts, ['2026-12-16T13:00'])
  assert.deepEqual(JSON.parse(JSON.stringify(planning.events)), [
    { date: '2026-12-16', time: '13:00' }, { date: '2026-12-16' },
    { date: '2026-12-17', time: '13:00' },
  ])
})

test('advancing follows actual links, never an unrelated next branch', () => {
  const graph = [branch(stage('a', 'active'), stage('other'), stage('next')), branch(stage('b'))]
  assert.equal(timiProgression(graph, [link('a', 'next')]).next.id, 'next')
  assert.equal(timiProgression(graph, [link('a', 'b'), link('a', 'next')]).reason, 'fork')
  assert.equal(timiProgression(graph, [link('a', 'next'), link('b', 'next')]).reason, 'blocked')
  assert.equal(timiProgression([branch(stage('a', 'active')), branch(stage('b'))], []).next, undefined)
  assert.equal(timiProgression([branch(stage('a', 'active'), stage('b', 'active'))], []).reason, 'multiple')
})

test('duplicate task names cannot resolve by array order or fuzzy substring', () => {
  const rows = [{ id: 'a', title: 'Отчёт' }, { id: 'b', title: 'отчёт' }]
  const label = row => row.title
  assert.equal(resolveTimiItem(rows, 'Отчёт', label), undefined)
  assert.equal(resolveTimiItem(rows, 'отч', label), undefined)
  assert.equal(resolveTimiItem(rows, 'b', label), rows[1])
})

test('scheduled task creation and changes preserve valid clock times through the agent protocol', () => {
  const { actions } = normalizeReply(JSON.stringify({
    message: 'Запланирую задачу.',
    actions: [
      { kind: 'createTask', payload: { title: 'Звонок', dueDate: '2026-12-17', dueTime: '10:30' } },
      { kind: 'updateTask', payload: { id: 'call', dueTime: '11:45' } },
      { kind: 'createTask', payload: { title: 'Нет даты', dueTime: '10:30' } },
      { kind: 'updateTask', payload: { id: 'bad', dueTime: '25:01' } },
    ],
  }))
  assert.deepEqual(actions.map(action => action.payload.dueTime), ['10:30', '11:45'])
})
