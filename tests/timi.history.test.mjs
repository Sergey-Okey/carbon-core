import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { createPinia, defineStore, storeToRefs } from 'pinia'
import { timiAssistantText } from '../shared/timiHistory.ts'
import * as workspaceIntent from '../shared/timiWorkspaceIntent.ts'
import { normalizeTimiIconId } from '../shared/timiOptionIcons.ts'
import { normalizeTimiInfoWidgets } from '../shared/timiNativeInfo.ts'
import * as planLimits from '../shared/timiPlanLimits.ts'
import { createJiti } from 'jiti'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '../shared/sharedAccountBinding.ts'

const jiti = createJiti(import.meta.url)
const { isTimiTaskOverdue, timiLocalMinute } = await jiti.import('../utils/timiTaskDue.ts')

async function transpile(name) {
  const source = await readFile(new URL('../composables/' + name + '.ts', import.meta.url), 'utf8')
  return ts.transpileModule(source.replaceAll('import.meta.client', 'true'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  }).outputText
}
const outputText = await transpile('useTimi')
const quotaSource = await transpile('useTimiDemoQuota')
const activitySource = await transpile('useTimiBoardActivity')
const mobileSource = ts.transpileModule(await readFile(new URL('../utils/mobileViewport.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
}).outputText

function setup(width = 1280, demo = false, cloud = false, free = false, withProgress = false) {
  const auth = vue.reactive({ currentUser: demo ? null : { id: 'alice' }, authMode: cloud ? 'cloud' : 'local', cloudSessionStatus: cloud ? 'verified' : 'local', get isAuthenticated() { return !!this.currentUser } })
  const access = vue.reactive({ isDemo: demo })
  const pinia = createPinia()
  const timers = new Map()
  const notificationEvents = []
  const notifications = { reminders: [], isCloudMode: () => cloud,
    warning: message => notificationEvents.push(['warning', message]),
    info: message => notificationEvents.push(['info', message]),
    success: message => notificationEvents.push(['success', message]),
  }
  const branches = vue.reactive({
    boards: Array.from({ length: 10 }, (_, i) => ({ id: 'b' + i, name: 'Board ' + i })),
    activeBoardId: 'b9', branches: [], edges: [], getActiveBoardTaskIds: () => [],
    getActiveBoard() { return this.boards.find(board => board.id === this.activeBoardId) },
  })
  const dependencies = {
    defineStore(...args) {
      const store = defineStore(...args)
      return () => store(pinia)
    },
    storeToRefs,
    useAccessStore: () => access,
    timiAssistantText,
    ...workspaceIntent,
    normalizeTimiIconId,
    normalizeTimiInfoWidgets,
    ...planLimits,
    isTimiTaskOverdue,
    timiLocalMinute,
    SHARED_EXPECTED_ACCOUNT_HEADER,
    useAuthStore: () => auth,
    useTasksStore: () => ({ tasks: [], deletedTasks: [], completionLog: [] }),
    useBranchesStore: () => branches,
    useNotificationsStore: () => notifications,
    getBackendFetchOptions: () => ({}),
    useCalendarEventsStore: () => ({ events: [] }),
    getLocalDateKey: () => '2026-01-01',
    buildTimiPlanning: () => ({}),
  }
  const calls = []
  const exports = {}
  const document = Object.assign(new EventTarget(), { hidden: false })
  const clock = { now: Date.now() }
  const context = {
    AbortController, crypto: withProgress ? { randomUUID } : undefined, window: { innerWidth: width }, document,
    setTimeout(callback, ms) { timers.set(callback, ms); return callback },
    clearTimeout(id) { timers.delete(id) },
    require: name => name === 'vue' ? vue : dependencies,
    $fetch(url, options = {}) {
      if (url === '/api/ai/demo-quota' && auth.isAuthenticated && !free) return Promise.resolve({ limit: 3, remaining: null, resetAt: 0 })
      const { promise, resolve, reject } = Promise.withResolvers()
      calls.push({ url, resolve, reject, body: options.body, query: options.query, headers: options.headers, signal: options.signal })
      return promise
    },
  }
  runInNewContext(mobileSource, { ...context, exports: dependencies })
  runInNewContext(quotaSource, { ...context, Date: { now: () => clock.now }, exports: dependencies })
  runInNewContext(activitySource, { ...context, Date: { now: () => clock.now }, exports: dependencies })
  runInNewContext(outputText, { ...context, exports })
  return { auth, branches, calls, timers, document, clock, notifications, notificationEvents, timi: exports.useTimi(), reopen: exports.useTimi, quota: dependencies.useTimiDemoQuota() }
}

const reply = (message, extra = {}) => ({ reply: { message, ...extra } })

test('cloud Timi does not send context, history, photo or writes while identity is unverified', async () => {
  const { auth, calls, timi, notificationEvents } = setup(390, false, true)
  auth.cloudSessionStatus = 'unverified'
  await timi.send('Личное сообщение')
  await timi.loadHistory()
  assert.match(await timi.analyzePhoto('fixture'), /подтвердить аккаунт/u)
  assert.equal(calls.length, 0)
  assert.equal(timi.messages.value.length, 0)
  assert.match(notificationEvents.at(-1)[1], /подтвердить аккаунт/u)
  auth.cloudSessionStatus = 'verified'
  const turn = timi.send('Личное сообщение')
  assert.deepEqual(calls.map(c => c.url), ['/api/reminders','/api/friends'])
  for (const call of calls) assert.equal(call.headers[SHARED_EXPECTED_ACCOUNT_HEADER], 'alice')
  calls[0].resolve({ reminders: [] }); calls[1].resolve({ friends: [] })
  await tick()
  const act = calls[2]
  assert.equal(act.url, '/api/ai/act')
  assert.equal(act.headers[SHARED_EXPECTED_ACCOUNT_HEADER], 'alice')
  act.reject({ status: 409, data: { data: { reason: 'account-mismatch' } } })
  await turn
  assert.equal(timi.messages.value.at(-1).failed, true)
  assert.match(timi.messages.value.at(-1).text, /подтвердить аккаунт/u)
})

test('a stale mounted Timi instance cannot send another owner\'s prior chat', async () => {
  const { auth, calls, timi, notificationEvents } = setup(390, false, true)
  auth.currentUser = { id: 'bob' }
  await timi.send('Новое сообщение')
  assert.equal(calls.length, 0)
  assert.match(notificationEvents.at(-1)[1], /подтвердить аккаунт/u)
})

test('temporary verification loss during context lookup suppresses the act request and retains a retryable turn', async () => {
  const { auth, calls, timi } = setup(1280, false, true)
  const turn = timi.send('Контекст')
  auth.cloudSessionStatus = 'unverified'
  calls[0].resolve({ reminders: [] }); calls[1].resolve({ friends: [] })
  await turn
  assert.equal(calls.length, 2)
  assert.equal(timi.messages.value.at(-1).failed, true)
  assert.match(timi.messages.value.at(-1).text, /подтвердить аккаунт/u)
})
const tick = () => new Promise(resolve => setImmediate(resolve))
const card = { kind: 'task', id: 't1', boardId: 'b9', title: 'Доклад' }

const quotaFor = remaining => ({ limit: 3, remaining, resetAt: remaining === 3 ? 0 : Date.now() + 100_000 })

test('countdown checks the deadline once after sleep and waits for confirmation before unlocking', async () => {
  const { calls, timers, document, clock, quota } = setup(390, false, false, true)
  const deadline = clock.now + 12_500
  calls[0].resolve({ limit: 3, remaining: 0, resetAt: deadline })
  await tick()
  assert.equal(quota.resetAt.value, deadline)
  assert.deepEqual([...timers.values()], [12_600])
  const visibility = hidden => {
    document.hidden = hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }
  visibility(true)
  assert.equal(timers.size, 0)
  clock.now += 3_000
  visibility(false)
  assert.deepEqual([...timers.values()], [9_600])
  assert.equal(calls.length, 1)
  visibility(true)
  clock.now = deadline + 60_000
  visibility(false)
  visibility(false)
  assert.equal(calls.length, 2)
  assert.equal(quota.exhausted.value, true)
  calls[1].resolve(quotaFor(3))
  await tick()
  assert.equal(quota.exhausted.value, false)
  assert.equal(quota.resetAt.value, 0)
  assert.deepEqual([...timers.values()], [60_000])
})

test('a late response cannot restore the countdown after switching accounts', async () => {
  const { calls, auth, quota } = setup(390, false, false, true)
  calls[0].resolve(quotaFor(0))
  await tick()
  const previous = quota.captureSession()
  auth.currentUser = { id: 'bob' }
  assert.equal(quota.resetAt.value, 0)
  assert.equal(previous(quotaFor(0)), false)
  calls[1].resolve({ limit: 3, remaining: null, resetAt: 0 })
  await tick()
  assert.equal(quota.limited.value, false)
  assert.equal(quota.exhausted.value, false)
})

test('a failed 200 can be retried without repeating the prompt and cannot replace a good answer', async () => {
  const { calls, timi } = setup()
  const fallback = { ...reply('Повтори попытку.', { options: [{ label: 'Лишний вариант' }] }), failed: true }
  const send = timi.send('Предложи план')
  calls[0].resolve(fallback)
  await send
  assert.equal(timi.status.value, 'error')
  assert.equal(timi.messages.value.at(-1).failed, true)
  assert.equal(timi.messages.value.at(-1).text, fallback.reply.message)
  assert.equal(timi.pendingOptions.value.length, 0)
  const retry = timi.retryLast()
  assert.equal(calls[1].url, '/api/ai/act')
  assert.equal(calls[1].body.history.length, 0)
  calls[1].resolve(reply('План готов'))
  await retry
  const id = timi.messages.value.at(-1).id
  const regenerate = timi.regenerateReply(id)
  calls[2].resolve(fallback)
  await regenerate
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['Предложи план', 'План готов'])
  assert.equal(timi.regenerationError.value.text, fallback.reply.message)
})

