import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { TIMI_SYSTEM_PROMPT } = await jiti.import('../server/utils/aiPrompt.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
const { hasStageTaskBundle, needsStageTaskBundle, needsTimiAnswerExpansion } = await jiti.import('../server/utils/timiResponseQuality.ts')
const opener = 'Хорошая идея! Теперь давай разберемся, как создать онлайн-опрос в Google Forms.'
const useful = 'Начни с цели опроса: выбери одно решение, которое примешь по результатам. В форме добавь три вопроса: опыт, главная проблема и готовность попробовать решение. Затем проверь её на одном человеке.'

test('quality policy is not a one-to-three-sentence limit and does not replace answers with widgets', () => {
  assert.match(TIMI_SYSTEM_PROMPT, /самодостаточный ответ/u)
  assert.match(TIMI_SYSTEM_PROMPT, /конкретная польза/u)
  assert.doesNotMatch(TIMI_SYSTEM_PROMPT, /1–3 предложения/u)
})

test('only a content-free promise requires expansion; actual advice, question and greeting pass', () => {
  const r = (message, extra = {}) => normalizeReply(JSON.stringify({ message, ...extra }))
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(opener)), true)
  assert.equal(needsTimiAnswerExpansion('Да', r(opener), true), true)
  assert.equal(needsTimiAnswerExpansion('До 1000 ₽', r('Хорошая экономия!'), true), true)
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(useful)), false)
  assert.equal(needsTimiAnswerExpansion('Помоги создать опрос', r(opener, { question: 'Для кого опрос?' })), false)
  assert.equal(needsTimiAnswerExpansion('Привет', r('Отлично!')), false)
})

test('a new stage and its tasks must survive normalization together', () => {
  const request = 'Добавь только в текущую доску этап Проверить погоду с одной новой задачей Выбрать дату'
  assert.equal(needsStageTaskBundle(request), true)
  assert.equal(needsStageTaskBundle('Как добавить этап с одной задачей?'), false)
  const actions = (kind, payload) => normalizeReply(JSON.stringify({ message: 'Ответ', actions: [{kind, payload}] })).actions
  assert.equal(hasStageTaskBundle(actions('createTask', {title: 'Выбрать дату'})), false)
  assert.equal(hasStageTaskBundle(actions('createMilestone', {title: 'Проверить погоду'})), false)
  assert.equal(hasStageTaskBundle(actions('createMilestone', {title: 'Проверить погоду', tasks: ['Выбрать дату']})), true)
})

test('actual text route retries the empty opener once with history; uses bounded reasoning and no unwanted writes', async t => {
  const originalFetch = globalThis.fetch
  const oldConfig = globalThis.useRuntimeConfig
  const oldEnv = { ...process.env }
  globalThis.useRuntimeConfig = () => ({ databaseUrl: '', runtimeMode: 'local', authSessionSecret: 'test-fixture-not-a-production-credential-for-signing' })
  Object.assign(process.env, { TIMI_AI_MODEL: 'gpt-5.4-mini', TIMI_OPENAI_API_KEY: 'test-fixture-not-a-real-key', AI_RATE_LIMIT_GUEST: '40' })
  const calls = []
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), 'https://api.openai.com/v1/chat/completions')
    const request = JSON.parse(options.body)
    calls.push(request)
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ message: calls.length === 1 ? opener : useful, actions: [] }) } }] })
  }
  t.after(() => {
    globalThis.fetch = originalFetch
    globalThis.useRuntimeConfig = oldConfig
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key]
    Object.assign(process.env, oldEnv)
  })
  const { default: handler } = await jiti.import('../server/api/ai/act.post.ts')
  const app = createApp()
  app.use('/act', handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const endpoint = `http://127.0.0.1:${server.address().port}/act`
  const send = async text => {
    const response = await originalFetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, history: [{ role: 'user', text: 'Хочу проверить спрос' }, { role: 'assistant', text: 'Каким способом?' }] }) })
    assert.equal(response.status, 200)
    return response.json()
  }
  const result = await send('Помоги создать опрос')
  assert.equal(calls.length, 2)
  assert.equal(result.reply.message, useful)
  assert.deepEqual(result.reply.actions, [])
  assert.ok(calls.every(call => call.reasoning_effort === 'low' && call.max_completion_tokens === 4000))
  assert.match(JSON.stringify(calls[1].messages), /Каким способом\?/u)
  assert.match(JSON.stringify(calls[1].messages), /Выполни исходную просьбу сейчас/u)
  await send('Составь план исследования спроса')
  assert.equal(calls.length, 3)
  assert.equal(calls[2].reasoning_effort, 'medium')
  assert.equal(calls[2].max_completion_tokens, 6000)
})
