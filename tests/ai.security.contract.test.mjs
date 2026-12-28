import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createJiti } from 'jiti'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('AI chats are isolated per account', () => {
  const act = read('server/api/ai/act.post.ts')
  const memory = read('server/utils/aiMemory.ts')

  assert.match(act, /chatOwnedBy\(session!\.id, candidate\)/)
  assert.match(act, /randomUUID\(\)/)

  assert.match(memory, /ON CONFLICT \(id\) DO UPDATE[\s\S]*?WHERE cof_ai_chats\.user_id = EXCLUDED\.user_id/)
  assert.doesNotMatch(memory, /ON CONFLICT \(id\) DO UPDATE SET updated_at = NOW\(\)\s*\n\s*`/)

  assert.match(memory, /WITH owned AS \([\s\S]*?WHERE cof_ai_chats\.user_id = EXCLUDED\.user_id[\s\S]*?RETURNING id, user_id[\s\S]*?FROM owned CROSS JOIN/)

  assert.match(memory, /WHERE user_id = \$\{userId\} AND chat_id = \$\{chatId\}/)
  assert.match(memory, /WHERE id = \$\{chatId\} AND user_id = \$\{userId\}/)
})

test('every AI endpoint is rate limited', () => {
  const act = read('server/api/ai/act.post.ts')
  assert.match(act, /envInt\('AI_RATE_LIMIT_GUEST', 5\)/)
  assert.match(act, /envInt\('AI_RATE_LIMIT_USER', 20\)/)
  assert.match(act, /enforceRateLimit\(event, session \? 'ai-act' : 'ai-act-guest', session \? userLimit : guestLimit, 15 \* 60 \* 1000\)/)
  assert.match(act, /return await \(paid \? respond\(\) : withTimiDemoQuota\(event, respond, session\?\.id\)\)/)
  assert.match(read('server/api/ai/demo-quota.get.ts'), /enforceRateLimit\(event, 'ai-demo-quota', 60, 60_000\)/)

  for (const file of [
    'server/api/ai/chats.get.ts',
    'server/api/ai/chats/[id].get.ts',
    'server/api/ai/chats/[id].delete.ts',
  ]) {
    assert.match(read(file), /enforceRateLimit\(event, 'ai-chats', 60, 60_000\)/, file)
  }
})

test('account deletion removes AI history and memory', () => {
  const auth = read('server/utils/authStorage.ts')
  const memory = read('server/utils/aiMemory.ts')
  assert.match(auth, /ensureAiSchema\(\)/)
  assert.match(auth, /withDatabaseTransaction\(async \(tx\) => \{[\s\S]*?deleteAllAiData\(id, tx\)/)
  assert.match(memory, /DELETE FROM cof_ai_messages WHERE user_id = \$\{userId\}/)
  assert.match(memory, /DELETE FROM cof_ai_chats WHERE user_id = \$\{userId\}/)
  assert.match(memory, /DELETE FROM cof_ai_memory WHERE user_id = \$\{userId\}/)
})

test('AI schema DDL runs once per process', () => {
  const memory = read('server/utils/aiMemory.ts')
  assert.match(memory, /ensureSchemaOnce\('ai-agent'/)
  assert.doesNotMatch(memory, /await sql`\s*CREATE TABLE[\s\S]{0,40}cof_ai_chats[\s\S]*?`\s*\n\s*\n\s*await sql`\s*CREATE TABLE IF NOT EXISTS cof_ai_messages/)
})

test('AI memory deduplicates existing facts before enforcing uniqueness', () => {
  const memory = read('server/utils/aiMemory.ts')
  assert.match(memory, /DELETE FROM cof_ai_memory older[\s\S]*?older\.fact = newer\.fact/)
  assert.match(memory, /CREATE UNIQUE INDEX IF NOT EXISTS cof_ai_memory_fact_uidx/)
  assert.match(memory, /ON CONFLICT \(user_id, fact\) DO NOTHING/)
})

test('provider errors map to HTTP status and follow no redirects', () => {
  const act = read('server/api/ai/act.post.ts')
  const provider = read('server/utils/aiProvider.ts')
  assert.match(act, /error instanceof AiProviderError/)
  assert.match(act, /statusCode,/)
  assert.match(provider, /redirect: 'error'/)
})

test('agent errors report the real failure instead of random canned replies', () => {
  const composable = read('composables/useTimi.ts')
  assert.doesNotMatch(composable, /TIMI_ERROR_LINES|Тими приболел|Тими спит/)
  assert.match(composable, /timiErrorLine\(\): string \{ return TIMI_ERROR_TEXT \}/)
})