test('an unavailable search source yields a specific retryable message', async () => {
  const { calls, timi } = setup()
  const send = timi.send('Проверь данные')
  calls[0].reject({ status: 502, data: { data: { code: 'TIMI_SEARCH_UNAVAILABLE' } } })
  await send
  assert.equal(timi.messages.value.at(-1).failed, true)
  assert.match(timi.messages.value.at(-1).text, /проверить актуальные сведения/)
})

test('demo shares one quota check, ignores an older GET, and rechecks after reset', async () => {
  const { calls, timi, quota, reopen, timers } = setup(390, true)
  await reopen().loadHistory()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/api/ai/demo-quota')
  const first = timi.send('Привет')
  await timi.send('В очередь')
  assert.equal(timi.queued.value.length, 0)
  calls[1].resolve({ ...reply('Привет!', { options: [{ label: 'Дальше' }] }), demoQuota: quotaFor(0) })
  await first
  calls[0].resolve(quotaFor(3))
  await tick()
  assert.equal(quota.remaining.value, 0)
  assert.equal(timi.pendingOptions.value.length, 0)
  await timi.send('Снова')
  timi.askOption('Дальше')
  await timi.editUserMessage(timi.messages.value[0].id, 'Новый вопрос')
  await timi.retryLast()
  assert.equal(calls.length, 2)
  assert.equal(timi.messages.value.length, 2)
  timi.clear()
  assert.equal(timi.messages.value.length, 0)
  assert.equal(quota.exhausted.value, true)
  assert.equal(timers.size, 1)
  const reset = timers.keys().next().value
  const checking = reset()
  calls[2].resolve(quotaFor(3))
  await checking
  assert.equal(quota.exhausted.value, false)
  assert.equal(quota.remaining.value, 3)
})

