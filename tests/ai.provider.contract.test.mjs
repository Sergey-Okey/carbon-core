import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { requestChatCompletion } = await jiti.import('../server/utils/aiProvider.ts')
const { requestTimiTools } = await jiti.import('../server/utils/timiTools.ts')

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

test('a provider content filter/refusal cannot be treated as completed JSON or retried on fallback', async () => {
  for (const choice of [
    {finish_reason:'content_filter',message:{content:'{"message":"done","actions":[]}' }},
    {finish_reason:'stop',message:{content:'{"message":"done","actions":[]}',refusal:'refused'}}
  ]) {
    let calls=0
    globalThis.fetch=async()=>{ calls++; return Response.json({choices:[choice]}) }
    await assert.rejects(() => requestChatCompletion(config({fallback: {...config(), model:'fallback-model'}}), [{role:'user',content:'fixture'}]), error => error.statusCode===422)
    assert.equal(calls,1)
  }
})

test('native tool path rejects provider-filtered/refused actions both before and after the tool proposal', async () => {
  const request = [{role:'user',content:'Архивируй задачу'}]
  const ctx = {input:'Архивируй задачу',snapshot:{activeBoard:{id:'b',name:'Goal'},activeBoardOnly:true,tasks:[{id:'a',title:'Fixture',type:'TASK_WEEK',onBoard:true}]},lifeProfile:[],memory:[],readOnly:false}
  const cfg = config({model:'openai/gpt-6-luna',transport:'polza'})
  const completeTool = {finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:'c',type:'function',function:{name:'archive_task',arguments:'{"task_id":"a"}'}}]}}
  for (const [responses, expectedCalls] of [
    [[{...completeTool,finish_reason:'content_filter'}],1],
    [[{...completeTool,message:{...completeTool.message,refusal:'refused'}}],1],
    [[completeTool,{finish_reason:'content_filter',message:{content:'{"message":"done"}'}}],2],
    [[completeTool,{finish_reason:'stop',message:{content:'{"message":"done"}',refusal:'refused'}}],2],
  ]) {
    let calls=0
    globalThis.fetch=async()=>Response.json({choices:[responses[calls++]]})
    await assert.rejects(()=>requestTimiTools(cfg,request,128,ctx), error=>error.statusCode===422)
    assert.equal(calls,expectedCalls)
  }
})
