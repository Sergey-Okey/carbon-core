import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createApp, toNodeListener } from 'h3'
import pg from 'pg'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })
const { timiWebMode, publicSearchQuery, safeSourceUrl, parseCommonsImages, keepVerifiedLinks, formatTimiAnswerLinks, wantsTimiInlineLinks, sourceLinks, parseNewsRss, parseWikipediaImages, collectTimiSearch } = await jiti.import('../server/utils/aiSearch.ts')

test('public search recognizes factual inflections, blocks private context, and validates links', () => {
  for (const input of ['Погода в Москве', 'Новости сегодня', 'Актуальная цена подписки', 'Кто президент Франции?', 'экономика России на неделю', 'Кто такой Джон Сноу?', 'Найди название совы']) assert.equal(timiWebMode(input), 'web', input)
  assert.equal(timiWebMode('Покажи фото совы'), 'images')
  assert.equal(publicSearchQuery('Найди фото совы в интернете', true), 'совы')
  for (const input of ['Найди мою задачу', 'Найди фото моей семьи', 'Какая у тебя модель?', 'Найди мой профиль', 'Поищи пароль fixture', 'Найди fixture@example.test']) {
    assert.equal(timiWebMode(input), null, input)
    assert.equal(publicSearchQuery(input), null, input)
  }
  for (const url of ['http://example.test/a','https://127.0.0.1/a','https://user:pass@example.test/a','https://example.test:444/a','https://example.test/a?token=fixture','javascript:alert(1)']) assert.equal(safeSourceUrl(url), null, url)
  const sources = sourceLinks([{title:'Источник',url:'https://public.example.test/a',snippet:'Данные'}], [])
  assert.deepEqual(sources, [{title:'Источник',url:'https://public.example.test/a'}])
  assert.equal(keepVerifiedLinks('[Ссылка](https://public.example.test/a) и [выдумка](https://bad.example.test/guess)', sources), '[Ссылка](https://public.example.test/a) и выдумка')
  assert.equal(keepVerifiedLinks('[твоя ссылка](https://public.example.test/a)', [], 'Повтори https://public.example.test/a'), 'твоя ссылка: https://public.example.test/a')
  assert.equal(wantsTimiInlineLinks('Найди информацию про источники энергии'), false)
  assert.equal(wantsTimiInlineLinks('Дай официальную ссылку'), true)
  assert.equal(wantsTimiInlineLinks('Проверь сайт, но без ссылок'), false)
  assert.equal(formatTimiAnswerLinks('Подтверждённое описание.\n\n## Источники\n- [Ссылка](https://public.example.test/a)', sources, 'Что это такое?'), 'Подтверждённое описание.')
  assert.equal(formatTimiAnswerLinks('Вот подходящий сайт.', sources, 'Дай официальную ссылку'), 'Вот подходящий сайт.\n\n[Источник](https://public.example.test/a)')
  assert.equal(parseCommonsImages({query:{pages:[{ns:6,title:'File:fake.png',imageinfo:[{mime:'image/png',descriptionurl:'https://commons.wikimedia.org/wiki/File:fake.png',thumburl:'https://bad.example.test/fake.png'}]}]}}).length,0)
})

