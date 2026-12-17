import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { pushPresentationFor } from '../server/utils/notificationPolicy.ts'
import { timiDailyPlan } from '../server/utils/timiDailyPlan.ts'

const now = new Date('2026-12-15T06:00:00Z')
const today = '2026-12-15'
const plan = (state, at = now) => timiDailyPlan(state, at, 'Europe/Moscow')
const task = (id, fields = {}) => ({ id, title: id, done: false, type: 'TASK_DAY', targetDate: today, ...fields })
const completed = day => ({ at: Date.parse('2026-12-' + day + 'T11:10:00Z'), type: 'TASK_DAY' })

test('active milestone wins, calendar and shared task times block hours, only a summary reaches the lock screen', async () => {
  const state = {
    tasks: { tasks: [
      task('Другое дело'),
      task('Личная задача', { type: 'TASK_WEEK', targetDate: undefined }),
      task('Общее дело', { sharedBoardIds: ['shared'], targetTime: '12:30' }),
    ] },
    branches: { activeBoardId: 'mine', boards: [
      { id: 'mine', branches: [{ milestones: [{ name: 'Личная цель', status: 'active', taskIds: ['Личная задача'] }] }] },
      { id: 'shared', shared: true, tasks: [task('Чужая задача', { targetTime: '11:25' })] },
    ] },
    calendarEvents: { events: [{ dateKey: today, time: '10:15' }] },
  }
  const { body, pushBody } = plan(state)
  assert.match(body, /Этап «Личная цель». «Личная задача». Можно начать в 13:00/)
  assert.equal(pushBody, 'На сегодня осталась 1 задача. Можно начать в 13:00.')
  const handlers = {}
  const shown = []
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler },
    registration: { showNotification: (title, options) => shown.push({ title, options }) },
    clients: { matchAll: async () => [] },
  }
  runInNewContext(await readFile(new URL('../public/sw.js', import.meta.url), 'utf8'), { self })
  const payload = pushPresentationFor('daily-plan', 'План дня', pushBody)
  let delivered
  handlers.push({
    data: { text: () => JSON.stringify({ type: 'notifications', unread: 1, ...payload }) },
    waitUntil: promise => { delivered = promise },
  })
  await delivered
  assert.equal(shown.length, 1)
  const [{ title, options }] = shown
  assert.equal(title, 'Тими · План на сегодня')
  assert.equal(options.body, pushBody)
  assert.equal(options.icon, '/timi-192.png')
  assert.equal(options.badge, '/timi-badge.png')
  assert.equal(options.actions, undefined)
  assert.doesNotMatch(JSON.stringify(shown), /Личная|Чужая|Общее дело|Другое дело/)
})

test('history needs three distinct local days and never overrides busy or assigned times', () => {
  const state = { tasks: { tasks: [task('Дело')], completionLog: [10, 10, 11].map(completed) } }
  assert.match(plan(state).body, /Можно начать в 10:00/)
  state.tasks.completionLog.push(completed(12))
  assert.match(plan(state).body, /Попробуйте в 14:00/)
  state.calendarEvents = { events: [{ dateKey: today, time: '14:45' }] }
  assert.match(plan(state).body, /Можно начать в 10:00/)
  state.tasks.tasks[0].targetTime = '11:45'
  assert.match(plan(state).body, /В плане на 11:45/)
  assert.doesNotMatch(plan(state, new Date('2026-12-15T18:00:00Z')).body, /\d\d:\d\d/)
})

test('local date, exclusion of hidden and shared items, deduplication and Russian task counts', () => {
  const state = { tasks: { purgedTaskIds: ['removed'], tasks: [
    task('removed'), task('archived', { archivedAt: 1 }), task('deleted', { deletedAt: 1 }),
    task('done', { done: true }), task('shared', { sharedBoardIds: ['board'] }),
    task('future', { targetDate: '2026-12-16' }),
  ] } }
  assert.deepEqual(plan(state), { body: 'Выберите главное дело на сегодня.', pushBody: 'Выберите главное дело на сегодня.' })
  const midnight = new Date('2026-12-14T21:05:00Z')
  for (const [count, phrase] of [[1, 'осталась 1 задача.'], [2, 'осталось 2 задачи.'], [11, 'осталось 11 задач.'], [21, 'осталась 21 задача.']]) {
    const tasks = Array.from({ length: count }, (_, i) => task(String(i)))
    const result = plan({ tasks: { tasks: [...tasks, tasks[0]] } }, midnight)
    assert.equal(result.pushBody, 'На сегодня ' + phrase + ' Можно начать в 08:00.')
  }
})