test('all requests show actual work phases and only confirmed actions', () => {
  const hub = read('components/ai/TimiHub.vue')
  const panel = read('components/ai/TimiPanel.vue')
  const message = read('components/ai/TimiMessage.vue')
  const summary = read('components/ai/TimiActionSummary.vue')
  const client = read('composables/useTimi.ts')
  assert.match(hub, /timi-hub__typing-note[\s\S]*?progressLabel/)
  assert.match(panel, /status\.value === 'typing'\) return progressLabel\.value/)
  assert.match(client, /\/api\/ai\/progress/)
  assert.match(client, /\.finally\(progress.stop\)/)
  assert.match(client, /appendMessage\(\{ \.\.\.resultAnswer, actions: applied \}\)/)
  assert.match(client, /receiptStatus === 'verified'/)
  assert.match(client, /\/api\/ai\/receipt/)
  assert.match(message, /TimiActionSummary/)
  assert.match(summary, /actions\.some\(action => action\.boardChange && action\.kind !== 'warn'\)/)
  assert.match(summary, /Откройте нужную доску/)
  const progress = read('server/api/ai/progress.get.ts')
  assert.match(progress, /enforceRateLimit/)
  assert.match(progress, /const session = readOAuthSession\(event\)/)
  assert.match(progress, /requireOptionalAccountBinding\(event, session\?\.id\)[\s\S]*enforceRateLimit\(event[\s\S]*readTimiProgressState\(event, session\?\.id,/)
  assert.match(progress, /no-store/)
})

test('every protocol action has a client handler', async () => {
  const jiti = createJiti(import.meta.url)
  const { TIMI_ACTION_KINDS } = await jiti.import('../server/utils/aiProtocol.ts')
  const client = read('composables/useTimi.ts')
  for (const kind of TIMI_ACTION_KINDS) {
    assert.match(client, new RegExp(`case '${kind}'`), `нет обработчика действия ${kind}`)
  }
})

test('secret detector covers Russian words, PINs and card numbers', async () => {
  const jiti = createJiti(import.meta.url)
  const { looksLikeSecret } = await jiti.import('../server/utils/aiProtocol.ts')
  assert.equal(looksLikeSecret('мой секрет 1234'), true)
  assert.equal(looksLikeSecret('токен доступа'), true)
  assert.equal(looksLikeSecret('ваш ключ от дома'), true)
  assert.equal(looksLikeSecret('4111111111111111'), true)
  assert.equal(looksLikeSecret('люблю утренние задачи'), false)
})

test('landing sends only the question to the board model and never returns actions', async (t) => {
  const { createApp, toNodeListener } = await import('h3')
  const { createServer } = await import('node:http')
  const jiti = createJiti(import.meta.url)
  const { default: handler } = await jiti.import('../server/api/ai/landing.post.ts')
  const app = createApp()
  app.use('/landing', handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))

  const originalFetch = globalThis.fetch
  const address = server.address()
  const send = (body, contentType = 'application/json') => originalFetch('http://127.0.0.1:' + address.port + '/landing', {
    method: 'POST',
    headers: { 'content-type': contentType },
    body: JSON.stringify(body),
  })
  const config = { AI_API_KEY: 'test-key-not-real', AI_MODEL: 'board-test-model', AI_BASE_URL: 'https://api.openai.com/v1' }
  const previous = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]))
  Object.assign(process.env, config)
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    globalThis.fetch = originalFetch
  })

  let providerCalls = 0
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/chat/completions')
    const payload = JSON.parse(options.body)
    assert.equal(payload.model, 'board-test-model')
    assert.equal(payload.max_tokens, 180)
    assert.equal(payload.tools, undefined)
    assert.deepEqual(payload.messages.map(message => message.role), ['system', 'user'])
    assert.equal(payload.messages[1].content, 'Как разбить цель?')
    assert.equal(options.redirect, 'error')
    providerCalls += 1
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      message: 'Назовите первый результат.', actions: [{ kind: 'createTask' }],
    }) } }] })
  }

  const ok = await send({ text: 'Как разбить цель?' })
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await ok.json(), { message: 'Назовите первый результат.' })
  assert.equal((await send({ text: 'Как разбить цель?', snapshot: {} })).status, 400)
  assert.equal((await send({ text: 'я'.repeat(241) })).status, 400)
  assert.equal((await send({ text: 'Как разбить цель?' }, 'text/plain')).status, 415)
  assert.equal((await send({ text: 'Как разбить цель?' })).status, 200)
  assert.equal((await send({ text: 'Как разбить цель?' })).status, 429)
  assert.equal(providerCalls, 2)
})
