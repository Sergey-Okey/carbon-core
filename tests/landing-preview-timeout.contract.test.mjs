import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const source = await readFile(new URL('../components/base/LandingTimiIntro.vue', import.meta.url), 'utf8')
function fixture() {
  const block = source.slice(source.indexOf('async function submitPreview()'), source.indexOf('\nconst section ='))
  const { outputText } = ts.transpileModule(block, { compilerOptions: { target: ts.ScriptTarget.ES2022 } })
  const timeout = Number(source.match(/const PREVIEW_TIMEOUT_MS = ([\d_]+)/)[1].replace(/_/g, ''))
  const ref = value => ({ value })
  const state = {
    draft: ref('Пробный вопрос'), pending: ref(false), reactionVisible: ref(false), composerOrb: ref(null),
    replyText: ref(''), emojiIndex: ref(-1), replyIndex: ref(-1), replyPosition: ref([0, 0]),
    smileIndex: ref(-1), replyRevision: ref(0),
  }
  let timerId = 0
  const timers = new Map()
  const requests = []
  const build = new Function('$fetch', 'window', 'state', 'PREVIEW_TIMEOUT_MS', `
    const { draft, pending, reactionVisible, composerOrb, replyText, emojiIndex, replyIndex, replyPosition, smileIndex, replyRevision } = state;
    let previewRequest; let availableEmojis = [];
    const emojis = [0,1], replySpots = [[0,0],[100,100]], smileSpots = [[0,0],[100,100]];
    const pickAnother = count => 0, restartReactionTimeout = () => {}, pulsePreview = undefined;
    ${outputText}
    return { submitPreview, abort: () => previewRequest?.abort() }
  `)
  const run = build((url, options) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject })),
    { setTimeout: (callback, ms) => { timers.set(++timerId, { callback, ms }); return timerId },
      clearTimeout: id => timers.delete(id) }, state, timeout)
  function expire() {
    assert.equal(timers.size, 1)
    const [id, timer] = [...timers][0]
    assert.equal(timer.ms, 15000)
    timers.delete(id)
    timer.callback()
  }
  return { ...state, ...run, requests, timers, expire }
}

test('anonymous landing preview releases a hung request at 15s, restores prompt and ignores late result', async () => {
  const f = fixture()
  const answer = f.submitPreview()
  assert.equal(f.pending.value, true)
  assert.equal(f.draft.value, '')
  assert.equal(f.requests[0].options.credentials, 'omit')
  f.expire()
  await answer
  assert.equal(f.requests[0].options.signal.aborted, true)
  assert.equal(f.pending.value, false)
  assert.equal(f.draft.value, 'Пробный вопрос')
  assert.match(f.replyText.value, /не успел ответить/)
  const retry = f.submitPreview()
  f.requests[0].resolve({ message: 'Старый ответ' })
  f.requests[1].resolve({ message: 'Новый ответ' })
  await retry
  assert.equal(f.replyText.value, 'Новый ответ')
  assert.equal(f.timers.size, 0)
})

test('landing timeout preserves newly typed draft and unmount settles even an abort-ignoring fetch', async () => {
  const f = fixture()
  const answer = f.submitPreview()
  f.draft.value = 'Новый вопрос'
  f.expire()
  await answer
  assert.equal(f.draft.value, 'Новый вопрос')
  const retry = f.submitPreview()
  f.abort()
  await retry
  assert.equal(f.pending.value, false)
  assert.equal(f.timers.size, 0)
  assert.equal(f.reactionVisible.value, false)
  assert.equal(f.requests[1].options.signal.aborted, true)
})

test('invalid preview result is retryable and privacy hint is associated with input', async () => {
  const f = fixture()
  const answer = f.submitPreview()
  f.requests[0].resolve({})
  await answer
  assert.equal(f.draft.value, 'Пробный вопрос')
  assert.equal(f.pending.value, false)
  assert.match(f.replyText.value, /пока не отвечает/)
  assert.match(source, /aria-describedby="landing-timi-preview-hint"/)
  assert.match(source, /id="landing-timi-preview-hint"[^>]*>Демо Тими\. Не указывайте личные данные\./)
})