test('demo retries only a failed turn and handles TIMI_DEMO_LIMIT without a minute message or extra POST', async () => {
  const { calls, timi, quota } = setup(1280, true)
  calls[0].resolve(quotaFor(2))
  await tick()
  await timi.send('Голос', { voice: true })
  const first = timi.send('Вопрос')
  calls[1].resolve({ ...reply('Ответ'), demoQuota: quotaFor(1) })
  await first
  await timi.regenerateReply(timi.messages.value[1].id)
  await timi.retryLast()
  const second = timi.send('Следующий вопрос')
  calls[2].reject(new Error('offline'))
  await second
  const retry = timi.retryLast()
  calls[3].reject({ statusCode: 429, data: { data: { code: 'TIMI_DEMO_LIMIT', demoQuota: quotaFor(0) } } })
  await retry
  await timi.retryLast()
  assert.equal(quota.exhausted.value, true)
  assert.equal(timi.status.value, 'idle')
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['Вопрос', 'Ответ', 'Следующий вопрос'])
  assert.equal(calls.length, 4)
})

test('stale demo responses cannot change the next session even with the hub closed during sign-in and sign-out', async () => {
  const { calls, timi, quota, auth } = setup(390, true)
  const first = timi.send('Вопрос')
  auth.currentUser = { id: 'alice' }
  assert.equal(calls[0].signal.aborted, true)
  auth.currentUser = null
  calls[2].resolve(quotaFor(2))
  await tick()
  calls[0].resolve(quotaFor(0))
  calls[1].resolve({ ...reply('Ответ'), demoQuota: quotaFor(0) })
  await first
  assert.equal(quota.remaining.value, 2)
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['Вопрос'])
})