test('Timi searches before the model and returns exact sources; Commons image URLs stay links', async t => {
  const prior = { ...process.env }
  const realFetch = globalThis.fetch
  const runtime = globalThis.useRuntimeConfig
  Object.assign(process.env, {
    TIMI_AI_PROVIDER:'polza', TIMI_POLZA_API_KEY:'test-fixture-polza', TIMI_POLZA_CHAT_MODEL:'',
    AI_NATIVE_TOOLS:'0', AI_RATE_LIMIT_GUEST:'40', DATABASE_DISABLED:'1',
  })
  globalThis.useRuntimeConfig = () => ({databaseUrl:'',runtimeMode:'local',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  t.after(() => {
    globalThis.fetch=realFetch
    globalThis.useRuntimeConfig=runtime
    for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key]
    Object.assign(process.env,prior)
  })
  let mode = 'web'
  const calls = []
  globalThis.fetch = async (target, options) => {
    const url = new URL(String(target))
    calls.push(url.hostname)
    if (['fail','stable'].includes(mode) && url.hostname !== 'polza.ai') return new Response('', {status:503})
    if (url.hostname === 'html.duckduckgo.com') {
      assert.equal(mode, 'web')
      const q = new URLSearchParams(options.body).get('q')
      assert.equal(q, 'Кто такой Тестовый Факт?')
      return new Response('<a class="result__a" href="https://public.example.test/fact">Тестовый источник</a><a class="result__snippet">Подтверждённое описание.</a>',{status:200})
    }
    if (url.hostname === 'commons.wikimedia.org') {
      assert.equal(mode,'images')
      assert.equal(url.searchParams.get('gsrsearch'),'совы')
      return Response.json({query:{pages:[{ns:6,title:'File:Fixture owl.jpg',imageinfo:[{mime:'image/jpeg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Fixture_owl.jpg',thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/Fixture_owl.jpg/640px-Fixture_owl.jpg'}]}]}})
    }
    assert.equal(url.origin,'https://polza.ai')
    const payload = JSON.parse(options.body)
    assert.equal(payload.model,'openai/gpt-6-luna')
    const context = JSON.stringify(payload.messages)
    assert.match(context, /Проверенная техническая информация/)
    if (mode === 'web') {
      assert.match(context,/public\.example\.test\/fact/)
      return Response.json({choices:[{message:{content:JSON.stringify({message:'Подтверждённое описание: [источник](https://public.example.test/fact) и [выдумка](https://bad.example.test/guess)'})}}]})
    }
    if (mode === 'local') {
      assert.match(context,/Какие задачи на сегодня/iu)
      return Response.json({choices:[{message:{content:JSON.stringify({message:'Начни с ближайшей задачи на доске.',actions:[]})}}]})
    }
    if (mode === 'stable') {
      assert.match(context,/ничего не дал/)
      return Response.json({choices:[{message:{content:JSON.stringify({message:'По общим сведениям это понятие относится к истории.'})}}]})
    }
    assert.match(context,/commons\.wikimedia\.org/)
    return Response.json({choices:[{message:{content:JSON.stringify({message:'Нашёл файл. ![Ложное фото](https://bad.example.test/fake.jpg)'})}}]})
  }
  const { default: handler } = await jiti.import('../server/api/ai/act.post.ts')
  const app = createApp()
  app.use('/act',handler)
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/act'
  const send = async text => realFetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text, history:[{role:'user',text:'Скрытая история fixture-приватная'}]})})
  const first = await send('Кто такой Тестовый Факт?')
  assert.equal(first.status,200)
  const body = await first.json()
  assert.deepEqual(calls,['html.duckduckgo.com','polza.ai'])
  assert.deepEqual(body.sources,[{title:'Тестовый источник',url:'https://public.example.test/fact'}])
  assert.equal(body.searched,'Кто такой Тестовый Факт?')
  assert.doesNotMatch(body.reply.message,/bad\.example/)
  assert.doesNotMatch(body.reply.message,/public\.example/)
  mode='images'
  const second=await send('Найди фото совы в интернете')
  assert.equal(second.status,200)
  const image=await second.json()
  assert.deepEqual(calls.slice(2),['commons.wikimedia.org','polza.ai'])
  assert.equal(image.sources[0].url,'https://commons.wikimedia.org/wiki/File:Fixture_owl.jpg')
  assert.match(image.sources[0].imageUrl,/upload\.wikimedia\.org/)
  assert.doesNotMatch(image.reply.message,/fake\.jpg/)
  assert.match(image.reply.message,/\[Открыть изображение[^\]]*\]\(https:\/\/upload\.wikimedia\.org\//)
  mode='fail'
  const failed = await send('Новости сегодня')
  assert.equal(failed.status,502)
  assert.equal((await failed.json()).data.code,'TIMI_SEARCH_UNAVAILABLE')
  assert.deepEqual(calls.slice(4),['www.bing.com','news.google.com','html.duckduckgo.com','www.bing.com'])
  mode='stable'
  const stable = await send('Кто такой Другой Тестовый Факт?')
  assert.equal(stable.status,200)
  const caution=await stable.json()
  assert.equal(caution.searched,null)
  assert.deepEqual(caution.sources,[])
  assert.match(caution.reply.message,/Не удалось проверить источник/)
  const { resetRateLimits } = await jiti.import('../server/utils/rateLimit.ts')
  resetRateLimits()
  mode='local'
  const before=calls.length
  const local=await send('Какие задачи на сегодня?')
  assert.equal(local.status,200)
  const localBody=await local.json()
  assert.equal(localBody.reply.message,'Начни с ближайшей задачи на доске.')
  assert.equal(localBody.searched,null)
  assert.deepEqual(localBody.sources,[])
  assert.deepEqual(calls.slice(before),['polza.ai'])
})
test('actual history repository round-trips the sources next to the correct assistant response', async t => {
  const prior = globalThis.useRuntimeConfig
  const query = pg.Pool.prototype.query
  const { resetDatabasePool } = await jiti.import('../server/utils/database.ts')
  const { appendExchange, loadMessages } = await jiti.import('../server/utils/aiMemory.ts')
  globalThis.useRuntimeConfig = () => ({databaseUrl:'postgresql://test:test@127.0.0.1:1/test',runtimeMode:'production'})
  const rows = []
  pg.Pool.prototype.query = async function (sql, params = []) {
    const statement = sql.replace(/\s+/g,' ')
    if (statement.includes('WITH owned AS')) {
      const [chat,owner,,activeOwner,userId,userText,assistantId,assistantText,widget]=params
      assert.equal(activeOwner,owner)
      if (rows.some(row=>row.chat===chat&&row.owner!==owner)) return {rows:[{persisted_count:0}]}
      rows.push({id:userId,owner,chat,role:'user',text:userText,widget:null,created_at:new Date().toISOString()})
      rows.push({id:assistantId,owner,chat,role:'assistant',text:assistantText,widget:widget?JSON.parse(widget):null,created_at:new Date().toISOString()})
      return {rows:[{persisted_count:2}]}
    }
    if (statement.includes('FROM cof_ai_messages') && statement.includes('SELECT role')) return {rows:rows.filter(row=>row.owner===params[0]&&row.chat===params[1]).reverse()}
    return {rows:[]}
  }
  t.after(() => { pg.Pool.prototype.query=query; globalThis.useRuntimeConfig=prior; resetDatabasePool() })
  const sources=[{title:'Проверенный файл',url:'https://commons.wikimedia.org/wiki/File:Fixture.jpg',imageUrl:'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/Fixture.jpg/640px-Fixture.jpg'}]
  assert.equal(await appendExchange('owner','chat','Найди фото','Ответ с фото',{type:'checklist'},{query:'фото совы',sources,block:'не сохраняется'}),true)
  assert.equal(await appendExchange('owner','chat','Другой вопрос','Ответ без поиска'),true)
  const messages=await loadMessages('owner','chat')
  assert.equal(messages.length,4)
  assert.deepEqual(messages[1].sources,sources)
  assert.equal(messages[1].searched,'фото совы')
  assert.deepEqual(messages[1].widget,{type:'checklist'})
  assert.equal(messages[3].sources,undefined)
  assert.equal(messages[3].searched,undefined)
  assert.deepEqual(await loadMessages('other','chat'),[])
})
test('dated news uses real RSS URLs and Wikipedia PageImages is a narrow fallback when Commons is busy', async t => {
  const now=Date.now()
  const date=new Date(now - 86400000).toUTCString()
  const oldDate=new Date(now - 20*86400000).toUTCString()
  const rss = '<rss><channel><item><title>Fixture economy news</title><link>http://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fnews.example.test%2Feconomics&amp;ref=fixture</link><pubDate>'+date+'</pubDate><description>Published information</description><source>Fixture publisher</source></item><item><title>stale</title><link>https://old.example.test/news</link><pubDate>'+oldDate+'</pubDate></item></channel></rss>'
  assert.deepEqual(parseNewsRss(rss,now).map(row=>row.url),['https://news.example.test/economics'])
  assert.match(parseNewsRss(rss,now)[0].snippet,/Дата публикации:.*Издание: Fixture publisher/)
  const wiki={query:{pages:[{ns:0,title:'Fixture moon article',fullurl:'https://ru.wikipedia.org/wiki/Fixture',thumbnail:{source:'https://upload.wikimedia.org/wikipedia/commons/fixture.jpg'}}]}}
  assert.deepEqual(parseWikipediaImages(wiki),[{title:'Fixture moon article',url:'https://ru.wikipedia.org/wiki/Fixture',imageUrl:'https://upload.wikimedia.org/wikipedia/commons/fixture.jpg'}])
  const calls=[]
  const real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  globalThis.fetch=async (target,options)=>{
    const url=new URL(String(target))
    calls.push(url.hostname+url.pathname)
    if(url.hostname==='www.bing.com' && url.pathname==='/news/search'){
      assert.equal(url.searchParams.get('q'),'экономика России на неделю')
      return new Response(rss)
    }
    if(url.hostname==='commons.wikimedia.org') return Response.json({error:{code:'cirrussearch-too-busy-error'}})
    if(url.hostname==='ru.wikipedia.org'){
      assert.equal(url.searchParams.get('prop'),'pageimages|info')
      assert.equal(url.searchParams.get('pilicense'),'free')
      return Response.json(wiki)
    }
    throw new Error('Unexpected public request')
  }
  const news=await collectTimiSearch('экономика России на неделю')
  assert.deepEqual(news.sources.map(row=>row.url),['https://news.example.test/economics'])
  assert.match(news.block,/Дата публикации:/)
  const images=await collectTimiSearch('Луна','images')
  assert.deepEqual(images.sources,parseWikipediaImages(wiki))
  assert.deepEqual(calls,['www.bing.com/news/search','commons.wikimedia.org/w/api.php','ru.wikipedia.org/w/api.php'])
})
