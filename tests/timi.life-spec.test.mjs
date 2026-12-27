import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
const jiti = createJiti(import.meta.url)
const { classifyTimiIntent, selectTimiConfig, timiResultKind } = await jiti.import('../server/utils/timiIntent.ts')
const { parseTimiResult } = await jiti.import('../server/utils/timiResult.ts')
const { parseLifeCommand, normalizeLifeValue, encryptLifeValue, decryptLifeValue, containsPrivateLifeText } = await jiti.import('../server/utils/timiLifeProfile.ts')
const { memoryQuery, relevantPublicContextQuery, readPublicContext } = await jiti.import('../server/utils/timiContext.ts')
const { timiWebMode, publicSearchQuery, requiresTimiWebSearch } = await jiti.import('../server/utils/aiSearch.ts')
const { normalizeReply } = await jiti.import('../server/utils/aiProtocol.ts')
const { allowedGuideActions } = await jiti.import('../server/utils/timiGuide.ts')
const { needsActionConfirmation, bulkArchiveActions, prepareConfirmation } = await jiti.import('../server/utils/timiConfirm.ts')
const { executeTimiTool, requestTimiTools } = await jiti.import('../server/utils/timiTools.ts')
const { authorizeWorkspaceActions } = await jiti.import('../server/utils/timiWorkspaceActions.ts')
const cfg = { model:'deepseek/deepseek-v4.1-flash-1214', transport:'polza', baseUrl:'https://polza.ai/api/v1', apiKey:'fixture-not-real', timeoutMs:1000 }
const scope = { activeBoard:{id:'b',name:'Цель'}, activeBoardOnly:true, tasks:[{id:'a',title:'Проверить спрос',type:'TASK_WEEK',onBoard:true},{id:'other',type:'TASK_WEEK',title:'Чужая задача',onBoard:false}], habits:[{id:'h', title:'Ходить'}], boards:[{id:'b',name:'Цель'}], planning:{partial:false} }
test('Polza: Flash для команд, Luna для диалога, целей и их уточнений', t => {
  const previous = process.env.TIMI_POLZA_CHAT_MODEL
  t.after(() => {
    if (previous === undefined) delete process.env.TIMI_POLZA_CHAT_MODEL
    else process.env.TIMI_POLZA_CHAT_MODEL = previous
  })
  delete process.env.TIMI_POLZA_CHAT_MODEL
  assert.equal(classifyTimiIntent('Создай задачу купить продукты'),'executor')
  assert.equal(classifyTimiIntent('Составь план запуска бизнеса'),'planner')
  assert.equal(classifyTimiIntent('Только на пятницу',[{role:'user',content:'Составь план запуска бизнеса'}]),'planner')
  assert.equal(selectTimiConfig(cfg,'executor',null).model,cfg.model)
  assert.equal(selectTimiConfig(cfg,'planner','другая-модель').model,'openai/gpt-6-luna')
  assert.equal(selectTimiConfig(cfg,'planner',null).thinking,true)
  assert.equal(selectTimiConfig(cfg,'planner',null,true).model,'openai/gpt-6-luna')
  assert.equal(selectTimiConfig(cfg,'coach',null).model,'openai/gpt-6-luna')
  process.env.TIMI_POLZA_CHAT_MODEL = 'deepseek/deepseek-v4-pro'
  assert.equal(selectTimiConfig(cfg,'planner',null).model,'openai/gpt-6-luna')
  process.env.TIMI_POLZA_CHAT_MODEL = cfg.model
  assert.equal(selectTimiConfig(cfg,'planner',null).model,cfg.model)
  const direct = {...cfg,transport:'deepseek',model:'deepseek-flash',baseUrl:'https://api.deepseek.com'}
  assert.equal(selectTimiConfig(direct,'planner','deepseek-v4-pro').model,direct.model)
})
test('результат по текущей теме, контекст меняется после нового вопроса', () => {
  for (const [kind, requests] of Object.entries({
    plan: ['Хочу открыть кухню во дворе', 'Разбери цель', 'Составь план', 'Составь палн на неделю', 'Хачу начать бегать'],
    options: ['Сравни две стратегии', 'Дай варианты', 'Какие есть альтернативы?', 'Как выбрать блюдо для теста кухни?'],
    stages: ['Добавь этап с задачами', 'Разбей цель на этапы'],
  })) {
    for (const input of requests) {
      assert.equal(timiResultKind(input),kind,input)
      assert.equal(classifyTimiIntent(input),'planner',input)
    }
  }
  for (const input of ['Хочу спать', 'Хочу просто выговориться', 'Я не хочу ничего планировать', 'Почему мой план не сработал?',
    'Какой у меня план на сегодня?', 'Создай задачу составить план', 'Напомни сравнить варианты']) {
    assert.equal(timiResultKind(input),null,input)
  }
  const history = [{role:'user',content:'Составь план запуска бизнеса'}]
  assert.equal(timiResultKind('Бюджет 5000',history),'plan')
  history.push({role:'user',content:'Какая погода в Москве?'})
  assert.equal(timiResultKind('А если завтра?',history),null)
  assert.equal(timiResultKind('Вернёмся к бизнесу',history),'plan')
  const previousGoal = [{role:'user', content:'Составь план открытия кофейни'}]
  for (const input of [
    'Ты мне скажи', 'Скажи сам', 'Теперь расскажи, как зовут сову в мультфильме',
    'Давай поговорим о совах', 'Давай найди, кто озвучивает персонажа',
    'А кто такой Тими?', 'Как называется план подписки?', 'Как работает план развития?',
    'Что значит стратегия?', 'Я сейчас на этапе подготовки', 'Хочу написать письмо клиенту',
    'Напомни, как работает подписка', 'Теперь скажи мне название модели',
  ]) {
    assert.equal(timiResultKind(input, previousGoal), null, input)
    assert.equal(classifyTimiIntent(input, previousGoal), 'coach', input)
  }
  assert.equal(timiResultKind('План на завтра', previousGoal),'plan')
  assert.equal(timiResultKind('Бюджет 5000', previousGoal),'plan')
  assert.equal(timiResultKind('А если без рекламы?', previousGoal),'plan')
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
  assert.deepEqual(prepareConfirmation([del],scope).actions[0].payload,{id:'a',boardId:'b'})
  assert.deepEqual(prepareConfirmation([{kind:'deleteTasks',payload:{includeArchived:true}}],scope).actions[0].payload,{id:'a',boardId:'b'})
  assert.equal(prepareConfirmation([{kind:'deleteBoard',payload:{id:'b'}}],scope),null)
  assert.equal(prepareConfirmation([del],{...scope,readOnly:true}),null)
  assert.equal(prepareConfirmation([del],{...scope,planning:{partial:true}}),null)
  assert.equal(allowedGuideActions('Как архивировать задачу?',[{kind:'archiveTask',payload:{id:'a'}}]).length,0)
  assert.equal(allowedGuideActions('Архивируй задачу',[{kind:'archiveTask',payload:{id:'a'}}]).length,1)
  assert.equal(normalizeReply(JSON.stringify({message:'План',actions:[{kind:'createBoardPlan',payload:{horizon:'month',stages:[{title:'Этап',tasks:['1','2','3','4']}]}}]})),null)
})
test('неизвестные инструменты и операции без команды не выполняются', async () => {
  const ctx={input:'Как архивировать задачу?',snapshot:scope,lifeProfile:[],memory:[],readOnly:false}
  const call={id:'a',type:'function',function:{name:'archive_task',arguments:'{"task_id":"a"}'}}
  assert.equal((await executeTimiTool(call,ctx)).action,undefined)
  assert.equal((await executeTimiTool(call,{...ctx,input:'Архивируй задачу'})).action.kind,'archiveTask')
  assert.equal((await executeTimiTool({...call,function:{name:'get_life_profile',arguments:'{"user_id":"victim"}'}},ctx)).result.length,0)
})