test('signed-in free chat keeps history and blocks only new turns after the third request', async () => {
  const { calls, timi, quota } = setup(390, false, false, true)
  calls[0].resolve(quotaFor(1))
  await tick()
  const turn = timi.send('Последний бесплатный запрос')
  calls[1].resolve({ ...reply('Ответ'), demoQuota: quotaFor(0) })
  await turn
  assert.equal(quota.exhausted.value, true)
  assert.equal(quota.isDemo.value, false)
  await timi.send('Четвёртый')
  await timi.regenerateReply(timi.messages.value[1].id)
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['Последний бесплатный запрос', 'Ответ'])
  assert.equal(calls.length, 2)
  const refresh = quota.refresh()
  calls[2].resolve({ limit: 3, remaining: null, resetAt: 0 })
  await refresh
  assert.equal(quota.exhausted.value, false)
  assert.equal(timi.messages.value.length, 2)
})

test('a clarification keeps the selected card and discloses only its own board on mobile', async () => {
  const { calls, timi } = setup(390)
  const first = timi.send('Перенеси', { card })
  assert.deepEqual(Array.from(calls[0].body.snapshot.boards, row => row.id), ['b9'])
  calls[0].resolve(reply('Уточню.', { question: 'Когда?', options: [{ label: 'Сегодня' }, { label: 'Завтра' }] }))
  await first
  timi.askOption('Завтра')
  assert.equal(calls[1].body.snapshot.selectedCard.id, 't1')
  assert.deepEqual(Array.from(calls[1].body.snapshot.boards, row => row.id), ['b9'])
  assert.equal(calls[1].body.history[1].text, 'Уточню.\nКогда?\n1. Сегодня\n2. Завтра')
  assert.equal(calls[1].body.text, 'Завтра')
  calls[1].resolve(reply('Готово'))
  await tick()
  const next = timi.send('Покажи задачи')
  assert.equal(calls[2].body.snapshot.selectedCard, undefined)
  assert.deepEqual(Array.from(calls[2].body.snapshot.boards, row => row.id).sort(), Array.from({ length: 10 }, (_, i) => 'b' + i).sort())
  calls[2].resolve(reply('Задачи', { liveWidget: 'tasks' }))
  await next
  assert.equal(timi.messages.value.at(-1).liveWidget, 'tasks')
})

test('only the current answer on its original board accepts a choice, including after regeneration', async () => {
  const { calls, timi, branches } = setup(390)
  const first = timi.send('Перенеси', { card })
  calls[0].resolve(reply('Уточню.', { question: 'Когда?', options: [{ label: 'Сегодня' }] }))
  await first
  assert.equal(timi.pendingOptions.value[0].label, 'Сегодня')
  branches.activeBoardId = 'b1'
  assert.equal(timi.pendingOptions.value.length, 0)
  timi.askOption('Сегодня')
  assert.equal(calls.length, 1)
  branches.activeBoardId = 'b9'
  const regen = timi.regenerateReply(timi.messages.value.at(-1).id)
  assert.equal(timi.pendingOptions.value.length, 0)
  timi.askOption('Сегодня')
  assert.equal(timi.queued.value.length, 0)
  calls[1].resolve(reply('Уточню.', { question: 'Перенести на завтра?', options: [{ label: 'Завтра' }] }))
  await regen
  timi.askOption('Сегодня')
  assert.equal(calls.length, 2)
  assert.equal(timi.pendingOptions.value[0].label, 'Завтра')
  timi.askOption('Завтра')
  timi.askOption('Завтра')
  assert.equal(timi.queued.value.length, 0)
  assert.equal(calls[2].body.snapshot.selectedCard.id, card.id)
  calls[2].resolve(reply('Готово'))
  await tick()
  assert.equal(timi.pendingOptions.value.length, 0)
})

