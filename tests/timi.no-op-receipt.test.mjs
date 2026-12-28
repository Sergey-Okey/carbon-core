import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createApp, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url, { alias: { '~': fileURLToPath(new URL('../', import.meta.url)), '@': fileURLToPath(new URL('../', import.meta.url)) } })

test('explicit mutation with no action or receipt cannot claim success in prose or widgets', async t => {
  const prior = { ...process.env }, realFetch = globalThis.fetch, runtime = globalThis.useRuntimeConfig
  Object.assign(process.env, {
    TIMI_AI_PROVIDER:'polza', TIMI_POLZA_API_KEY:'test-fixture-not-real',
    TIMI_POLZA_CHAT_MODEL:'', AI_NATIVE_TOOLS:'0', AI_RATE_LIMIT_GUEST:'40', DATABASE_DISABLED:'1',
  })
  globalThis.useRuntimeConfig = () => ({databaseUrl:'',runtimeMode:'local',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  t.after(() => {
    globalThis.fetch = realFetch; globalThis.useRuntimeConfig = runtime
    for (const key of Object.keys(process.env)) if (!(key in prior)) delete process.env[key]
    Object.assign(process.env, prior)
  })
  let modelReply
  globalThis.fetch = async (target, options) => {
    assert.equal(new URL(String(target)).origin, 'https://polza.ai')
    const request = JSON.parse(options.body)
    // Reject any unplanned native result call: this is a direct task intent fixture.
    assert.equal(request.tool_choice, undefined)
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(modelReply)}}]})
  }
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts')
  const { resetRateLimits } = await jiti.import('../server/utils/rateLimit.ts')
  const app=createApp()
  app.use('/act',handler)
  const server=createServer(toNodeListener(app))
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>server.close(resolve)))
  const send = async (text, reply) => {
    resetRateLimits()
    modelReply=reply
    const response=await realFetch('http://127.0.0.1:'+server.address().port+'/act',{
      method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({text,presentation:'cof-web-v1'}),
    })
    const body=await response.json()
    assert.equal(response.status,200,JSON.stringify(body))
    return body
  }
  const claimed = {
    message:'✅ **Готово!**\nЗадача уже добавлена в систему.', actions:[],
    widget:{kind:'list',title:'Готово',items:[{label:'Задача создана'}]},
    liveWidget:'stats',
    infoWidgets:[{kind:'progress',title:'Задача создана',items:[{label:'Готово',number:1,total:1}]}],
  }
  const result=await send('Создай задачу купить молоко',claimed)
  assert.match(result.reply.message,/не изменил|не применено/iu)
  assert.doesNotMatch(result.reply.message,/Готово|добавлена/iu)
  assert.deepEqual(result.reply.actions,[])
  assert.equal(result.actionReceipt,undefined)
  assert.equal(result.reply.widget,null)
  assert.equal(result.reply.liveWidget,undefined)
  assert.equal(result.reply.infoWidgets,undefined)
  const clarification=await send('Переименуй задачу отчёт',{...claimed,question:'Какое новое название задачи?'})
  assert.match(clarification.reply.message,/не изменил|не применено/iu)
  assert.equal(clarification.reply.question,'Какое новое название задачи?')
  assert.equal(clarification.reply.infoWidgets,undefined)
  for (const text of ['Обнули аналитику', 'Очисти все задачи', 'Перемести ветку Продажи на доску Бизнес']) {
    const omitted = await send(text, claimed)
    assert.match(omitted.reply.message, /не изменил|не применено/iu)
    assert.doesNotMatch(omitted.reply.message, /Готово|выполнено|добавлена/iu)
    assert.deepEqual(omitted.reply.actions, [])
    assert.equal(omitted.actionReceipt, undefined)
    assert.equal(omitted.reply.infoWidgets, undefined)
  }
  const advice = await send('Можно обнулить аналитику?', {message:'Можно. Для сброса понадобится подтверждение.',actions:[]})
  assert.equal(advice.reply.message, 'Можно. Для сброса понадобится подтверждение.')
  const ordinary=await send('Как правильно создать задачу?',{message:'Открой список задач и нажми кнопку добавления.',actions:[]})
  assert.equal(ordinary.reply.message,'Открой список задач и нажми кнопку добавления.')
})
