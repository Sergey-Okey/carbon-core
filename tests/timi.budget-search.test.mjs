import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { withTimiBudget, timiBudgetSignal, awaitTimiSignal, recordTimiTokenUsage, TimiBudgetError } = await jiti.import('../server/utils/timiBudget.ts')
const { requestChatCompletion } = await jiti.import('../server/utils/aiProvider.ts')
const { timiWebMode, requiresTimiWebSearch, isTimiCurrentQuestion, publicSearchQuery, refinedPublicSearchQuery, collectTimiSearch, hasTimiCurrentEvidence } = await jiti.import('../server/utils/aiSearch.ts')

const config = { baseUrl:'https://mock.provider.test/v1', apiKey:'fixture', model:'fixture',timeoutMs:8000, fallback:{baseUrl:'https://fallback.provider.test/v1',apiKey:'fixture',model:'fallback',timeoutMs:8000} }
const messages = [{role:'user', content:'PRIVATE_FIXTURE'}]

test('public population and age questions require current evidence; private context and workspace commands do not search', () => {
  for (const q of ['Сколько жителей Москвы сейчас?', 'Сколько лет Роберту Дауни младшему?', 'How old is Robert Downey Jr?', 'Погода в Москве']) {
    assert.equal(timiWebMode(q),'web',q)
    assert.equal(requiresTimiWebSearch(q),true,q)
    assert.equal(isTimiCurrentQuestion(q),true,q)
  }
  for(const q of ['Что делать сейчас?', 'Сколько мне лет?', 'Найди мой домашний адрес', 'Найди fixture@example.test', 'Создай задачу купить молоко', 'Найди фото моей семьи']) {
    assert.equal(timiWebMode(q),null,q)
    assert.equal(requiresTimiWebSearch(q),false,q)
  }
  assert.equal(timiWebMode('Покажи видео гор'),'videos')
  assert.equal(timiWebMode('Покажи фото гор'),'images')
  assert.equal(refinedPublicSearchQuery('Найди погоду в Москве', 'Москва PRIVATE_FIXTURE'),publicSearchQuery('Найди погоду в Москве'))
})

test('absolute request deadline stops model retry and fallback, with ignored late result discarded', async t => {
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  let calls=0
  globalThis.fetch=async (_url, init)=>{
    calls++
    assert.ok(init.signal)
    await new Promise(resolve=>setTimeout(resolve,300))
    return Response.json({choices:[{message:{content:'late'}}]})
  }
  const start=Date.now()
  await assert.rejects(withTimiBudget({deadline:start+80},()=>requestChatCompletion(config,messages)),error=>error instanceof TimiBudgetError && error.reason==='deadline')
  assert.equal(calls,1)
  assert.ok(Date.now()-start < 250, 'must stop before late response')
})

test('external cancellation interrupts model retry delay before another call', async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  let calls=0
  globalThis.fetch=async ()=>{calls++;return new Response('',{status:502})}
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),30)
  t.after(()=>clearTimeout(timer))
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000, signal:controller.signal},()=>requestChatCompletion(config,messages)),error=>error instanceof TimiBudgetError && error.reason==='cancelled')
  assert.equal(calls,1)
})

test('nested helpers cannot reset the original budget and exhausted model calls are rejected', async()=>{
  await assert.rejects(withTimiBudget({deadline:Date.now()+5000}, async()=>{
    for(let i=0;i<6;i++) timiBudgetSignal(1000,'model',1000)
    await withTimiBudget({deadline:Date.now()+80000}, async()=>timiBudgetSignal(1000,'model',1000))
  }),error=>error instanceof TimiBudgetError && error.reason==='limit')
  await assert.rejects(withTimiBudget({deadline:Date.now()+30},async()=>{
    const signal=timiBudgetSignal(5000,'dns')
    return awaitTimiSignal(signal,()=>new Promise(resolve=>setTimeout(()=>resolve('late DNS'),120)))
  }),error=>error?.name==='TimeoutError' || error instanceof TimiBudgetError)
})