test('queued messages keep answers and the server chat id in turn order without repeating a prompt', async () => {
  const { calls, timi } = setup()
  const first = timi.send('A')
  assert.ok(calls[0].body.snapshot.boards.some(board => board.id === 'b9'))
  assert.equal(calls[0].body.snapshot.boards.length, 10)
  await timi.send('B')
  await timi.send('C')
  calls[0].resolve({ ...reply('A1'), persisted: true, chatId: 'saved' })
  await first
  assert.equal(calls[1].body.chatId, 'saved')
  assert.deepEqual(Array.from(calls[1].body.history, row => row.text), ['A', 'A1'])
  calls[1].resolve(reply('B1'))
  await tick()
  assert.deepEqual(Array.from(calls[2].body.history, row => row.text), ['A', 'A1', 'B', 'B1'])
  calls[2].resolve(reply('C1'))
  await tick()
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['A', 'A1', 'B', 'B1', 'C', 'C1'])
})

test('regeneration is read-only, scoped to the original prompt, and preserves later messages and failures', async () => {
  const { calls, timi } = setup()
  const first = timi.send('A', { card })
  calls[0].resolve(reply('A1'))
  await first
  const second = timi.send('B')
  calls[1].resolve(reply('B1'))
  await second
  const id = timi.messages.value[1].id
  const regen = timi.regenerateReply(id)
  assert.equal(calls[2].url, '/api/ai/regenerate')
  assert.equal(calls[2].body.text, 'A')
  assert.equal(calls[2].body.snapshot.selectedCard.id, 't1')
  assert.equal(calls[2].body.snapshot.activeBoardOnly, true)
  assert.deepEqual(Array.from(calls[2].body.snapshot.boards, row => row.id), ['b9'])
  assert.equal(calls[2].body.history.length, 0)
  calls[2].resolve(reply('A2', { actions: [{ kind: 'createTask', payload: {} }], liveWidget: 'stats' }))
  await regen
  assert.equal(timi.messages.value[1].liveWidget, 'stats')
  assert.equal(timi.messages.value[1].actions.length, 0)
  const failed = timi.retryLast()
  assert.equal(calls[3].url, '/api/ai/regenerate')
  calls[3].reject(new Error('offline'))
  await failed
  assert.equal(timi.regenerationError.value.id, timi.messages.value[3].id)
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), ['A', 'A2', 'B', 'B1'])
})

test('regenerating an action result preserves its verified receipt and original plan', async () => {
  const { calls, timi } = setup()
  const send = timi.send('Создай план')
  calls[0].resolve(reply('Изменения сохранены и проверены на сервере.'))
  await send
  const original = timi.messages.value.at(-1)
  original.receiptStatus = 'verified'
  original.actions = [{ id: 'report', kind: 'add', text: 'Этап сохранён' }]
  original.planWidget = { kind: 'cards', presentation: 'tree', title: 'План', items: [{ label: 'Первый этап' }] }
  const regenerate = timi.regenerateReply(original.id)
  calls[1].resolve(reply('Я ничего не изменил.', {
    actions: [{ kind: 'createBoardPlan', payload: { stages: [{ title: 'Новый неподтверждённый этап', tasks: ['Разобрать'] }] } }],
    liveWidget: 'stats',
  }))
  await regenerate
  const replaced = timi.messages.value.at(-1)
  assert.equal(replaced.receiptStatus, 'verified')
  assert.equal(replaced.text, original.text)
  assert.equal(replaced.planWidget.items[0].label, 'Первый этап')
  assert.equal(replaced.actions[0].id, 'report')
  assert.equal(replaced.liveWidget, 'stats')
})

