import test from 'node:test'
import assert from 'node:assert/strict'
import { createJiti } from 'jiti'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
const jiti = createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../', import.meta.url)),'@':fileURLToPath(new URL('../', import.meta.url))}})
const { scopedPlanActions, permitsImplicitPlan, isPlanRefinement } = await jiti.import('../server/utils/timiGuide.ts')
const { refinedPublicSearchQuery } = await jiti.import('../server/utils/aiSearch.ts')
const scope={activeBoard:{id:'b',name:'Цель'},activeBoardOnly:true,activeBoardBranches:[{id:'branch',name:'Запуск'}],boards:[{id:'b',name:'Цель',stages:[{id:'stage',title:'Проверка',status:'active'},{id:'completed',title:'Готово',status:'completed'}]},{id:'other',name:'Другая',stages:[{id:'otherstage',title:'Чужой этап'}]}],tasks:[{id:'task',title:'Задача',onBoard:true,stageIds:['stage']},{id:'other',title:'Другая',onBoard:false}]}
const plan={kind:'createBoardPlan',payload:{name:'Новая доска',stages:[{title:'Проверка',description:'Исследовать спрос',tasks:['Опросить покупателей'],parent:-1}]}}
const update={kind:'updateMilestone',payload:{id:'stage',name:'Уточнить спрос',taskIds:['other'],status:'completed'}}
test('plan refinement can edit completed stages without crossing board boundaries',()=>{
  assert.equal(isPlanRefinement('Переделай текущий план'),true)
  assert.equal(permitsImplicitPlan('Дай пример плана только в чате'),false)
  assert.deepEqual(scopedPlanActions([plan],scope,'new'),[{kind:'createBoardPlan',payload:{stages:plan.payload.stages,boardId:'b'}}])
  assert.deepEqual(scopedPlanActions([plan],scope,'refine'),[])
  assert.deepEqual(scopedPlanActions([update,{...update,payload:{id:'completed',name:'Переименован'}},{...update,payload:{id:'otherstage',name:'Плохой'}},{kind:'deleteTask',payload:{id:'task'}}],scope,'refine'),[
    {kind:'updateMilestone',payload:{id:'stage',name:'Уточнить спрос',boardId:'b'}},
    {kind:'updateMilestone',payload:{id:'completed',name:'Переименован',boardId:'b'}},
  ])
  assert.deepEqual(scopedPlanActions([update],{...scope,readOnly:true},'refine'),[])
  const crossBoardScope={
    ...scope,
    activeBoardOnly:false,
    readOnly:true,
    boards:[
      {...scope.boards[0],role:'viewer'},
      {...scope.boards[1],role:'owner',branchNodes:[{id:'other-branch',name:'Другая ветка'}],stages:[{id:'otherstage',title:'Чужой этап',status:'active'}]},
    ],
    tasks:[{id:'other-task',title:'Задача другой доски',type:'TASK_WEEK',boardIds:['other']}],
  }
  assert.deepEqual(
    scopedPlanActions([{kind:'createBoardPlan',payload:{name:'Черновик',stages:plan.payload.stages}}],crossBoardScope,'new','Составь план на доске Другая'),
    [{kind:'createBoardPlan',payload:{stages:plan.payload.stages,boardId:'other'}}],
  )
  assert.deepEqual(
    scopedPlanActions([{kind:'updateTask',payload:{id:'other-task',newTitle:'Обновлено'}}],crossBoardScope,'refine','Обнови план на доске Другая'),
    [{kind:'updateTask',payload:{id:'other-task',newTitle:'Обновлено',boardId:'other'}}],
  )
  const completedTaskScope={...crossBoardScope,tasks:[{id:'other-task',title:'Завершённая',type:'TASK_WEEK',done:true,boardIds:['other']}]}
  assert.deepEqual(
    scopedPlanActions([{kind:'updateTask',payload:{id:'other-task',newTitle:'Переименована'}}],completedTaskScope,'refine','Обнови план на доске Другая'),
    [{kind:'updateTask',payload:{id:'other-task',newTitle:'Переименована',boardId:'other'}}],
  )
  const partialStageScope={...crossBoardScope,boards:crossBoardScope.boards.map(board=>board.id==='other'?{...board,stagesPartial:true}:board)}
  assert.deepEqual(
    scopedPlanActions([{kind:'addStageTasks',payload:{id:'Чужой этап',tasks:['Новая задача']}}],partialStageScope,'refine','Добавь задачи к этапу на доске Другая'),
    [],
  )
  assert.deepEqual(scopedPlanActions([update],null,'refine'),[])
  assert.equal(refinedPublicSearchQuery('Найди цены на кофе в Москве','кофе Москва'),'цены на кофе в Москве')
  assert.equal(refinedPublicSearchQuery('Найди цены на кофе в Москве','цены кофе Москвы'), 'цены на кофе в Москве')
  assert.equal(refinedPublicSearchQuery('Найди цены на кофе в Москве','цены кофе Москве'),'цены кофе Москве')
  assert.equal(refinedPublicSearchQuery('Мой пароль fixture','кофе'),null)
})
test('actual route materializes concrete plan even write:none; updates existing IDs and ignores unrelated chat actions',async t=>{
  const previous = {...process.env}, originalFetch=globalThis.fetch, cfg=globalThis.useRuntimeConfig
  t.after(()=>{globalThis.fetch=originalFetch;globalThis.useRuntimeConfig=cfg;for(const k of Object.keys(process.env))if(!(k in previous))delete process.env[k];Object.assign(process.env,previous)})
  Object.assign(process.env,{AI_BASE_URL:'https://polza.ai/api/v1',AI_API_KEY:'fixture',TIMI_AI_PROVIDER:'polza',TIMI_POLZA_API_KEY:'fixture',AI_NATIVE_TOOLS:'0',AI_RATE_LIMIT_GUEST:'40'})
  globalThis.useRuntimeConfig=()=>({runtimeMode:'local',databaseUrl:'',authSessionSecret:'test-fixture-not-a-production-credential-for-signing'})
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts')
  const {resetRateLimits}=await jiti.import('../server/utils/rateLimit.ts')
  const app=createApp(); app.use('/act',handler); const server=createServer(toNodeListener(app)); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)); t.after(()=>new Promise(resolve=>server.close(resolve)))
  const queue=[{constraints:[],risks:[],priority:'Проверка'}, {structured:{message:'Начни с проверки спроса.',question:'',options:[],stages:plan.payload.stages,search:'',write:'none',name:'План',branch:''}}, {message:'Уточняю этап по спросу и сохраняю имеющиеся задачи.',actions:[update,{kind:'updateMilestone',payload:{id:'otherstage',name:'Чужое'}}]}, {message:'Я Тими, помощник для твоих задач.',actions:[plan]}]
  globalThis.fetch=async (target,options)=>{
    assert.equal(String(target),'https://polza.ai/api/v1/chat/completions');const req=JSON.parse(options.body);const response=queue.shift();assert.ok(response,'no extra inference')
    if(response.structured){assert.equal(req.tool_choice.function.name,'submit_timi_result');return Response.json({choices:[{finish_reason:'tool_calls',message:{content:null,tool_calls:[{id:'call',type:'function',function:{name:'submit_timi_result',arguments:JSON.stringify(response.structured)}}]}}]})}
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(response)}}]})
  }
  const send=async text=>{const response=await originalFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text,snapshot:scope})});assert.equal(response.status,200);return response.json()}
  const newPlan=await send('Составь план запуска кухни')
  assert.equal(newPlan.reply.actions[0].kind,'createBoardPlan');assert.equal(newPlan.reply.actions[0].payload.name,undefined)
  const refined=await send('Переделай текущий план')
  assert.deepEqual(refined.reply.actions,[{kind:'updateMilestone',payload:{id:'stage',name:'Уточнить спрос',boardId:'b'}}])
  const ordinary=await send('Кто ты?')
  assert.deepEqual(ordinary.reply.actions,[])
  resetRateLimits()
  // The model can accidentally return a write even when it has no destination.
  // Preserve the actual plan, never the action, with either kind of missing scope.
  for (const snapshot of [null,{activeBoard:null,activeBoardOnly:true,boards:[],readOnly:false}]) {
    queue.push({constraints:[],risks:[],priority:'Проверка'}, {structured:{message:'Начни с проверки спроса.',question:'',options:[],stages:plan.payload.stages,search:'',write:'createBoardPlan',name:'Не создавать',branch:''}})
    const response=await originalFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'Составь план запуска кухни',snapshot})})
    assert.equal(response.status,200)
    const {reply}=await response.json()
    assert.deepEqual(reply.actions,[])
    assert.match(reply.message,/Проверка/)
    assert.match(reply.message,/Опросить покупателей/)
    assert.match(reply.message,/активная доска не выбрана/)
    assert.match(reply.message,/выбери|создай/)
    if(snapshot?.activeBoardOnly)assert.match(reply.message,/компьютерной версии/)
  }
  queue.push({constraints:[],risks:[],priority:'Проверка'}, {structured:{message:'Этап для запуска.',question:'',options:[],stages:plan.payload.stages,search:'',write:'none',name:'',branch:''}})
  const missingStage=await originalFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'Создай этап с задачами',snapshot:{activeBoard:null,readOnly:false}})})
  assert.equal(missingStage.status,200)
  const stageReply=(await missingStage.json()).reply
  assert.deepEqual(stageReply.actions,[])
  assert.match(stageReply.message,/Опросить покупателей/)
  resetRateLimits()
  queue.push({message:'Я Тими, помощник для твоих задач.',actions:[plan]})
  const chatOnly=await originalFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:'Кто ты?',snapshot:{activeBoard:null,readOnly:false}})})
  // An ordinary question still should not prompt for a board.
  assert.equal(chatOnly.status,200)
  const chatReply=(await chatOnly.json()).reply
  assert.deepEqual(chatReply.actions,[])
  assert.doesNotMatch(chatReply.message,/активная доска не выбрана/)
  queue.push({constraints:[],risks:[],priority:'Проверка'}, {structured:{message:'Переношу предложенный план.',question:'',options:[],stages:plan.payload.stages,search:'',write:'none',name:'',branch:''}})
  const applyDraft=await send('Запиши этот план на активную доску')
  assert.equal(applyDraft.reply.actions[0].kind,'createBoardPlan')
  // Reproduce the actual empty-board and selected-stage live requests at the HTTP route.
  const {starterBoardRequest}=await jiti.import('../utils/starterPlan.ts')
  const starter=starterBoardRequest('Открытие кофейни: 30 этапов и 60 задач, дерево. Не создавай новую доску.',{id:'empty',name:'QA'})
  const deep=Array.from({length:30},(_,i)=>({title:'Stage '+i,description:'Outcome '+i,tasks:['Task '+i+' A','Task '+i+' B'],parent:i<3?-1:Math.floor((i-3)/2)}))
  queue.push({constraints:[],risks:[],priority:'Кофейня'},{structured:{message:'Дерево кофейни',question:'',options:[],stages:deep,search:'',write:'createBoardPlan',name:'',branch:''}})
  const post=async body=>{
    resetRateLimits()
    const response=await originalFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
    const payload=await response.json()
    assert.equal(response.status,200,JSON.stringify(payload))
    return payload.reply
  }
  const starterReply=await post(starter)
  assert.equal(starterReply.actions[0].kind,'createBoardPlan')
  assert.equal(starterReply.actions[0].payload.boardId,'empty')
  assert.equal(starterReply.actions[0].payload.stages.length,30)
  assert.equal(starterReply.actions[0].payload.stages.flatMap(stage=>stage.tasks).length,60)
  assert.deepEqual(starterReply.actions[0].payload.stages.map(stage=>stage.parent??-1),deep.map(stage=>stage.parent))

  const child=deep.slice(0,3).map((stage,i)=>({...stage,parent:i===2?0:-1}))
  queue.push({constraints:[],risks:[],priority:'Следующие шаги'},{structured:{message:'Продолжение',question:'',options:[],stages:child,search:'',write:'createBoardPlan',name:'Новая ветка',branch:''}})
  const selected={...scope,boards:[scope.boards[0]],tasks:[scope.tasks[0]],selectedCard:{id:'stage',kind:'milestone',boardId:'b',title:'Проверка'}}
  const anchored=await post({text:'Продолжи именно выбранный этап: создай 3 дочерних этапа и 6 задач. Свяжи с выбранной карточкой, не создавай новую ветку отдельно снизу.',snapshot:selected})
  assert.equal(anchored.actions[0].payload.sourceStageId,'stage')
  assert.deepEqual(anchored.actions[0].payload.stages.map(stage=>stage.parent??-1),[-1,-1,0])

  // Branch and task card continuations go straight to an action and cannot use model-provided anchors.
  const scopedBoard={...scope.boards[0],branchNodes:[{id:'branch-root',name:'Root'}],
    stages:[{id:'stage',title:'Проверка',branchId:'branch-root',taskIds:['task-linked']}]}
  const scopedTasks=[{id:'task-linked',title:'Linked',type:'TASK_WEEK',stageIds:['stage'],boardIds:['b']},{id:'free',title:'Standalone',type:'TASK_WEEK',stageIds:[],boardIds:[]}]
  for(const [card, key, expected] of [
    [{id:'branch-root',kind:'branch',boardId:'b'},'sourceBranchId','branch-root'],
    [{id:'task-linked',kind:'task',boardId:'b'},'sourceStageId','stage'],
    [{id:'free',kind:'task',boardId:'b'},'sourceStageId',undefined],
  ]){
    queue.push({constraints:[],risks:[],priority:'Следующие шаги'},{structured:{message:'Продолжение',question:'',options:[],stages:child,search:'',write:'none',name:'',branch:''}})
    const result=await post({text:'Продолжи эту карточку: 3 этапа и 6 задач',snapshot:{...selected,boards:[scopedBoard],tasks:scopedTasks,selectedCard:card}})
    assert.equal(result.actions[0].kind,'createBoardPlan')
    assert.equal(result.actions[0].payload[key],expected)
  }
  queue.push({constraints:[],risks:[],priority:'Только совет'},{structured:{message:'План в тексте',question:'',options:[],stages:child,search:'',write:'createBoardPlan',name:'',branch:''}})
  const advice=await post({text:'Составь план продолжения, только текст, не создавай ничего',snapshot:{...selected,boards:[scopedBoard],tasks:scopedTasks}})
  assert.deepEqual(advice.actions,[])
  queue.push({message:'Следующие шаги',question:null,options:[],actions:[plan],widget:{kind:'list',title:'Продолжение',items:[{label:'Оценить поток',hint:'Замерить утром'},{label:'Проверить спрос',hint:'Опросить покупателей'}]}})
  const preview=await post({purpose:'stage-continuation-preview',text:'Предложи продолжение от selectedStage и верни три последовательных этапа. Ничего не создавай. Верни список продолжений: actions: [], widget kind list, liveWidget:null.',snapshot:selected})
  assert.deepEqual(preview.actions,[])
  assert.equal(preview.widget.kind,'list')
  assert.equal(preview.widget.items.length,2)
  // Exact task counts alone must not silently materialize the partial plan.
  const short = {message:'План',question:'',options:[],stages:plan.payload.stages,search:'',write:'createBoardPlan',name:'',branch:''}
  const complete = {...short,stages:child.slice(0,2)}
  queue.push({constraints:[],risks:[],priority:'Четыре задачи'},{structured:short},{structured:complete})
  const counted = await post({text:'Составь план с 4 задачами',snapshot:scope})
  assert.equal(counted.actions[0].payload.stages.flatMap(stage=>stage.tasks).length,4)
  queue.push({constraints:[],risks:[],priority:'По две задачи'},{structured:short},{structured:complete})
  const perStage = await post({text:'Составь план по 2 задачи на этап',snapshot:scope})
  assert.ok(perStage.actions[0].payload.stages.every(stage=>stage.tasks.length===2))

  // Task counts in a refinement don't require inventing a new stage.
  queue.push({message:'Добавлю задачи к выбранному этапу.',actions:[{kind:'addStageTasks',payload:{id:'stage',tasks:['Опросить клиентов','Сверить цены']}}]})
  const taskRefinement = await post({text:'Дополни этап Проверка 2 задачами',snapshot:scope})
  assert.equal(taskRefinement.actions[0].kind,'addStageTasks')
  assert.equal(taskRefinement.actions[0].payload.tasks.length,2)

  // A single-stage proposal is a valid exact plan, not an incomplete tree.
  queue.push({constraints:[],risks:[],priority:'Один этап'},{structured:{...short,stages:child.slice(0,1),write:'createMilestone',branch:'Запуск'}})
  const single = await post({text:'Создай 1 этап и 2 задачи',snapshot:scope})
  assert.equal(single.actions[0].kind,'createMilestone')
  assert.equal(single.actions[0].payload.tasks.length,2)

  // Read-only structured plan still honours its exact counts in rendered text.
  queue.push({constraints:[],risks:[],priority:'Только текст'},{structured:{...short,stages:child,write:'none'}})
  const textPlan = await post({text:'Составь план из 3 этапов и 6 задач только в чате',snapshot:scope})
  assert.deepEqual(textPlan.actions,[])
  assert.match(textPlan.message,/3\. Stage 2/)
  assert.match(textPlan.message,/Task 2 B/)
  // Lower bounds and inclusive ranges must be enforced at the real route,
  // not merely validated by a helper. All provider responses are deterministic.
  for (const text of ['Составь 30+ этапов и 60 задач, дерево', 'Составь минимум 30 этапов и 60 задач, дерево', 'Составь от 30 до 40 этапов и 60 задач, дерево']) {
    queue.push({constraints:[],risks:[],priority:'Полный объём'},{structured:short},{structured:{...short,stages:deep}})
    const bounded = await post({text,snapshot:scope})
    assert.equal(bounded.actions[0]?.payload.stages.length,30, `${text}: ${bounded.message.slice(0,200)}`)
    assert.deepEqual(bounded.actions[0].payload.stages.map(stage=>stage.parent??-1),deep.map(stage=>stage.parent))
  }
  queue.push({constraints:[],risks:[],priority:'Полный объём'},{structured:short},{structured:short})
  const incomplete = await post({text:'Составь не меньше 30 этапов',snapshot:scope})
  assert.deepEqual(incomplete.actions,[])
  assert.match(incomplete.message,/Частичный план на доску не записан/)
  const maxTree = Array.from({length:40},(_,i)=>({title:'Stage max '+i,description:'Outcome '+i,tasks:['Task '+i+' A','Task '+i+' B','Task '+i+' C'],parent:i<3?-1:Math.floor((i-3)/2)}))
  queue.push({constraints:[],risks:[],priority:'40/120'},{structured:{...short,stages:maxTree}})
  const maximum = await post({text:'Составь дерево из 40 этапов и 120 задач',snapshot:scope})
  assert.equal(maximum.actions[0].payload.stages.length,40)
  assert.equal(maximum.actions[0].payload.stages.flatMap(stage=>stage.tasks).length,120)
  // No mock response is queued: any provider invocation is a test failure.
  for(const text of ['Составь 60 этапов', 'Составь 100 этапов', 'Составь минимум 60 этапов', 'Составь 60+ этапов', 'Составь от 60 до 100 этапов']) {
    const oversized=await post({text,snapshot:scope})
    assert.deepEqual(oversized.actions,[],text)
    assert.match(oversized.message,/до 40 этапов/,text)
    assert.match(oversized.message,/Ничего не изменено/,text)
  }
  // Real H3 route: a 30-stage / 60-open-task board has a truncated ranked
  // planning summary. Exact selected-card scope still permits one additive tree.
  const { buildTimiPlanning } = await jiti.import('../utils/timiPlanning.ts')
  const manyTasks = Array.from({length:60},(_,i)=>({id:`open${i}`,title:`Open ${i}`,type:'TASK_DAY',done:false,boardIds:['b']}))
  const largeMilestones = Array.from({length:30},(_,i)=>({id:`old${i}`,name:`Old ${i}`,taskIds:[`open${i*2}`,`open${i*2+1}`],status:'pending'}))
  const ranked = buildTimiPlanning(manyTasks,[{milestones:largeMilestones,taskIds:manyTasks.map(task=>task.id)}],[],[],'2026-12-27T10:00')
  assert.equal(ranked.planning.partial,true)
  const largeScope = {...selected,...ranked,tasks:manyTasks,boards:[{...scopedBoard,stages:largeMilestones.map(stage=>({id:stage.id,title:stage.name,taskIds:stage.taskIds,branchId:'branch-root',status:'pending'}))}],selectedCard:{id:'old29',kind:'milestone',title:'Old 29',boardId:'b'}}
  const continuationText='Продолжи выбранный этап: создай 3 этапа и 6 задач'
  queue.push({constraints:[],risks:[],priority:'Продолжение'},{structured:{...short,stages:child}})
  const largeContinuation=await post({text:continuationText,snapshot:largeScope})
  assert.equal(largeContinuation.actions[0].payload.sourceStageId,'old29')
  assert.equal(largeContinuation.actions[0].payload.stages.length,3)
  queue.push({constraints:[],risks:[],priority:'Продолжение'},{structured:{...short,stages:child}})
  const missingAnchor=await post({text:continuationText,snapshot:{...largeScope,selectedCard:{...largeScope.selectedCard,id:'unknown'}}})
  assert.deepEqual(missingAnchor.actions,[])
  assert.match(missingAnchor.message,/Контекст доски неполный/)
  assert.equal(queue.length,0)
})
test('second identical plan is skipped; refresh cannot apply and partial failures are reported',async()=>{
  const {hasExistingTimiPlan}=await jiti.import('../utils/timiPlanning.ts')
  const branch={milestones:[{name:'Проверка спроса'},{name:'Подготовка'}]}
  assert.equal(hasExistingTimiPlan([branch],['1. Проверка спроса','Подготовка']),true)
  assert.equal(hasExistingTimiPlan([branch],['Дизайн','Продвижение']),false)
  const route=await readFile(new URL('../server/api/ai/act.post.ts',import.meta.url),'utf8')
  const client=await readFile(new URL('../composables/useTimi.ts',import.meta.url),'utf8')
  assert.match(route,/const canWrite = [^\n]*!regenerate/)
  assert.match(route,/const allowChanges = canWrite/)
  assert.match(client,/if \(existingPlan\) \{[\s\S]{0,250}break/)
  assert.match(client,/planTaskCount < requestedTasks/)
  assert.match(client,/if \(missingLinks\) pushReport/)
  assert.match(client,/Изменения не применены. Доска не изменилась/)
  assert.match(client,/const mobileWorkspace = (?:import\.meta\.client && )?isMobileViewportNow\(\)/)
  assert.match(client,/buildTimiSnapshot\(Boolean\(prompt\.card\), false, prompt\.card\?\.kind === 'task' \? prompt\.card\.id : undefined, prompt\.card\)/)
  assert.match(client,/const actionBoardId = str\(payload\.boardId\) \|\| (?:[^\n]*\|\| )?expectedBoard/)
  assert.match(client,/branches\.setActiveBoard\(actionBoardId, \{ claimLegacy: false \}\)/)
  assert.match(client,/branches\.setActiveBoard\(originalActionBoardId, \{ claimLegacy: false \}\)/)
  assert.doesNotMatch(client,/if \(expectedBoard !== branches\.activeBoardId\)/)
  assert.doesNotMatch(client,/if \(boardId !== branches\.activeBoardId\) \{\s*pushMessage/)
})
