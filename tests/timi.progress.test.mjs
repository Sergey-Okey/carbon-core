import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { createApp, toNodeListener, getHeader } from 'h3'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { withTimiProgress, markTimiProgress, readTimiProgress, readTimiProgressState, sanitizeTimiProgress } = await jiti.import('../server/utils/timiProgress.ts')

test('real phases are isolated per actor and request, and disappear on completion', async t => {
  const id = randomUUID()
  const nextId = randomUUID()
  const release = Promise.withResolvers()
  const ready = Promise.withResolvers()
  const app = createApp()
  const actor = event => getHeader(event, 'x-test-account')
  app.use('/start', event => withTimiProgress(event, actor(event), id, async () => {
    markTimiProgress('model')
    ready.resolve()
    await release.promise
    markTimiProgress('search')
    return { ok: true }
  }))
  app.use('/status', event => ({ phase: readTimiProgress(event, actor(event), id), other: readTimiProgress(event, actor(event), nextId) }))
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { release.resolve(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) })
  const base = 'http://127.0.0.1:' + server.address().port
  const options = id => ({ headers: { 'x-test-account': id } })
  const start = fetch(base + '/start', options('alice'))
  await ready.promise
  assert.deepEqual(await (await fetch(base + '/status', options('alice'))).json(), { phase: 'model', other: null })
  assert.deepEqual(await (await fetch(base + '/status', options('bob'))).json(), { phase: null, other: null })
  assert.deepEqual(await (await fetch(base + '/status')).json(), { phase: null, other: null })
  release.resolve()
  assert.equal((await start).status, 200)
  assert.deepEqual(await (await fetch(base + '/status', options('alice'))).json(), { phase: null, other: null })
})

test('model progress labels and icons describe only real current work, are account-scoped and clear at transitions', async t => {
  const id = randomUUID()
  const release = Promise.withResolvers(), sourceReady = Promise.withResolvers(), finish = Promise.withResolvers(), ready = Promise.withResolvers()
  const app = createApp(), actor = event => getHeader(event, 'x-test-account')
  app.use('/start', event => withTimiProgress(event, actor(event), id, async () => {
    markTimiProgress('search', { label: 'Ищу материалы для проекта', icon: 'book' })
    markTimiProgress('search') // search utility confirms the actual phase
    ready.resolve()
    await release.promise
    markTimiProgress('sources')
    sourceReady.resolve()
    await finish.promise
    return { ok: true }
  }))
  app.use('/status', event => readTimiProgressState(event, actor(event), id))
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { release.resolve(); finish.resolve(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) })
  const base = 'http://127.0.0.1:' + server.address().port
  const headers = account => ({ headers: { 'x-test-account': account } })
  const status = async account => (await fetch(base + '/status', headers(account))).json()
  const start = fetch(base + '/start', headers('alice'))
  await ready.promise
  assert.deepEqual(await status('alice'), { phase:'search', label:'Ищу материалы для проекта…', icon:'book' })
  assert.deepEqual(await status('bob'), { phase:null })
  release.resolve(); await sourceReady.promise
  assert.deepEqual(await status('alice'), { phase:'sources' })
  finish.resolve(); await start
  assert.deepEqual(await status('alice'), { phase:null })
  assert.equal(sanitizeTimiProgress('tools', 'Создал задачу', 'check'), undefined)
  assert.equal(sanitizeTimiProgress('search', 'Готовлю новую доску', 'list'), undefined)
  assert.equal(sanitizeTimiProgress('model', 'Анализирую пароль пользователя', 'brain'), undefined)
  assert.equal(sanitizeTimiProgress('plan', 'Составляю план <script>', 'rocket'), undefined)
  assert.equal(sanitizeTimiProgress('search', 'Ищу данные test@example.org', 'search'), undefined)
  assert.deepEqual(sanitizeTimiProgress('plan', 'Распределяю этапы по срокам', 'unknown'), {label:'Распределяю этапы по срокам…'})
  assert.deepEqual(sanitizeTimiProgress('plan', 'Распределяю этапы по срокам', 'check'), {label:'Распределяю этапы по срокам…'})
})

