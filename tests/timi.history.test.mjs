import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
import { timiAssistantText } from '../shared/timiHistory.ts'

const source = await readFile(new URL('../composables/useTimi.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source.replaceAll('import.meta.client', 'true'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
})

function setup(width = 1280) {
  const auth = { currentUser: { id: 'alice' } }
  const branches = {
    boards: Array.from({ length: 10 }, (_, i) => ({ id: 'b' + i, name: 'Board ' + i })),
    activeBoardId: 'b9', branches: [], edges: [], getActiveBoardTaskIds: () => [],
  }
  const dependencies = {
    timiAssistantText,
    useAuthStore: () => auth,
    useTasksStore: () => ({ tasks: [], completionLog: [] }),
    useBranchesStore: () => branches,
    useNotificationsStore: () => ({ reminders: [], isCloudMode: () => false }),
    useCalendarEventsStore: () => ({ events: [] }),
    getLocalDateKey: () => '2026-01-01',
    buildTimiPlanning: () => ({}),
  }
  const calls = []
  const exports = {}
  runInNewContext(outputText, {
    exports, AbortController, window: { innerWidth: width },
    require: name => name === 'vue' ? vue : dependencies,
    $fetch(url, options = {}) {
      const { promise, resolve, reject } = Promise.withResolvers()
      calls.push({ url, resolve, reject, body: options.body, signal: options.signal })
      return promise
    },
  })
  return { auth, branches, calls, timi: exports.useTimi(), reopen: exports.useTimi }
}

const reply = (message, extra = {}) => ({ reply: { message, ...extra } })
const tick = () => new Promise(resolve => setImmediate(resolve))
const card = { kind: 'task', id: 't1', boardId: 'b9', title: 'Доклад' }

test('a clarification includes the selected card, numbered choices and only the active board on mobile', async () => {
  const { calls, timi } = setup(390)
  const first = timi.send('Перенеси', { card })
  assert.deepEqual(Array.from(calls[0].body.snapshot.boards, row => row.id), ['b9'])
  calls[0].resolve(reply('Уточню.', { question: 'Когда?', options: [{ label: 'Сегодня' }, { label: 'Завтра' }] }))
  await first
  timi.askOption('Завтра')
  assert.equal(calls[1].body.snapshot.selectedCard.id, 't1')
  assert.equal(calls[1].body.history[1].text, 'Уточню.\nКогда?\n1. Сегодня\n2. Завтра')
  assert.equal(calls[1].body.text, 'Завтра')
  calls[1].resolve(reply('Готово'))
  await tick()
  const next = timi.send('Покажи задачи')
  assert.equal(calls[2].body.snapshot.selectedCard, undefined)
  calls[2].resolve(reply('Задачи', { liveWidget: 'tasks' }))
  await next
  assert.equal(timi.messages.value.at(-1).liveWidget, 'tasks')
})

test('queued messages keep answers and the server chat id in turn order without repeating a prompt', async () => {
  const { calls, timi } = setup()
  const first = timi.send('A')
  assert.equal(calls[0].body.snapshot.boards[0].id, 'b9')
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