test('queued turns from a previous board are rejected in order without blocking later valid turns', async () => {
  const { calls, timi, branches } = setup()
  const first = timi.send('A')
  await timi.send('B — старая доска')
  await timi.send('C — старая доска')
  branches.activeBoardId = 'b1'
  await timi.send('D')
  calls[0].resolve(reply('A1'))
  await first
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.text, 'D')
  assert.equal(calls[1].body.snapshot.activeBoard.id, 'b1')
  assert.deepEqual(Array.from(calls[1].body.history, row => row.text), ['A', 'A1'])
  calls[1].resolve(reply('D1'))
  await tick()
  assert.equal(timi.queued.value.length, 0)
  assert.deepEqual(Array.from(timi.messages.value, row => row.text), [
    'A', 'A1', 'B — старая доска', 'Доска изменилась. Уточните, где продолжить работу.',
    'C — старая доска', 'Доска изменилась. Уточните, где продолжить работу.', 'D', 'D1',
  ])
})

test('concurrent reminder widget actions remove their own rows despite response order', async () => {
  const { calls, timi, notifications } = setup()
  const send = timi.send('Покажи напоминания')
  calls[0].resolve(reply('Напоминания', { widget: { kind: 'list', items: [
    { label: 'A', value: 'r-a', actions: ['remove'] },
    { label: 'B', value: 'r-b', actions: ['remove'] },
    { label: 'C', value: 'r-c', actions: ['remove'] },
  ] } }))
  await send
  notifications.isCloudMode = () => true
  const id = timi.messages.value.at(-1).id
  const first = timi.applyWidgetAction(id, 0, 'remove')
  const second = timi.applyWidgetAction(id, 1, 'remove')
  assert.equal(calls[1].body.id, 'r-a')
  assert.equal(calls[2].body.id, 'r-b')
  calls[1].resolve({})
  await first
  calls[2].resolve({})
  await second
  assert.deepEqual(Array.from(timi.messages.value.at(-1).widget.items, row => row.value), ['r-c'])
})

test('duplicate reminder actions are not resent and late completions never notify a different account', async () => {
  const { auth, calls, timi, notifications, notificationEvents, reopen } = setup()
  const send = timi.send('Покажи напоминание')
  calls[0].resolve(reply('Напоминание', { widget: { kind: 'list', items: [
    { label: 'A', value: 'r-a', actions: ['remove'] },
  ] } }))
  await send
  notifications.isCloudMode = () => true
  const id = timi.messages.value.at(-1).id
  const first = timi.applyWidgetAction(id, 0, 'remove')
  const duplicate = timi.applyWidgetAction(id, 0, 'remove')
  // Do not await the duplicate on the faulty implementation: it may have issued a network request.
  if (calls.length > 2) calls[2].resolve({})
  await duplicate
  assert.equal(calls.length, 2)
  auth.currentUser = { id: 'bob' }
  reopen()
  calls[1].resolve({})
  await first
  assert.equal(timi.messages.value.length, 0)
  assert.deepEqual(notificationEvents, [])
})

test('editing and retrying an unanswered request keeps the card without replaying the prompt in history', async () => {
  const { calls, timi } = setup()
  const first = timi.send('A', { card })
  calls[0].reject(new Error('offline'))
  await first
  const retry = timi.retryLast()
  assert.equal(calls[1].body.history.length, 0)
  assert.equal(calls[1].body.snapshot.selectedCard.id, card.id)
  calls[1].resolve(reply('A1'))
  await retry
  const edit = timi.editUserMessage(timi.messages.value[0].id, 'B')
  assert.equal(calls[2].body.history.length, 0)
  assert.equal(calls[2].body.text, 'B')
  assert.equal(calls[2].body.snapshot.selectedCard.id, card.id)
  calls[2].resolve(reply('B1'))
  await edit
})