test('existing plan brief supplies model-selected progress while strict result is requested, without extra inference', async t => {
  const { prepareTimiResult } = await jiti.import('../server/utils/aiProvider.ts')
  const { requestTimiResult } = await jiti.import('../server/utils/timiTools.ts')
  const actualFetch = globalThis.fetch
  const id = randomUUID(), ready = Promise.withResolvers(), release = Promise.withResolvers()
  const config = { transport:'polza', baseUrl:'https://polza.ai/api/v1', apiKey:'fixture', model:'openai/gpt-6-luna', timeoutMs:5000 }
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(url, 'https://polza.ai/api/v1/chat/completions')
    const request = JSON.parse(opts.body)
    calls++
    if (calls === 1) {
      assert.match(JSON.stringify(request.messages), /progress_label/)
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({constraints:[],risks:[],priority:'Подготовка',progress_label:'Распределяю этапы по срокам',progress_icon:'calendar'})}}]})
    }
    assert.equal(calls,2)
    assert.equal(request.tool_choice.function.name,'submit_timi_result')
    // Public status metadata must not become part of the final memory or brief.
    assert.doesNotMatch(JSON.stringify(request.messages), /Распределяю этапы по срокам/)
    ready.resolve(); await release.promise
    return Response.json({choices:[{finish_reason:'tool_calls',message:{tool_calls:[{id:'one',type:'function',function:{name:'submit_timi_result',arguments:JSON.stringify({message:'План',question:'',options:[],stages:[{title:'Подготовка',description:'',tasks:['Собрать материалы'],parent:-1}],search:'',write:'none',name:'',branch:''})}}]}}]})
  })
  const app = createApp()
  app.use('/plan', event => withTimiProgress(event,'alice',id,async () => {
    const messages = await prepareTimiResult(config,[{role:'user',content:'Составь учебный план'}],2400,'plan')
    return JSON.parse(await requestTimiResult(config,messages,2400,'plan',false))
  }))
  app.use('/status', event => readTimiProgressState(event,'alice',id))
  const server = createServer(toNodeListener(app))
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
  t.after(() => { release.resolve(); server.closeAllConnections(); return new Promise(resolve => server.close(resolve)) })
  const base='http://127.0.0.1:'+server.address().port
  const result=actualFetch(base+'/plan')
  await Promise.race([ready.promise,result.then(value=>assert.fail('Premature response '+value.status))])
  assert.deepEqual(await (await actualFetch(base+'/status')).json(),{phase:'plan',label:'Распределяю этапы по срокам…',icon:'calendar'})
  release.resolve(); assert.equal((await result).status,200)
  assert.equal(calls,2)
  assert.deepEqual(await (await actualFetch(base+'/status')).json(),{phase:null})
})

test('native search tool uses model status while a real lookup is outstanding, then resets for synthesis', async t => {
  const { requestTimiTools } = await jiti.import('../server/utils/timiTools.ts')
  const actualFetch=globalThis.fetch
  const id=randomUUID(), searchReady=Promise.withResolvers(), searchRelease=Promise.withResolvers(), finalReady=Promise.withResolvers(), finalRelease=Promise.withResolvers()
  const config={transport:'polza',baseUrl:'https://polza.ai/api/v1',apiKey:'fixture',model:'deepseek/deepseek-v4.1-flash-1214',timeoutMs:5000}
  let modelCalls=0, lookups=0
  t.mock.method(globalThis,'fetch',async (url, opts)=>{
    if (url==='https://polza.ai/api/v1/chat/completions') {
      modelCalls++
      const request=JSON.parse(opts.body)
      if(modelCalls===1) {
        const search=request.tools.find(tool=>tool.function.name==='search_images')
        assert.ok(search.function.parameters.required.includes('progress_label'))
        assert.ok(search.function.parameters.properties.progress_icon.enum.includes('map'))
        return Response.json({choices:[{finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:'one',type:'function',function:{name:'search_images',arguments:JSON.stringify({query:'горы',progress_label:'Подбираю изображения гор',progress_icon:'map'})}}]}}]})
      }
      finalReady.resolve(); await finalRelease.promise
      return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({message:'Нашёл иллюстрацию.',actions:[]})}}]})
    }
    assert.match(String(url),/^https:\/\/commons\.wikimedia\.org\/w\/api\.php\?/)
    lookups++; searchReady.resolve(); await searchRelease.promise
    return Response.json({query:{pages:[{ns:6,title:'File:Mountain.jpg',imageinfo:[{mime:'image/jpeg',descriptionurl:'https://commons.wikimedia.org/wiki/File:Mountain.jpg',thumburl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Mountain.jpg/640px-Mountain.jpg'}]}]}})
  })
  const app=createApp()
  app.use('/search',event=>withTimiProgress(event,'alice',id,async()=>requestTimiTools(config,[{role:'user',content:'Найди изображения гор'}],2400,{input:'Найди изображения гор',snapshot:null,lifeProfile:[],memory:[],readOnly:true})))
  app.use('/status',event=>readTimiProgressState(event,'alice',id))
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>{searchRelease.resolve();finalRelease.resolve();server.closeAllConnections();return new Promise(resolve=>server.close(resolve))})
  const base='http://127.0.0.1:'+server.address().port
  const result=actualFetch(base+'/search')
  await Promise.race([searchReady.promise,result.then(value=>assert.fail('Premature response '+value.status))])
  assert.deepEqual(await (await actualFetch(base+'/status')).json(),{phase:'search',label:'Подбираю изображения гор…',icon:'map'})
  searchRelease.resolve();await finalReady.promise
  assert.deepEqual(await (await actualFetch(base+'/status')).json(),{phase:'model'})
  finalRelease.resolve();assert.equal((await result).status,200)
  assert.equal(modelCalls,2);assert.equal(lookups,1)
})
