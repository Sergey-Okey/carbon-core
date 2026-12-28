import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { normalizeReply, requestsTimiCode } = await jiti.import('../server/utils/aiProtocol.ts')
const fence = String.fromCharCode(96).repeat(3)
const code = fence + 'js\n  const columns = ["TASK_DAY", "HABIT"];\n  console.log(2 +  2);\n\n\n' + fence
const answer = (message) => JSON.stringify({ message, actions: [] })
test('requested examples preserve literal fenced code; ordinary technical envelopes are not shown', () => {
  const full = 'Вот пример JavaScript:\n\n' + code + '\n\nОбычная задача (TASK_DAY).'
  assert.equal(normalizeReply(answer(full), true).message, 'Вот пример JavaScript:\n\n' + code + '\n\nОбычная задача.')
  assert.doesNotMatch(normalizeReply(answer(full)).message, /console.log|HABIT|TASK_DAY/)
  assert.equal(normalizeReply(answer(fence + 'json\n{"message":"proposal","actions":[]}\n' + fence), true), null)
  assert.equal(normalizeReply(answer(fence + 'json\n{"name":"example"}\n' + fence), true).message, fence + 'json\n{"name":"example"}\n' + fence)
  assert.equal(normalizeReply(answer(fence + 'js\nconst incomplete = 1;'), true), null)
  assert.equal(requestsTimiCode('Напиши код на Python'), true)
  assert.equal(requestsTimiCode('Приведи пример JSON'), true)
  assert.equal(requestsTimiCode('Покажи статистику'), false)
  assert.equal(requestsTimiCode('Покажи код подтверждения'), false)
})
test('actual Timi action handler delivers a requested code-only answer without repair or actions', async t => {
  const oldFetch = globalThis.fetch, oldRuntime = globalThis.useRuntimeConfig, oldEnv = { ...process.env }
  Object.assign(process.env, { TIMI_AI_PROVIDER:'polza', TIMI_POLZA_API_KEY:'test-fixture-not-real', TIMI_POLZA_CHAT_MODEL:'', AI_NATIVE_TOOLS:'0', AI_RATE_LIMIT_GUEST:'40', DATABASE_DISABLED:'1' })
  globalThis.useRuntimeConfig = () => ({databaseUrl:'',runtimeMode:'local',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  let calls = 0
  globalThis.fetch = async (target, options) => {
    assert.equal(new URL(String(target)).origin, 'https://polza.ai')
    const request = JSON.parse(options.body)
    assert.equal(request.tool_choice, undefined)
    calls++
    return Response.json({choices:[{finish_reason:'stop',message:{content:answer(code)}}]})
  }
  t.after(() => {
    globalThis.fetch=oldFetch;globalThis.useRuntimeConfig=oldRuntime
    for (const key of Object.keys(process.env)) if (!(key in oldEnv)) delete process.env[key]
    Object.assign(process.env, oldEnv)
  })
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts')
  const app=createApp()
  app.use('/act',handler)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const response=await oldFetch('http://127.0.0.1:'+server.address().port+'/act',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'Напиши код JavaScript',presentation:'cof-web-v1'}),
  })
  const body=await response.json()
  assert.equal(response.status,200,JSON.stringify(body))
  assert.equal(body.reply.message,code)
  assert.deepEqual(body.reply.actions,[])
  assert.equal(body.actionReceipt,undefined)
  assert.equal(calls,1)
})