test('voice never applies actions, and a photo is never saved or replayed in later prompts', async () => {
  const { calls, timi } = setup()
  const speech = { text: 'Текст', grant: 'test' }
  let spoken
  const voice = timi.send('Голос', { voice: true, onVoiceReply: value => { spoken = value } })
  assert.equal(calls[0].body.inputMode, 'voice')
  calls[0].resolve({ ...reply('Текст', { actions: [{ kind: 'createTask', payload: {} }] }), speech })
  await voice
  assert.equal(spoken, speech)
  assert.equal(timi.messages.value.at(-1).actions.length, 0)
  const photo = timi.analyzePhoto('IMAGE_BYTES', 'Опиши')
  calls[1].resolve({ available: true })
  await tick()
  assert.equal(calls[2].url, '/api/ai/vision')
  assert.equal(calls[2].body.image, 'IMAGE_BYTES')
  calls[2].resolve({ message: 'Фото' })
  assert.equal(await photo, null)
  await timi.retryLast()
  assert.equal(calls.length, 3)
  const later = timi.send('Что дальше?')
  assert.doesNotMatch(JSON.stringify(calls[3].body), /IMAGE_BYTES/)
  calls[3].resolve(reply('Календарь', { liveWidget: 'calendar' }))
  await later
  assert.equal(timi.messages.value.at(-1).liveWidget, 'calendar')
})

const history = { persisted: true, chats: [{ id: 'saved', title: 'План' }] }

test('slow history preserves the draft and restores only the existing dialogue', async () => {
  const { calls, timi, reopen } = setup()
  const first = timi.loadHistory()
  timi.draft.value = 'Разбери задачу'
  await reopen().loadHistory()
  calls[0].resolve({ ...history, chats: [...history.chats, { id: 'older' }] })
  await tick()
  assert.equal(calls[1].url, '/api/ai/chats/saved')
  calls[1].resolve({ messages: [{ role: 'assistant', text: 'Предыдущий ответ' }] })
  await first
  await reopen().loadHistory()
  assert.equal(calls.length, 2)
  assert.equal(timi.activeChatId.value, 'chat-1')
  assert.equal(timi.draft.value, 'Разбери задачу')
  assert.equal(timi.chats.value.length, 1)
  assert.equal(timi.chats.value[0].serverId, 'saved')
  assert.equal(timi.messages.value[0].text, 'Предыдущий ответ')
})

test('only known user timestamps travel with restored and newly sent turns', async () => {
  const { calls, timi } = setup()
  const first = timi.loadHistory()
  calls[0].resolve(history)
  await tick()
  const createdAt = '2026-03-19T13:14:30.000Z'
  calls[1].resolve({ messages: [
    { role: 'user', text: 'Раньше' },
    { role: 'user', text: 'Без даты', createdAt: 'invalid' },
    { role: 'user', text: 'Запланируем отпуск', createdAt },
    { role: 'assistant', text: 'Какие даты?', createdAt },
  ] })
  await first
  const next = timi.send('В июле')
  const restored = calls[2].body.history
  assert.equal(restored[2].createdAt, createdAt)
  for (const index of [0, 1, 3]) assert.equal('createdAt' in restored[index], false)
  calls[2].resolve(reply('Понял'))
  await next
  const local = timi.send('Давай вернёмся к отпуску')
  const sent = calls[3].body.history.at(-2)
  assert.equal(sent.text, 'В июле')
  assert.equal(new Date(sent.createdAt).toISOString(), sent.createdAt)
  assert.equal('createdAt' in calls[3].body.history.at(-1), false)
  calls[3].resolve(reply('Продолжим'))
  await local
})

test('reopening during generation keeps the local reply and allows history later', async () => {
  const { calls, timi, reopen } = setup()
  const first = timi.loadHistory()
  const sending = timi.send('Задача')
  await reopen().loadHistory()
  assert.equal(calls.length, 2)
  calls[0].resolve(history)
  await first
  assert.equal(timi.activeChatId.value, 'chat-1')
  calls[1].resolve({ persisted: true, chatId: 'live', reply: { message: 'Ответ', options: [] } })
  await sending
  const later = timi.loadHistory()
  calls[2].resolve({ persisted: true, chats: [{ id: 'live' }, ...history.chats] })
  await later
  assert.equal(timi.chats.value.length, 1)
  assert.equal(timi.messages.value[1].text, 'Ответ')
})