test('явная декомпозиция цели может записать план на активную доску без слова «доска»', async () => {
  const call = {
    id: 'plan',
    type: 'function',
    function: {
      name: 'decompose_goal',
      arguments: JSON.stringify({
        goal_text: 'Запустить небольшой бизнес',
        horizon: 'month',
        stages: [{ title: 'Проверить спрос', tasks: ['Провести пять интервью'] }],
      }),
    },
  }
  const ctx = { input: 'Составь план запуска бизнеса', snapshot: scope, lifeProfile: [], memory: [], readOnly: false }
  const proposed = await executeTimiTool(call, ctx)
  assert.equal(proposed.action?.kind, 'createBoardPlan')
  assert.equal(proposed.result.applied, false)

  const noBoard = await executeTimiTool(call, { ...ctx, snapshot: { ...scope, activeBoard: null } })
  assert.equal(noBoard.action, undefined)

  const hypothetical = await executeTimiTool(call, { ...ctx, input: 'Как составить план запуска бизнеса?' })
  assert.equal(hypothetical.action, undefined)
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

test('делегированный ответ продолжает план только после вопроса Тими', () => {
  const history = [
    { role: 'user', content: 'Составь план запуска бизнеса' },
    { role: 'assistant', content: 'Какой бюджет уже доступен?' },
  ]
  assert.equal(timiResultKind('Ты мне скажи', history), 'plan')
  assert.equal(classifyTimiIntent('Ты мне скажи', history), 'planner')
  assert.equal(timiResultKind('Скажи сам', history), 'plan')
  assert.equal(timiResultKind('Ты мне скажи', [{ role: 'user', content: 'Составь план запуска бизнеса' }]), null)
  assert.equal(timiResultKind('Скажи сам', [{ role: 'user', content: 'Составь план запуска бизнеса' }, { role: 'assistant', content: 'Какой срок?' }]), 'plan')

  const multiTurn = [
    { role: 'user', content: 'Составь план запуска бизнеса' },
    { role: 'assistant', content: 'Какой бюджет?' },
    { role: 'user', content: '5000 рублей' },
    { role: 'assistant', content: 'Какой срок запуска?' },
  ]
  assert.equal(timiResultKind('Ты мне скажи', multiTurn), 'plan')
  assert.equal(timiResultKind('Ты мне скажи', [
    ...multiTurn,
    { role: 'user', content: 'Что такое ETF?' },
    { role: 'assistant', content: 'Объяснить подробнее?' },
  ]), null)
})

test('planner result rejects duplicate tasks and keeps valid dependency order', () => {
  const make = stages => JSON.stringify({
    message: 'План готов.',
    question: '',
    options: [],
    stages,
    search: '',
    write: 'none',
    name: '',
    branch: '',
  })
  const valid = [
    { title: 'Проверить спрос', description: 'Подтверждён интерес покупателей.', tasks: ['Провести пять интервью'], parent: -1 },
    { title: 'Подготовить MVP', description: 'Рабочая первая версия готова.', tasks: ['Собрать прототип'], parent: 0 },
  ]
  const parsed = parseTimiResult(make(valid), 'plan', false, true)
  assert.ok(parsed)
  assert.equal(JSON.parse(parsed).actions[0].kind, 'createBoardPlan')

  const duplicateTasks = [
    { title: 'Проверить спрос', description: '', tasks: ['Провести пять интервью'], parent: -1 },
    { title: 'Подготовить MVP', description: '', tasks: ['Провести пять интервью'], parent: 0 },
  ]
  assert.equal(parseTimiResult(make(duplicateTasks), 'plan', false, true), null)

  const duplicateStageNames = [
    { title: 'Проверить спрос', description: '', tasks: ['Провести интервью'], parent: -1 },
    { title: 'Проверить   спрос!', description: '', tasks: ['Собрать прототип'], parent: 0 },
  ]
  assert.equal(parseTimiResult(make(duplicateStageNames), 'plan', false, true), null)

  const invalidDependency = [
    { title: 'Первый этап', description: '', tasks: ['Провести интервью'], parent: -1 },
    { title: 'Второй этап', description: '', tasks: ['Собрать прототип'], parent: 1 },
  ]
  assert.equal(parseTimiResult(make(invalidDependency), 'plan', false, true), null)
})


test('workspace tools expose scoped task and stage operations', async () => {
  const ctx = { input: 'Переименуй этап и добавь к нему задачи', snapshot: {
    ...scope,
    activeBoardOnly: false,
    activeBoardBranches: [{ id: 'branch-1', name: 'Основная цель' }],
    boards: [{ id: 'b', name: 'Цель', stages: [
      { id: 'stage-1', title: 'Проверка спроса', status: 'active' },
      { id: 'stage-2', title: 'Запуск', status: 'pending' },
    ] }],
    tasks: [{ id: 'task-1', title: 'Интервью', type: 'TASK_WEEK', onBoard: true, stageIds: ['stage-1'] }],
  }, lifeProfile: [], memory: [], readOnly: false }
  const invoke = async (name, args, input = ctx.input) => executeTimiTool({
    id: name, type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  }, { ...ctx, input })

  assert.equal((await invoke('update_task', { task_id: 'task-1', new_title: 'Пять интервью' }, 'Переименуй задачу Интервью в Пять интервью')).action?.kind, 'updateTask')
  assert.equal((await invoke('complete_task', { task_id: 'task-1' }, 'Отметь задачу Интервью выполненной')).action?.kind, 'completeTask')
  assert.equal((await invoke('delete_task', { task_id: 'task-1' }, 'Удали задачу Интервью')).action?.kind, 'deleteTask')
  assert.equal((await invoke('create_branch', { title: 'Продажи' }, 'Создай ветку Продажи')).action?.kind, 'createBranch')
  assert.equal((await invoke('create_milestone', { title: 'Проверить канал', branch: 'branch-1', tasks: ['Найти клиентов'] }, 'Создай этап Проверить канал')).action?.kind, 'createMilestone')
  assert.equal((await invoke('update_milestone', { milestone_id: 'stage-1', title: 'Проверить спрос', description: 'Проверить гипотезу' }, 'Переименуй этап Проверка спроса в Проверить спрос')).action?.kind, 'updateMilestone')
  assert.equal((await invoke('delete_milestone', { milestone_id: 'stage-1' }, 'Удали этап Проверка спроса')).action?.kind, 'deleteMilestone')
  assert.equal((await invoke('move_milestone', { milestone_id: 'stage-1', branch: 'branch-1' }, 'Перемести этап Проверка спроса на ветку Основная цель')).action?.kind, 'moveMilestone')
  assert.equal((await invoke('add_stage_tasks', { milestone_id: 'stage-1', tasks: ['Позвонить клиентам'] }, 'Добавь задачи к этапу Проверка спроса')).action?.kind, 'addStageTasks')
  assert.equal((await invoke('link_stages', { from: 'stage-1', to: 'stage-2' }, 'Свяжи этапы Проверка спроса и Запуск')).action?.kind, 'linkStages')
  assert.equal((await invoke('advance_plan', {}, 'Продвинь план на следующий этап')).action?.kind, 'advancePlan')
})

test('workspace authorization rejects identifiers outside the available boards', async () => {
  const ctx = { input: 'Переименуй этап', snapshot: {
    ...scope,
    activeBoardOnly: false,
    activeBoardBranches: [{ id: 'branch-1', name: 'Основная цель' }],
    boards: [{ id: 'b', name: 'Цель', stages: [{ id: 'stage-1', title: 'Локальный этап' }] }],
    tasks: [{ id: 'task-1', title: 'Локальная задача', type: 'TASK_WEEK', onBoard: true }],
  }, lifeProfile: [], memory: [], readOnly: false }
  const invoke = (name, args, input = ctx.input) => executeTimiTool({
    id: name, type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  }, { ...ctx, input })
  const proposed = await invoke('update_milestone', { milestone_id: 'foreign-stage', title: 'Подмена' })
  assert.equal(proposed.action?.kind, 'updateMilestone')
  assert.deepEqual(authorizeWorkspaceActions(ctx.input, [proposed.action], ctx.snapshot, null), [])
  const complete = await invoke('complete_task', { task_id: 'foreign-task' }, 'Отметь задачу')
  assert.equal(complete.action, undefined)
  assert.deepEqual(authorizeWorkspaceActions('Отметь задачу', [{kind:'completeTask',payload:{id:'foreign-task'}}], ctx.snapshot, null), [])
  const link = await invoke('link_stages', { from: 'stage-1', to: 'foreign-stage' }, 'Свяжи этапы')
  assert.equal(link.action?.kind, 'linkStages')
  assert.deepEqual(authorizeWorkspaceActions('Свяжи этапы', [link.action], ctx.snapshot, null), [])
  const move = await invoke('move_milestone', { milestone_id: 'stage-1', branch: 'foreign-branch' }, 'Перенеси этап')
  assert.equal(move.action?.kind, 'moveMilestone')
  assert.deepEqual(authorizeWorkspaceActions('Перенеси этап', [move.action], ctx.snapshot, null), [])
})

test('own-city weather searches only the stored city and never raw private sentences', async t => {
  const request = 'Какая погода в моём городе завтра?'
  const profile = {city:'Казань', budget:'секретный бюджет', experience:'персональная история'}
  assert.equal(timiWebMode(request),'web')
  assert.equal(publicSearchQuery(request),null)
  assert.equal(requiresTimiWebSearch(request),true)
  assert.equal(relevantPublicContextQuery(request,profile,'2026-12-21'),'погода прогноз Казань завтра')
  const original = globalThis.fetch
  t.after(() => { globalThis.fetch = original })
  const queries = []
  globalThis.fetch = async (target, options) => {
    queries.push(new URLSearchParams(options.body).get('q'))
    return new Response('<a class="result__a" href="https://public.example.test/weather">Погода в Казани</a><a class="result__snippet">Прогноз</a>')
  }
  const evidence = await readPublicContext(request,profile,'2026-12-21')
  assert.ok(evidence?.sources.length)
  assert.deepEqual(queries,['погода прогноз Казань завтра'])
  assert.equal(await readPublicContext('Погода в моём городе и моя зарплата',profile),null)
  assert.equal(await readPublicContext('Погода в Москве',profile),null)
  assert.equal(await readPublicContext(request,{}),null)
  assert.equal(queries.length,1)
})
