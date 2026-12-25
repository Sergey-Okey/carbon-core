import assert from 'node:assert/strict'
import test from 'node:test'
import {createJiti} from 'jiti'
const jiti=createJiti(import.meta.url)
const {configureTimiPlanningBudget,withTimiBudget,timiCompletionTokenLimit,timiProviderResponseLimit,timiBudgetSignal,TimiBudgetError,MAX_TIMI_PLAN_COMPLETION_TOKENS,recordTimiTokenUsage}=await jiti.import('../server/utils/timiBudget.ts')
const {requestChatCompletion,requestOnce,prepareTimiResult}=await jiti.import('../server/utils/aiProvider.ts')
const config={baseUrl:'https://mock.provider.test/v1',apiKey:'fixture-only',model:'openai/gpt-6-luna',transport:'polza',timeoutMs:8000,reasoningEffort:'medium'}
const messages=[{role:'user',content:'Составь 30 этапов проекта'}]
function response(content,usage=undefined,finish_reason='stop'){return Response.json({choices:[{finish_reason,message:{content}}],usage})}

test('planning tier expands structured output only inside server-selected request; ordinary limits unchanged',async()=>{
  assert.equal(timiCompletionTokenLimit(99_000),8000)
  assert.equal(timiProviderResponseLimit(),200_000)
  const [planner,ordinary]=await Promise.all([
    withTimiBudget({deadline:Date.now()+5000},async()=>{
      const tier=configureTimiPlanningBudget(30)
      await Promise.resolve()
      assert.equal(tier.answerTokens,MAX_TIMI_PLAN_COMPLETION_TOKENS)
      assert.ok(tier.briefTokens>3200)
      assert.ok(tier.modelTimeoutMs>30_000)
      assert.equal(timiCompletionTokenLimit(99_000),24_576)
      assert.equal(timiProviderResponseLimit(),512_000)
      return tier.answerTokens
    }),
    withTimiBudget({deadline:Date.now()+5000},async()=>{
      await Promise.resolve()
      return timiCompletionTokenLimit(99_000)
    })
  ])
  assert.equal(planner,24_576);assert.equal(ordinary,8000)
  assert.equal(configureTimiPlanningBudget(5).answerTokens,8000)
  assert.equal(configureTimiPlanningBudget(12).answerTokens,16_384)
  assert.equal(configureTimiPlanningBudget(40).answerTokens,24_576)
  assert.equal(timiCompletionTokenLimit(99_000),8000)
})

test('large planner uses raised reasoning and synthesis tokens and accepts complete 30-stage JSON',async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  const requests=[]
  const stages=Array.from({length:30},(_,i)=>({title:'Этап '+i,description:'Проверяемая цель '+i,tasks:['Задача '+i],...(i?{parent:i-1}:{})}))
  const content=JSON.stringify({message:'Дерево',stages})
  globalThis.fetch=async (_url,init)=>{
    requests.push(JSON.parse(init.body))
    return requests.length===1?response(JSON.stringify({constraints:['Срок'],risks:['Ресурсы'],priority:'Сначала подготовка'})):response(content,{total_tokens:9000})
  }
  const raw=await withTimiBudget({deadline:Date.now()+10_000},async()=>{
    const tier=configureTimiPlanningBudget(30)
    const context=await prepareTimiResult(config,messages,tier.briefTokens)
    return requestChatCompletion(config,context,tier.answerTokens)
  })
  assert.equal(JSON.parse(raw).stages.length,30)
  assert.equal(requests.length,2)
  assert.equal(requests[0].max_completion_tokens,6144)
  assert.equal(requests[1].max_completion_tokens,24_576)
  assert.equal(requests[1].reasoning_effort,'medium')
})

test('large planner can read bounded payload larger than ordinary byte cap, but not unbounded bytes',async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  const content='x'.repeat(220_000)
  globalThis.fetch=async()=>response(content)
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000},()=>requestOnce(config,messages,2400)))
  assert.equal(await withTimiBudget({deadline:Date.now()+5000},async()=>{
    configureTimiPlanningBudget(30)
    return requestOnce(config,messages,24_576)
  }),content)
  globalThis.fetch=async()=>response('x'.repeat(530_000))
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000},async()=>{
    configureTimiPlanningBudget()
    return requestOnce(config,messages,24_576)
  }))
})

test('planner budget cannot become infinite through retries or reported usage',async()=>{
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000},async()=>{
    configureTimiPlanningBudget(30)
    timiBudgetSignal(1000,'model',24_576)
    timiBudgetSignal(1000,'model',24_576)
    timiBudgetSignal(1000,'model',24_576)
  }),error=>error instanceof TimiBudgetError&&error.reason==='limit')
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000},async()=>{
    configureTimiPlanningBudget()
    timiBudgetSignal(1000,'model',1000)
    recordTimiTokenUsage({total_tokens:240_000})
    timiBudgetSignal(1000,'model',1000)
  }),error=>error instanceof TimiBudgetError&&error.reason==='limit')
})

test('cap reached on truncated answer does not repeat the same expensive request',async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  let calls=0
  globalThis.fetch=async()=>{calls++;return response('partial',undefined,'length')}
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000},async()=>{
    const tier=configureTimiPlanningBudget(30)
    return requestChatCompletion(config,messages,tier.answerTokens)
  }),error=>error.emptyResponse===true)
  assert.equal(calls,1)
})

test('oversized planning budget does not extend an existing deadline or ignore disconnect',async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  const controller=new AbortController()
  let calls=0
  globalThis.fetch=async()=>{calls++;await new Promise(r=>setTimeout(r,200));return response('late')}
  const abortTimer=setTimeout(()=>controller.abort(),30)
  t.after(()=>clearTimeout(abortTimer))
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000,signal:controller.signal},async()=>{
    const tier=configureTimiPlanningBudget(30)
    return requestChatCompletion(config,messages,tier.answerTokens)
  }),error=>error.reason==='cancelled')
  assert.equal(calls,1)
})

test('provider rejects oversized/unsupported parameters without retrying same request or fallback',async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  let calls=0
  globalThis.fetch=async()=>{calls++;return Response.json({error:'private-provider-payload'},{status:400})}
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000}, async()=>{
    const tier=configureTimiPlanningBudget(40)
    return requestChatCompletion({...config,fallback:{...config,model:'fallback'}},messages,tier.answerTokens)
  }),error=>error.statusCode===422&&!error.message.includes('private-provider-payload'))
  assert.equal(calls,1)
})
