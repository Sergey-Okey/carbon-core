import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const model = 'deepseek/deepseek-v4.1-flash-1214'
const baseUrl = 'https://polza.ai/api/v1'

test('Timi text route pins Polza Flash for chat, planning and a bounded quality retry without live requests', async t => {
  const { readTimiAiConfig } = await jiti.import('../server/utils/aiConfig.ts')
  const originalFetch = globalThis.fetch
  const runtimeConfig = globalThis.useRuntimeConfig
  const env = {
    AI_BASE_URL: 'https://api.openai.com/v1',
    OPENAI_BASE_URL: '',
    AI_API_KEY: 'test-fixture-generic',
    AI_MODEL: 'wrong-default',
    AI_MODEL_PLAN: 'wrong-plan',
    AI_FALLBACK_MODEL: 'wrong-fallback',
    AI_FALLBACK_API_KEY: 'test-fixture-fallback',
    AI_FALLBACK_BASE_URL: 'https://api.openai.com/v1',
    TIMI_AI_PROVIDER: 'polza',
    TIMI_POLZA_API_KEY: '',
    POLZA_AI_API_KEY: '',
    TIMI_AI_MODEL: 'gpt-5.4-mini',
    TIMI_OPENAI_API_KEY: 'test-fixture-legacy',
    AI_NATIVE_TOOLS: '0',
    AI_RATE_LIMIT_GUEST: '40',
  }
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]))
  t.after(() => {
    globalThis.fetch = originalFetch
    globalThis.useRuntimeConfig = runtimeConfig
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  Object.assign(process.env, env)
  assert.equal(readTimiAiConfig(), null, 'do not reuse a foreign-provider key or fall back to GPT')
  process.env.TIMI_POLZA_API_KEY = 'test-fixture-dedicated'
  assert.equal(readTimiAiConfig()?.model, model)
  assert.equal(readTimiAiConfig()?.baseUrl, baseUrl)
  assert.equal(readTimiAiConfig()?.fallback, undefined)
  delete process.env.TIMI_AI_PROVIDER
  delete process.env.TIMI_POLZA_API_KEY
  process.env.AI_BASE_URL = baseUrl
  assert.equal(readTimiAiConfig()?.model, model, 'existing Polza .env wins over legacy GPT')
  assert.equal(readTimiAiConfig()?.fallback, undefined)

  globalThis.useRuntimeConfig = () => ({ databaseUrl: '', runtimeMode: 'local', authSessionSecret: 'test-fixture-not-a-production-credential-for-signing' })
  const { default: handler } = await jiti.import('../server/api/ai/act.post.ts')
  const app = createApp()
  app.use('/api/ai/act', handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/ai/act'
  const replySequence = [
    { message: 'Хорошая идея, давай обсудим запуск.', widget: { type: 'checklist' } },
    { message: 'Хорошая ниша!' },
    { message: 'Хорошо! Выбери одно блюдо, засечь время на порцию и сравни стоимость с ценой ближайших конкурентов.' },
    { message: 'Сначала опроси пять покупателей, затем собери предзаказы и только после них оцени первую партию.' },
    { status: 402 },
  ]
  const calls = []
  globalThis.fetch = async (target, options) => {
    assert.equal(String(target), baseUrl + '/chat/completions')
    assert.equal(options.headers.authorization, 'Bearer test-fixture-generic')
    const request = JSON.parse(options.body)
    assert.equal(request.model, model)
    calls.push(request)
    const result = replySequence.shift()
    assert.ok(result, 'no extra model request expected')
    if (result.status) return new Response('', { status: result.status })
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }] })
  }
  const send = async text => originalFetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) })
  const empty = await send('Я хочу открыть кухню во дворе')
  assert.equal(empty.status, 502)
  assert.equal((await empty.json()).data.code, 'TIMI_ANSWER_INCOMPLETE')
  assert.equal(calls.length, 2)
  const chat = await send('Как выбрать блюдо для теста кухни?')
  assert.equal(chat.status, 200)
  const result = await chat.json()
  assert.match(result.reply.message, /^Выбери одно блюдо/u)
  assert.equal(result.demoQuota.remaining, 2, 'rejected filler must not spend a demo interaction')
  assert.deepEqual(result.reply.actions, [])
  const plan = await send('Составь план запуска кухни')
  assert.equal(plan.status, 200)
  assert.equal(calls.length, 4)
  assert.equal(calls[2].reasoning.enabled, true)
  assert.equal(calls[3].reasoning.enabled, true)
  const limit = await send('Что проверить перед закупкой?')
  assert.equal(limit.status, 503)
  assert.equal(calls.length, 5, '402 must not invoke a legacy or fallback configuration')
})