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
test('current-board plan permissions protect unrelated and completed data, no implicit deletion',()=>{
  assert.equal(isPlanRefinement('Переделай текущий план'),true)
  assert.equal(permitsImplicitPlan('Дай пример плана только в чате'),false)
  assert.deepEqual(scopedPlanActions([plan],scope,'new'),[{kind:'createBoardPlan',payload:{stages:plan.payload.stages}}])
  assert.deepEqual(scopedPlanActions([plan],scope,'refine'),[])
  assert.deepEqual(scopedPlanActions([update,{...update,payload:{id:'completed',name:'Плохой'}},{...update,payload:{id:'otherstage',name:'Плохой'}},{kind:'deleteTask',payload:{id:'task'}}],scope,'refine'),[{kind:'updateMilestone',payload:{id:'stage',name:'Уточнить спрос'}}])
  assert.deepEqual(scopedPlanActions([update],{...scope,readOnly:true},'refine'),[])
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
  assert.deepEqual(refined.reply.actions,[{kind:'updateMilestone',payload:{id:'stage',name:'Уточнить спрос'}}])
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
  assert.equal(queue.length,0)
})
test('second identical plan is skipped; refresh cannot apply and partial failures are reported',async()=>{
  const {hasExistingTimiPlan}=await jiti.import('../utils/timiPlanning.ts')
  const branch={milestones:[{name:'Проверка спроса'},{name:'Подготовка'}]}
  assert.equal(hasExistingTimiPlan([branch],['1. Проверка спроса','Подготовка']),true)
  assert.equal(hasExistingTimiPlan([branch],['Дизайн','Продвижение']),false)
  const route=await readFile(new URL('../server/api/ai/act.post.ts',import.meta.url),'utf8')
  const client=await readFile(new URL('../composables/useTimi.ts',import.meta.url),'utf8')
  assert.match(route,/const allowChanges = !regenerate/)
  assert.match(client,/if \(existingPlan\) \{[\s\S]{0,250}break/)
  assert.match(client,/planTaskCount < requestedTasks/)
  assert.match(client,/if \(missingLinks\) pushReport/)
  assert.match(client,/Изменения не применены. Доска не обновлена/)
})
