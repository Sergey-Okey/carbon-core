import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source = readFileSync(new URL('../components/calendar/CalendarPanel.vue', import.meta.url), 'utf8')
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
function fixture() {
  const authStore = { currentUser: { id: 'a' }, isAuthenticated: true, authMode: 'cloud' }
  const accessStore = { isDemo: false, activatedAt: '' }
  let owner = 'a', release, confirmAnswer
  const scheduled = [], deleted = [], toasts = []
  const tasksStore = { tasks: [{ id: '1', title: 'First', targetDate: '2026-12-27', targetTime: '12:00' }, { id: '2', title: 'Second', targetDate: '2026-12-27', targetTime: '12:00' }],
    updateTask(id, changes) { Object.assign(this.tasks.find(task => task.id === id), changes); return true } }
  const calendarEventsStore = { events: [{ id: 'event', title: 'Meeting', updatedAt: 1 }], removeCalendarEvent(id) { deleted.push(id) } }
  const ctx = { authStore, accessStore, browserWorkspaceOwner: () => owner, tasksStore, calendarEventsStore, isDateKey: () => true,
    canEditTask: () => true, handleSelect() {}, success: x => toasts.push(x), info: x => toasts.push(x), warning: x => toasts.push(x), dateFromKey: () => new Date(),
    browserLog: { warn() {} }, scheduleCalendarReminder: input => { scheduled.push(input); return scheduled.length === 1 ? new Promise(resolve => { release = resolve }) : Promise.resolve() },
    confirm: () => new Promise(resolve => { confirmAnswer = resolve }), cancelEventReminders: async () => {} }
  const raw = extract('function captureCalendarContext()', 'watch(() => [authStore.currentUser') + extract('async function rescheduleTasks(', 'function moveCalendarTask(') + extract('async function deleteCalendarEvent(', 'async function saveCalendarEvent(')
  const { outputText } = ts.transpileModule(raw, { compilerOptions: { target: ts.ScriptTarget.ESNext } })
  const actions = new Function(...Object.keys(ctx), outputText + '\nreturn { rescheduleTasks, deleteCalendarEvent }')(...Object.values(ctx))
  return { ...actions, authStore, calendarEventsStore, scheduled, deleted, toasts, setOwner: value => { owner = value }, release: () => release(), confirm: value => confirmAnswer(value) }
}

test('bulk reminder loop stops at account or workspace transition after first awaited request', async () => {
  for (const change of [f => { f.authStore.currentUser.id = 'b'; f.setOwner('b') }, f => f.setOwner('b')]) {
    const f = fixture(), pending = f.rescheduleTasks(['1','2'], '2026-12-28')
    assert.equal(f.scheduled.length, 1)
    change(f); f.release(); await pending
    assert.equal(f.scheduled.length, 1)
  }
  const f = fixture(), pending = f.rescheduleTasks(['1','2'], '2026-12-28')
  f.release(); await pending
  assert.equal(f.scheduled.length, 2)
})

test('calendar event delete confirmation validates the originating identity and unchanged event', async () => {
  for (const change of [f => { f.authStore.currentUser.id = 'b'; f.setOwner('b') }, f => f.setOwner('b'), f => { f.calendarEventsStore.events[0].updatedAt = 2 }]) {
    const f = fixture(), pending = f.deleteCalendarEvent('event')
    change(f); f.confirm(true); await pending
    assert.deepEqual(f.deleted, [])
  }
  const f = fixture(), pending = f.deleteCalendarEvent('event'); f.confirm(true); await pending
  assert.deepEqual(f.deleted, ['event'])
})
