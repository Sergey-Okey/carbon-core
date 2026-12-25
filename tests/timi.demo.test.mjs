import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'

const root = fileURLToPath(new URL('../', import.meta.url))
const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })

test('демо Тими ограничено тремя ответами на IP за три часа, в том числе при одновременных запросах', async t => {
  const fetchLocal = globalThis.fetch
  const runtime = globalThis.useRuntimeConfig
  const env = { ...process.env }
  const { resetRateLimits } = await jiti.import('../server/utils/rateLimit.ts')
  resetRateLimits()
  t.after(() => {
    resetRateLimits()
    globalThis.useRuntimeConfig = runtime
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key]
    Object.assign(process.env, env)
  })
  globalThis.useRuntimeConfig = () => ({
    databaseUrl: 'postgresql://test:test@127.0.0.1:1/test',
    authSessionSecret: 'isolated-test-fixture-secret-with-enough-bytes',
    runtimeMode: 'production',
  })
  const db = t.mock.method(pg.Pool.prototype, 'query', async () => ({ rows: [] }))
  Object.assign(process.env, { TIMI_AI_MODEL: 'gpt-5.4-mini', TIMI_OPENAI_API_KEY: '', OPENAI_API_KEY: '', AI_RATE_LIMIT_GUEST: '40' })
  const stages = ['Определи аудиторию.', 'Проведи пять интервью.', 'Сравни ответы и выбери одну проблему для прототипа.']
  const plan = ['Проверка спроса', ...stages.map((title, index) => `${index + 1}. ${title}`)].join('\n')
  const calls = []
  let unavailable = true
  const pending = Promise.withResolvers()
  const ready = Promise.withResolvers()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), 'https://api.openai.com/v1/chat/completions')
    if (unavailable) return new Response(null, { status: 401 })
    calls.push(JSON.parse(options.body))
    if (calls.length === 3) ready.resolve()
    if (calls.length <= 3) await pending.promise
    const args = {
      message: 'Проверка спроса', question: '', options: [], search: '', write: 'none', name: '', branch: '',
      stages: stages.map(title => ({ title, description: '', tasks: [], parent: -1 })),
    }
    return Response.json({ choices: [{ finish_reason: 'tool_calls', message: { tool_calls: [
      { type: 'function', id: 'plan', function: { name: 'submit_timi_result', arguments: JSON.stringify(args) } },
    ] } }] })
  })
  const app = createApp()
  for (const endpoint of ['act.post', 'demo-quota.get', 'regenerate.post', 'vision.post', 'voice.post']) {
    const handler = await jiti.import('../server/api/ai/' + endpoint + '.ts')
    app.use('/' + endpoint.split('.')[0], handler.default)
  }
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    pending.resolve()
    server.closeAllConnections()
    return new Promise(resolve => server.close(resolve))
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const send = (chatId, fields = {}, path = '/act') => fetchLocal(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chatId, text: 'Составь план исследования спроса', ...fields }),
  })
  const quota = async () => {
    const res = await fetchLocal(base + '/demo-quota')
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    return res.json()
  }
  const start = { limit: 3, remaining: 3, resetAt: 0 }
  assert.deepEqual(await quota(), start)
  for (const path of ['/regenerate', '/voice', '/vision']) assert.equal((await send('a', {}, path)).status, 401)
  assert.equal((await send('a', { inputMode: 'voice' })).status, 401)
  assert.equal((await send('a', { text: '' })).status, 400)
  assert.equal((await send('a', { snapshot: { text: 'x'.repeat(100_001) } })).status, 413)
  assert.equal((await send('a')).status, 503)
  process.env.TIMI_OPENAI_API_KEY = 'test-fixture-not-a-real-key'
  assert.equal((await send('a')).status, 503)
  assert.deepEqual(await quota(), start)
  unavailable = false
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const requests = ['first', 'second', 'third'].map(id => send(id))
  await Promise.race([ready.promise, ...requests.map(request => request.then(res => assert.fail('Unexpected HTTP ' + res.status)))])
  const exhausted = { limit: 3, remaining: 0, resetAt: now + 10_800_000 }
  assert.deepEqual(await quota(), exhausted)
  const blocked = await send('fourth')
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '10800')
  assert.deepEqual((await blocked.json()).data, { code: 'TIMI_DEMO_LIMIT', demoQuota: exhausted })
  pending.resolve()
  for (const res of await Promise.all(requests)) {
    assert.equal(res.status, 200)
    const result = await res.json()
    assert.deepEqual(result.demoQuota, exhausted)
    assert.equal(result.persisted, false)
    // The full plan is still delivered without an active board. The placement
    // note is now part of the intentional product behavior, not a quota error.
    assert.equal(result.reply.message, plan+'\n\nНа доску ничего не записано: активная доска не выбрана. Чтобы перенести план, выбери или создай доску и попроси записать план.')
    assert.deepEqual(result.reply.actions, [])
  }
  assert.equal((await send('new-chat')).status, 429)
  assert.equal(calls.length, 3)
  assert.ok(calls.every(request => request.reasoning_effort === 'medium'))
  assert.ok(calls.every(request => request.tool_choice.function.name === 'submit_timi_result' && request.tools[0].function.strict))
  now = exhausted.resetAt
  assert.deepEqual(await quota(), start)
  assert.equal((await (await send('reset')).json()).demoQuota.remaining, 2)
  assert.equal(db.mock.callCount(), 0)
})
