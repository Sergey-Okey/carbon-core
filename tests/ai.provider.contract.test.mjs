import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { requestChatCompletion } = await jiti.import('../server/utils/aiProvider.ts')

const originalFetch = globalThis.fetch

function config(overrides = {}) {
  return {
    baseUrl: 'https://provider.test/v1',
    apiKey: 'test-key',
    model: 'primary-model',
    timeoutMs: 2000,
    fallback: null,
    ...overrides,
  }
}

function okResponse(content = '{"message":"готово","question":null,"options":[],"actions":[],"memory":[]}') {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function failResponse(status) {
  return new Response(JSON.stringify({ error: 'nope' }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test('a successful first call is not repeated', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return okResponse()
  }
  const result = await requestChatCompletion(config(), [{ role: 'user', content: 'привет' }])
  assert.match(result, /готово/)
  assert.equal(calls, 1)
})

test('a transient provider error is retried before giving up', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return calls === 1 ? failResponse(502) : okResponse()
  }
  const result = await requestChatCompletion(config(), [{ role: 'user', content: 'привет' }])
  assert.match(result, /готово/)
  assert.equal(calls, 2)
})

test('the primary model is tried three times before the fallback', async () => {
  const models = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init.body))
    models.push(body.model)
    return body.model === 'fallback-model' ? okResponse() : failResponse(502)
  }
  const result = await requestChatCompletion(
    config({ fallback: { ...config(), model: 'fallback-model' } }),
    [{ role: 'user', content: 'привет' }],
  )
  assert.match(result, /готово/)
  assert.deepEqual(models, ['primary-model', 'primary-model', 'primary-model', 'fallback-model'])
})

test('an authorization error is not retried and stays a 503', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return failResponse(401)
  }
  await assert.rejects(
    () => requestChatCompletion(config(), [{ role: 'user', content: 'привет' }]),
    (error) => error.statusCode === 503,
  )
  assert.equal(calls, 1)
})

test('an empty reasoning answer grows the token budget instead of failing', async () => {
  const budgets = []
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(String(init.body))
    budgets.push(body.max_tokens)
    if (budgets.length === 1) {
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'length', message: { content: '' } }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      )
    }
    return okResponse()
  }
  const result = await requestChatCompletion(config(), [{ role: 'user', content: 'привет' }], 1600)
  assert.match(result, /готово/)
  assert.deepEqual(budgets, [1600, 3200])
})

test('three transient failures surface as a 502', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls += 1
    return failResponse(502)
  }
  await assert.rejects(
    () => requestChatCompletion(config(), [{ role: 'user', content: 'привет' }]),
    (error) => error.statusCode === 502,
  )
  assert.equal(calls, 3)
})