test('undated result is not proof of freshness, dated RSS distinct from opened pages', async t=>{
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  globalThis.fetch=async target=>{
    const url=new URL(String(target))
    if(url.hostname==='www.bing.com' && url.pathname.includes('/news/')) return new Response('<rss><channel><item><title>Fixture news</title><link>https://news.example.test/today</link><pubDate>'+new Date().toUTCString()+'</pubDate><description>Published fixture</description></item></channel></rss>')
    if(url.hostname==='html.duckduckgo.com') return new Response('<a class="result__a" href="https://public.example.test/count">Fixture data</a><a class="result__snippet">Undated fixture</a>')
    throw Error('unexpected network call')
  }
  const current=await withTimiBudget({deadline:Date.now()+5000},()=>collectTimiSearch('Сколько жителей Москвы сейчас?'))
  assert.equal(current.quality,'snippet')
  assert.equal(hasTimiCurrentEvidence(current),false)
  assert.match(current.block,/страница не подтверждена/)
  const news=await withTimiBudget({deadline:Date.now()+5000},()=>collectTimiSearch('Новости экономического региона сегодня'))
  assert.equal(news.quality,'dated-snippet')
  assert.equal(hasTimiCurrentEvidence(news),true)
  assert.match(news.block,/страница не подтверждена/)
  assert.match(news.block,/опубликовано/)
})

test('budget telemetry contains counters only, no prompt or credential', async t=>{
  const old=process.env.TIMI_BUDGET_TELEMETRY
  const info=console.info
  const rows=[]
  t.after(()=>{console.info=info; if(old===undefined)delete process.env.TIMI_BUDGET_TELEMETRY;else process.env.TIMI_BUDGET_TELEMETRY=old})
  process.env.TIMI_BUDGET_TELEMETRY='1'
  console.info=(...args)=>rows.push(args)
  await withTimiBudget({deadline:Date.now()+5000}, async()=>{
    timiBudgetSignal(500,'model',1000)
    recordTimiTokenUsage({total_tokens:77,other:'PRIVATE_FIXTURE'})
    return 'PRIVATE_FIXTURE'
  })
  assert.equal(rows.length,1)
  assert.equal(rows[0][1].actualTokens,77)
  assert.equal(rows[0][1].requestedTokens,1000)
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE_FIXTURE/)
})

test('native search tool cannot turn a private planning request into public search', async t=>{
  const { TIMI_TOOLS, executeTimiTool } = await jiti.import('../server/utils/timiTools.ts')
  const names = TIMI_TOOLS.map(row=>row.function.name)
  assert.equal(new Set(names).size, names.length)
  for(const name of ['delete_tasks','restore_task','update_branch','move_branch_to_board','archive_task','advance_plan','decompose_goal']) assert.ok(names.includes(name),name)
  const prior=globalThis.fetch
  t.after(()=>globalThis.fetch=prior)
  let calls=0
  globalThis.fetch=async()=>{calls++;throw Error('must never perform a search')}
  const result=await executeTimiTool({id:'fixture',type:'function',function:{name:'search_web',arguments:JSON.stringify({query:'public topic',progress_label:'Ищу данные',progress_icon:'search'})}},{input:'Создай задачу купить молоко',snapshot:null,lifeProfile:['SECRET'],memory:['SECRET'],readOnly:false})
  assert.equal(calls,0)
  assert.equal(result.search,undefined)
})

test('short implicit workspace questions never become public search, explicit public subjects still do', () => {
  for (const q of ['Какие задачи на сегодня?', 'Какие привычки сегодня?', 'Какие события завтра?', 'Что сделать сегодня первым?', 'Что сегодня сделать?', 'Тими, сколько просроченных задач?', 'Что просрочено?']) {
    assert.equal(timiWebMode(q),null,q)
    assert.equal(requiresTimiWebSearch(q),false,q)
    assert.equal(publicSearchQuery(q),null,q)
    assert.equal(refinedPublicSearchQuery(q,'задачи сегодня'),null,q)
  }
  for (const q of ['Какие новости сегодня?', 'Какие задачи сегодня решает NASA?', 'Какие события завтра в Москве?', 'Погода в Москве']) {
    assert.equal(timiWebMode(q),'web',q)
    assert.equal(requiresTimiWebSearch(q),true,q)
    assert.ok(publicSearchQuery(q),q)
  }
  assert.equal(timiWebMode('Погода у меня сегодня?'),'web')
  assert.equal(publicSearchQuery('Погода у меня сегодня?'),null)
})