test('switching accounts discards stale results and resets history and draft per owner', async () => {
  const { calls, timi, auth } = setup()
  const first = timi.loadHistory()
  timi.draft.value = 'Личный вопрос'
  auth.currentUser = { id: 'bob' }
  const second = timi.loadHistory()
  assert.equal(timi.draft.value, '')
  calls[0].resolve(history)
  calls[1].resolve({ persisted: true, chats: [] })
  await Promise.all([first, second])
  assert.equal(timi.chats.value.length, 1)
  assert.equal(timi.activeChatId.value, 'chat-1')
  auth.currentUser = { id: 'alice' }
  const restored = timi.loadHistory()
  calls[2].resolve(history)
  await new Promise(resolve => setImmediate(resolve))
  calls[3].reject(new Error('offline'))
  await restored
  const retry = timi.loadHistory()
  assert.equal(calls[4].url, '/api/ai/chats/saved')
  calls[4].resolve({ messages: [{ role: 'user', text: 'План' }] })
  await retry
  assert.equal(timi.messages.value[0].text, 'План')
})

test('late context lookup cancels account changes but keeps target-board work after UI navigation', async () => {
  for (const change of ['switch', 'return', 'board']) {
    const { calls, auth, branches, timi } = setup(390, false, true)
    const pending = timi.send('Перенеси', { card })
    assert.deepEqual(calls.map(call => call.url), ['/api/reminders', '/api/friends'])
    if (change === 'board') branches.activeBoardId = 'b1'
    else auth.currentUser = { id: 'bob' }
    if (change === 'return') auth.currentUser = { id: 'alice' }
    calls[0].resolve({ reminders: [] })
    calls[1].resolve({ friends: [] })
    if (change === 'board') {
      await tick()
      assert.equal(calls.length, 3)
      calls[2].resolve(reply('Ответ'))
    }
    await pending
    assert.equal(calls.length, change === 'board' ? 3 : 2)
    if (change === 'board') {
      assert.equal(calls[2].url, '/api/ai/act')
      assert.equal(calls[2].body.snapshot.activeBoard.id, 'b9')
    }
    assert.equal(timi.status.value, 'idle')
  }
})

test('regeneration displays genuine polled work phases and ignores late progress without replaying prompt or actions', async () => {
  const { calls, timi, timers } = setup(390, false, false, false, true)
  const first = timi.send('Проверь сведения')
  calls[0].resolve(reply('Первый ответ'))
  await first
  const answerId = timi.messages.value[1].id
  const repeat = timi.regenerateReply(answerId)
  assert.equal(calls[1].url, '/api/ai/regenerate')
  assert.ok(calls[1].body.requestId)
  assert.equal(timi.regeneratingId.value, answerId)
  assert.equal(timi.phase.value, 'request')
  assert.equal(timi.messages.value.length, 2)
  const fire = ms => {
    const entry = [...timers.entries()].find(([, delay]) => delay === ms)
    assert.ok(entry, 'real request status timer exists')
    timers.delete(entry[0])
    void entry[0]()
  }
  fire(700)
  assert.equal(calls[2].url, '/api/ai/progress')
  assert.equal(calls[2].query.requestId, calls[1].body.requestId)
  calls[2].resolve({ phase: 'search', label: 'Ищу материалы для проекта…', icon: 'book' })
  await tick()
  assert.equal(timi.phase.value, 'search')
  assert.equal(timi.progressLabel.value, 'Ищу материалы для проекта…')
  assert.equal(timi.progressIconId.value, 'book')
  fire(1200)
  calls[3].resolve({ phase: 'sources' })
  await tick()
  assert.equal(timi.phase.value, 'sources')
  assert.equal(timi.progressLabel.value, 'Проверяю источники…')
  assert.equal(timi.progressIconId.value, undefined)
  fire(1200)
  calls[1].resolve(reply('Новый самостоятельный ответ', { actions: [{ kind: 'createTask', payload: { title: 'Не создавать' } }] }))
  await repeat
  assert.equal(timi.messages.value.length, 2)
  assert.equal(timi.messages.value[1].id, answerId)
  assert.equal(timi.messages.value[1].text, 'Новый самостоятельный ответ')
  assert.equal(timi.messages.value[1].actions.length, 0)
  assert.equal(timi.phase.value, 'idle')
  calls[4].resolve({ phase: 'plan' })
  await tick()
  assert.equal(timi.phase.value, 'idle')
  assert.equal(timi.regeneratingId.value, null)
  assert.equal([...timers.values()].includes(1200), false)
})
