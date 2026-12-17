import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'

const source = await readFile(new URL('../composables/useTimi.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source.replaceAll('import.meta.client', 'true'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
})

function setup() {
  const auth = { currentUser: { id: 'alice' } }
  const dependencies = {
    useAuthStore: () => auth,
    useTasksStore: () => ({ tasks: [], completionLog: [] }),
    useBranchesStore: () => ({ boards: [], branches: [], edges: [] }),
    useNotificationsStore: () => ({ reminders: [], isCloudMode: () => false }),
    useCalendarEventsStore: () => ({ events: [] }),
    getLocalDateKey: () => '2026-01-01',
    buildTimiPlanning: () => ({}),
  }
  const calls = []
  const exports = {}
  runInNewContext(outputText, {
    exports, AbortController,
    require: name => name === 'vue' ? vue : dependencies,
    $fetch(url) {
      const { promise, resolve, reject } = Promise.withResolvers()
      calls.push({ url, resolve, reject })
      return promise
    },
  })
  return { auth, calls, timi: exports.useTimi(), reopen: exports.useTimi }
}

const history = { persisted: true, chats: [{ id: 'saved', title: 'План' }] }

test('slow history never replaces the draft and still offers previous conversations', async () => {
  const { calls, timi, reopen } = setup()
  const first = timi.loadHistory()
  timi.draft.value = 'Разбери задачу'
  await reopen().loadHistory()
  calls[0].resolve(history)
  await first
  await reopen().loadHistory()
  assert.equal(calls.length, 1)
  assert.equal(timi.activeChatId.value, 'chat-1')
  assert.equal(timi.draft.value, 'Разбери задачу')
  assert.equal(timi.chats.value[1].title, 'План')
  timi.switchChat('saved')
  assert.equal(calls[1].url, '/api/ai/chats/saved')
  calls[1].resolve({ messages: [] })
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
  assert.equal(timi.chats.value.length, 2)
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
