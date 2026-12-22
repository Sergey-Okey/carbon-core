import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { classifyTimiIntent, selectTimiConfig } = await jiti.import('../server/utils/timiIntent.ts')
const { parseLifeCommand, normalizeLifeValue, encryptLifeValue, decryptLifeValue, containsPrivateLifeText } = await jiti.import('../server/utils/timiLifeProfile.ts')
const { memoryQuery, relevantPublicContextQuery } = await jiti.import('../server/utils/timiContext.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
const { allowedGuideActions } = await jiti.import('../server/utils/timiGuide.ts')
const { needsActionConfirmation, bulkArchiveActions, prepareConfirmation } = await jiti.import('../server/utils/timiConfirm.ts')
const { executeTimiTool, requestTimiTools } = await jiti.import('../server/utils/timiTools.ts')
const cfg = { model:'deepseek/deepseek-v4.1-flash-1214', transport:'polza', baseUrl:'https://polza.ai/api/v1', apiKey:'fixture-not-real', timeoutMs:1000 }
const scope = { activeBoard:{id:'b',name:'Цель'}, activeBoardOnly:true, tasks:[{id:'a',title:'Проверить спрос',type:'TASK_WEEK',onBoard:true},{id:'other',type:'TASK_WEEK',title:'Чужая задача',onBoard:false}], habits:[{id:'h', title:'Ходить'}], boards:[{id:'b',name:'Цель'}], planning:{partial:false} }
test('Polza: одна модель Flash для команды, сложных целей и уточнений', () => {
  assert.equal(classifyTimiIntent('Создай задачу купить продукты'),'executor')
  assert.equal(classifyTimiIntent('Составь план запуска бизнеса'),'planner')
  assert.equal(classifyTimiIntent('Только на пятницу',[{role:'user',content:'Составь план запуска бизнеса'}]),'planner')
  assert.equal(selectTimiConfig(cfg,'executor',null).model,cfg.model)
  assert.equal(selectTimiConfig(cfg,'planner','другая-модель').model,cfg.model)
  assert.equal(selectTimiConfig(cfg,'planner',null).thinking,true)
  assert.equal(selectTimiConfig(cfg,'planner',null,true).model,cfg.model)
})
test('чувствительные поля требуют точного ввода, шифр не читается другим аккаунтом', () => {
  assert.deepEqual(parseLifeCommand('Согласен на хранение и использование финансовых данных'), {kind:'consent',category:'finances'})
  assert.deepEqual(parseLifeCommand('Запомни: энергия — 4'),{kind:'save',field:'energy',value:'4'})
  assert.equal(parseLifeCommand('Запомни: сон — 6').kind,'invalid')
  assert.equal(normalizeLifeValue('budget','50000 ₽'),'50000 RUB')
  assert.equal(normalizeLifeValue('budget','1234567890123456 ₽'),null)
  const key=Buffer.alloc(32,5)
  const enc=encryptLifeValue(key,'user-a','budget','50000 RUB')
  assert.notEqual(enc,'50000 RUB')
  assert.equal(decryptLifeValue(key,'user-a','budget',enc),'50000 RUB')
  assert.throws(()=>decryptLifeValue(key,'user-b','budget',enc))
  assert.throws(()=>decryptLifeValue(key,'user-a','debt',enc))
})
test('память не индексирует чувствительные данные, внешний запрос только по контексту', () => {
  assert.equal(memoryQuery('Запомни бюджет 50000 рублей'),'')
  assert.ok(memoryQuery('Хочу проверить спрос на приложение'))
  assert.equal(relevantPublicContextQuery('создай задачу',{city:'Казань'}),null)
  assert.match(relevantPublicContextQuery('Погода сегодня',{city:'Казань'},'2026-12-21T08:30'),/Казань.*2026-12-21/)
  assert.equal(relevantPublicContextQuery('Погода в Москве',{city:'Казань'}),null)
  assert.equal(containsPrivateLifeText('pza_test'),true)
})
test('архивирование и массовые изменения ограничены видимым набором и подтверждением', () => {
  assert.deepEqual(bulkArchiveActions(scope).map(x=>x.payload.id),['a'])
  const del={kind:'deleteTasks',payload:{}}
  assert.equal(needsActionConfirmation([del],'удали все задачи'),true)
  assert.deepEqual(prepareConfirmation([del],scope).actions[0].payload.ids,['a'])
  assert.equal(prepareConfirmation([{kind:'deleteTasks',payload:{includeArchived:true}}],scope),null)
  assert.equal(prepareConfirmation([{kind:'deleteBoard',payload:{id:'b'}}],scope),null)
  assert.equal(prepareConfirmation([del],{...scope,readOnly:true}),null)
  assert.equal(prepareConfirmation([del],{...scope,planning:{partial:true}}),null)
  assert.equal(allowedGuideActions('Как архивировать задачу?',[{kind:'archiveTask',payload:{id:'a'}}]).length,0)
  assert.equal(allowedGuideActions('Архивируй задачу',[{kind:'archiveTask',payload:{id:'a'}}]).length,1)
  assert.equal(normalizeReply(JSON.stringify({message:'План',actions:[{kind:'createBoardPlan',payload:{horizon:'month',stages:[{title:'Этап',tasks:['1','2','3','4']}]}}]})).actions[0].payload.stages[0].tasks.length,3)
})
test('неизвестные инструменты и операции без команды не выполняются', async () => {
  const ctx={input:'Как архивировать задачу?',snapshot:scope,lifeProfile:[],memory:[],readOnly:false}
  const call={id:'a',type:'function',function:{name:'archive_task',arguments:'{"task_id":"a"}'}}
  assert.equal((await executeTimiTool(call,ctx)).action,undefined)
  assert.equal((await executeTimiTool(call,{...ctx,input:'Архивируй задачу'})).action.kind,'archiveTask')
  assert.equal((await executeTimiTool({...call,function:{name:'get_life_profile',arguments:'{"user_id":"victim"}'}},ctx)).result.length,0)
})
test('function calling передаёт tool result и не раскрывает reasoning в ответе', async t => {
  const original=globalThis.fetch
  t.after(()=>{globalThis.fetch=original})
  const requests=[]
  globalThis.fetch=async (_url,opts)=>{
    const req=JSON.parse(opts.body); requests.push(req)
    if(requests.length===1)return Response.json({choices:[{finish_reason:'tool_calls',message:{content:null,reasoning_content:'fixture',tool_calls:[{id:'c',type:'function',function:{name:'archive_task',arguments:'{"task_id":"a"}'}}]}}]})
    return Response.json({choices:[{finish_reason:'stop',message:{content:'{"message":"Предложение","question":null,"actions":[]}'}}]})
  }
  const result=await requestTimiTools(cfg,[{role:'user',content:'Архивируй задачу'}],128,{input:'Архивируй задачу',snapshot:scope,lifeProfile:[],memory:[],readOnly:false})
  assert.equal(requests.length,2)
  assert.equal(requests[1].messages.find(x=>x.role==='tool').tool_call_id,'c')
  assert.equal(result.proposals[0].kind,'archiveTask')
  assert.doesNotMatch(result.raw,/fixture/)
})
