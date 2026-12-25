import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:http'
import test from 'node:test'
import { createApp, createError, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'
const jiti=createJiti(import.meta.url,{alias:{'~':fileURLToPath(new URL('../',import.meta.url)),'@':fileURLToPath(new URL('../',import.meta.url))}})
const {boardManagementIntent,isBoardConfirmation,requestedTaskObject}=await jiti.import('../shared/timiWorkspaceIntent.ts')
const {authorizeWorkspaceActions,workspaceBoardIntent}=await jiti.import('../server/utils/timiWorkspaceActions.ts')
const {prepareConfirmation,bulkArchiveActions,needsActionConfirmation}=await jiti.import('../server/utils/timiConfirm.ts')
const scope={activeBoard:{id:'b',name:'Основная'},nowLocal:'2026-12-22T23:59',activeBoardOnly:false,boards:[{id:'b',name:'Основная',role:'owner',shared:false,taskIds:['t']},{id:'test',name:'Тестовая',role:'owner',shared:false},{id:'shared',name:'Общая',role:'viewer',shared:true}],tasks:[{id:'t',title:'Зарядка',type:'TASK_WEEK',onBoard:true,boardIds:['b']}],habits:[{id:'h',title:'Зарядка'}]}
const action=(kind,payload)=>({kind,payload})
test('board management scope and task type/horizon are precise',()=>{
  assert.equal(boardManagementIntent('Тими, создай мне новую доску «Работа»'),'create')
  assert.equal(boardManagementIntent('Переименуй доску Тестовая в Проект'),'rename')
  assert.equal(boardManagementIntent('Удали этап на доске'),null)
  assert.equal(isBoardConfirmation('Подтверждаю действие','Удали доску Тестовая','Удалить доску «Тестовая». Подтверди?'),true)
  assert.equal(requestedTaskObject('Создай привычку зарядка'),'habit')
  const rename=workspaceBoardIntent('Переименуй доску Тестовая в Проект',[])
  assert.deepEqual(authorizeWorkspaceActions('',[action('updateBoard',{id:'test',name:'Проект'})],scope,rename),[action('updateBoard',{id:'test',name:'Проект',boardId:'test'})])
  assert.deepEqual(authorizeWorkspaceActions('',[action('updateBoard',{id:'b',name:'Проект'})],scope,rename),[])
  const del=workspaceBoardIntent('Удали доску Общая',[])
  assert.deepEqual(authorizeWorkspaceActions('',[action('deleteBoard',{id:'shared'})],scope,del),[])
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'shared'})],scope),null)
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'test'})],{...scope,activeBoardOnly:true}),null)
  const viewerScope={
    ...scope,
    activeBoard:{id:'shared',name:'Общая'},
    readOnly:true,
    boards:scope.boards.map(board => board.id === 'shared' ? {...board,taskIds:['shared-task']} : board),
    tasks:[...scope.tasks,{id:'shared-task',title:'Чужая задача',type:'TASK_WEEK',boardIds:['shared']}],
  }
  assert.ok(prepareConfirmation([action('deleteBoard',{id:'test'})],viewerScope))
  const editableOtherBoard={
    ...viewerScope,
    boards:viewerScope.boards.map(board => board.id === 'test' ? {...board,taskIds:['foreign-task']} : board),
    tasks:[...viewerScope.tasks,{id:'foreign-task',title:'Задача другой доски',type:'TASK_WEEK',boardIds:['test']}],
  }
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу',[action('updateTask',{id:'foreign-task',boardId:'test',newTitle:'Обновлено'})],editableOtherBoard,null),
    [action('updateTask',{id:'foreign-task',boardId:'test',newTitle:'Обновлено'})],
    'an exact board_id may select a unique non-active task board',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Тестовая',[
      action('updateTask',{id:'foreign-task',newTitle:'Разрешено'}),
    ],editableOtherBoard,null),
    [action('updateTask',{id:'foreign-task',newTitle:'Разрешено',boardId:'test'})],
    'a read-only active board does not block another editable board',
  )
  const duplicateTitles={...editableOtherBoard,tasks:[...editableOtherBoard.tasks,
    {id:'foreign-duplicate',title:'Повторяется',type:'TASK_WEEK',boardIds:['test']},
    {id:'shared-duplicate',title:'Повторяется',type:'TASK_WEEK',boardIds:['shared']},
  ]}
  assert.deepEqual(authorizeWorkspaceActions('Переименуй задачу Повторяется',[
    action('updateTask',{id:'foreign-duplicate',newTitle:'Новое'}),
  ],duplicateTitles,null),[])
  assert.equal(authorizeWorkspaceActions('Переименуй задачу Повторяется на доске Тестовая',[
    action('updateTask',{id:'foreign-duplicate',newTitle:'Новое'}),
  ],duplicateTitles,null)[0].payload.boardId,'test')
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу',[
      action('updateTask',{id:'shared-task',newTitle:'Нельзя'}),
    ],viewerScope,null),
    [],
    'viewer role blocks task mutations on that shared board',
  )
  for(const kind of ['archiveTask','deleteTask'])assert.ok(prepareConfirmation([action(kind,{id:'t',boardId:'b'})],viewerScope),kind)
  assert.equal(prepareConfirmation([action('deleteMilestone',{id:'t'})],viewerScope),null,'deleteMilestone')
  assert.ok(prepareConfirmation([action('resetAnalytics',{})],viewerScope),'resetAnalytics')
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'shared'})],viewerScope),null)
  assert.equal(prepareConfirmation([action('deleteBoard',{id:'test'}),action('deleteBoard',{id:'b'})],viewerScope),null)
  assert.deepEqual(bulkArchiveActions(viewerScope),[action('archiveTask',{id:'t',boardId:'b'})])
  assert.deepEqual(authorizeWorkspaceActions('Добавь задачу на неделю зарядка',[action('createHabit',{title:'Зарядка'})],scope,null),[action('createTask',{title:'Зарядка',type:'TASK_WEEK',boardId:'b'})])
  assert.deepEqual(authorizeWorkspaceActions('Создай привычку зарядка ежедневно',[action('createTask',{title:'Зарядка',type:'HABIT'})],scope,null),[action('createHabit',{title:'Зарядка',frequency:'daily'})])
  assert.deepEqual(authorizeWorkspaceActions('Создай привычку зарядка еженедельно',[action('createHabit',{title:'Зарядка'})],scope,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Перенеси задачу на завтра',[action('updateTask',{id:'t',type:'TASK_YEAR',dueDate:'2026-12-24'})],scope,null)[0].payload,{id:'t',type:'TASK_YEAR',dueDate:'2026-12-23',boardId:'b'})
  assert.deepEqual(authorizeWorkspaceActions('Отметь привычку зарядка',[action('completeTask',{id:'t'})],scope,null),[])
})
test('all-board metadata authorizes explicit mutations on a non-active board',()=>{
  const allBoardsSnapshot={
    ...scope,
    activeBoardOnly:false,
    boards:[
      {...scope.boards[0],branchNodes:[{id:'active-branch',name:'Основная ветка'}],stages:[{id:'active-stage',title:'Текущий этап',status:'active',taskIds:['t']}]},
      {...scope.boards[1],taskIds:['foreign-task'],branchNodes:[{id:'foreign-branch',name:'Чужая ветка'}],stages:[{id:'foreign-stage',title:'Чужой этап',branch:'Чужая ветка',branchId:'foreign-branch',status:'active',taskIds:['foreign-task']}]},
      scope.boards[2],
    ],
    tasks:[
      ...scope.tasks,
      {id:'foreign-task',title:'Чужая задача',type:'TASK_WEEK',onBoard:true,stageIds:['foreign-stage'],boardIds:['test']},
    ],
  }
  const rename=workspaceBoardIntent('Переименуй доску Тестовая в Проект',[])
  assert.deepEqual(
    authorizeWorkspaceActions('Переименуй доску Тестовая в Проект',[
      action('updateBoard',{id:'test',name:'Проект'}),
      action('updateTask',{id:'foreign-task',newTitle:'Не менять'}),
      action('deleteMilestone',{id:'foreign-stage'}),
    ],allBoardsSnapshot,rename),
    [action('updateBoard',{id:'test',name:'Проект',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Тестовая',[
      action('updateTask',{id:'foreign-task',newTitle:'Обновлено'}),
    ],allBoardsSnapshot,null),
    [action('updateTask',{id:'foreign-task',newTitle:'Обновлено',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Основная',[
      action('updateTask',{id:'foreign-task',newTitle:'Не та доска'}),
    ],allBoardsSnapshot,null),
    [],
    'an explicit board that does not contain the task must not be silently ignored',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Обнови этап',[
      action('updateMilestone',{id:'foreign-stage',name:'Обновлённый этап'}),
    ],allBoardsSnapshot,null),
    [action('updateMilestone',{id:'foreign-stage',name:'Обновлённый этап',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Переименуй задачу «Чужая задача» на доске Тестовая',[
      action('updateTask',{title:'Чужая задача',newTitle:'Новое название'}),
    ],allBoardsSnapshot,null),
    [action('updateTask',{title:'Чужая задача',newTitle:'Новое название',id:'foreign-task',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Добавь задачи к этапу',[
      action('addStageTasks',{id:'Чужой этап',tasks:['Новая задача']}),
    ],allBoardsSnapshot,null),
    [action('addStageTasks',{id:'foreign-stage',tasks:['Новая задача'],boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Соедини этапы',[
      action('linkStages',{from:'active-stage',to:'foreign-stage'}),
    ],allBoardsSnapshot,null),
    [],
    'cross-board stage links must be rejected',
  )
  const multiBoardTask={id:'multi-task',title:'Общий проект',type:'TASK_WEEK',boardIds:['b','test']}
  const multiSnapshot={
    ...allBoardsSnapshot,
    boards:allBoardsSnapshot.boards.map(board => ['b','test'].includes(board.id)
      ? {...board,taskIds:[...(board.taskIds || []),'multi-task']}
      : board),
    tasks:[...allBoardsSnapshot.tasks,multiBoardTask],
  }
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу',[
      action('updateTask',{id:'multi-task',newTitle:'Обновлено'}),
    ],multiSnapshot,null),
    [action('updateTask',{id:'multi-task',newTitle:'Обновлено',boardId:'b'})],
    'ambiguous task uses the active board by default',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Тестовая',[
      action('updateTask',{id:'multi-task',newTitle:'Не та доска',boardId:'b'}),
    ],multiSnapshot,null),
    [],
    'model-supplied active board ID cannot override an explicit target board',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Тестовая',[
      action('updateTask',{id:'multi-task',newTitle:'Обновлено'}),
    ],multiSnapshot,null),
    [action('updateTask',{id:'multi-task',newTitle:'Обновлено',boardId:'test'})],
    'an explicit board reference overrides the active board',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу',[
      action('updateTask',{id:'multi-task',newTitle:'Обновлено',boardId:'test'}),
    ],multiSnapshot,null),
    [],
    'model-supplied board IDs cannot override user intent',
  )
  const mobileSnapshot={...allBoardsSnapshot,mobile:true}
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу на доске Тестовая',[
      action('updateTask',{id:'foreign-task',newTitle:'Мобильное изменение'}),
    ],mobileSnapshot,null),
    [action('updateTask',{id:'foreign-task',newTitle:'Мобильное изменение',boardId:'test'})],
    'mobile requests can still target other accessible boards',
  )
  const createRequest=workspaceBoardIntent('Создай доску Работа',[])
  assert.deepEqual(
    authorizeWorkspaceActions('Создай доску Работа',[action('createBoard',{name:'Работа'})],mobileSnapshot,createRequest),
    [],
    'creating boards remains desktop-only',
  )
})

test('standalone account tasks remain manageable without a board membership',()=>{
  const standalone={...scope,tasks:[
    {id:'standalone',title:'Личная задача',type:'TASK_WEEK',onBoard:false,boardIds:[],stageIds:[]},
    {id:'other-standalone',title:'Другая личная задача',type:'TASK_DAY',onBoard:false,boardIds:[],stageIds:[]},
  ]}
  assert.deepEqual(
    authorizeWorkspaceActions('Переименуй задачу Личная задача',[action('updateTask',{id:'standalone',newTitle:'Новое'})],standalone,null),
    [action('updateTask',{id:'standalone',newTitle:'Новое'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Удали задачу Личная задача',[action('deleteTask',{id:'standalone'})],standalone,null),
    [action('deleteTask',{id:'standalone'})],
  )
  assert.deepEqual(bulkArchiveActions(standalone),[
    action('archiveTask',{id:'standalone'}),
    action('archiveTask',{id:'other-standalone'}),
  ])
  assert.deepEqual(
    prepareConfirmation([action('deleteTask',{id:'standalone'})],standalone)?.actions,
    [action('deleteTask',{id:'standalone'})],
  )
  assert.deepEqual(
    prepareConfirmation([action('deleteTasks',{ids:['standalone']})],standalone)?.actions,
    [action('deleteTask',{id:'standalone'})],
  )
})

test('habit records cannot pass through ordinary task mutation authorization',()=>{
  const withHabitOnBoard={
    ...scope,
    tasks:[...scope.tasks,{id:'habit-on-board',title:'Растяжка',type:'HABIT',onBoard:true}],
    habits:[...scope.habits,{id:'habit-on-board',title:'Растяжка'}],
  }
  for(const kind of ['updateTask','completeTask','deleteTask','archiveTask']) {
    assert.deepEqual(
      authorizeWorkspaceActions('Выполни действие без точного указания объекта',[action(kind,{id:'habit-on-board'})],withHabitOnBoard,null),
      [],
      kind,
    )
  }
  assert.deepEqual(
    authorizeWorkspaceActions('Отметь привычку растяжка',[action('completeTask',{id:'habit-on-board'})],withHabitOnBoard,null),
    [action('completeTask',{id:'habit-on-board'})],
  )
  const archived = { ...withHabitOnBoard, tasks: [...withHabitOnBoard.tasks, { id:'archived-task', title:'В архиве', type:'TASK_WEEK', boardIds:['b'], archived:true }] }
  assert.deepEqual(authorizeWorkspaceActions('Архивируй задачу',[action('archiveTask',{id:'archived-task'})],archived,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Заверши задачу',[action('completeTask',{id:'archived-task'})],archived,null),[])
  const completed = { ...withHabitOnBoard, tasks: [...withHabitOnBoard.tasks, { id:'completed-task', title:'Готово', type:'TASK_WEEK', boardIds:['b'], done:true }] }
  assert.deepEqual(authorizeWorkspaceActions('Заверши задачу',[action('completeTask',{id:'completed-task'})],completed,null),[])
})

test('partial workspace snapshots fail closed for ambiguous mutations and bulk actions',()=>{
  const partialTasks={...scope,tasksPartial:true}
  assert.deepEqual(authorizeWorkspaceActions('Измени задачу по названию',[action('updateTask',{title:'Зарядка',newTitle:'Новое'})],partialTasks,null),[])
  assert.deepEqual(bulkArchiveActions(partialTasks),[])
  const partialStages={
    ...scope,
    boards:[
      {...scope.boards[0],stages:[{id:'active-stage',title:'Текущий этап',status:'active'}]},
      {...scope.boards[1],stagesPartial:true,stages:[{id:'foreign-stage',title:'Чужой этап',status:'active'}]},
    ],
  }
  assert.deepEqual(authorizeWorkspaceActions('Переименуй этап Чужой этап',[action('updateMilestone',{id:'Чужой этап',name:'Новое'})],partialStages,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Переименуй этап',[action('updateMilestone',{id:'foreign-stage',name:'Новое'})],partialStages,null),[])
  assert.equal(authorizeWorkspaceActions('Переименуй этап foreign-stage',[action('updateMilestone',{id:'foreign-stage',name:'Новое'})],partialStages,null)[0].payload.boardId,'test')
  const partialDependencies={...scope,boards:[{...scope.boards[0],stages:[{id:'one',title:'Один'},{id:'two',title:'Два'}],dependenciesPartial:true}]}
  assert.deepEqual(authorizeWorkspaceActions('Свяжи этапы',[action('linkStages',{from:'one',to:'two'})],partialDependencies,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Переименуй задачу',[action('updateTask',{id:'t',newTitle:'Новое'})],partialTasks,null),[])
  assert.equal(authorizeWorkspaceActions('Переименуй задачу t',[action('updateTask',{id:'t',newTitle:'Новое'})],partialTasks,null)[0].payload.boardId,'b')
  assert.deepEqual(authorizeWorkspaceActions('Отметь привычку зарядка',[action('completeTask',{id:'h'})],{...partialTasks,habits:[{id:'h',title:'Зарядка'}]},null),[action('completeTask',{id:'h'})])
  const selectedPartialTask={...partialTasks,selectedCard:{id:'t',boardId:'b'}}
  assert.equal(authorizeWorkspaceActions('Переименуй задачу',[action('updateTask',{id:'t',newTitle:'Новое'})],selectedPartialTask,null)[0].payload.boardId,'b')
  const partialBranches={...scope,boards:[{...scope.boards[0],branchesPartial:true,branchNodes:[{id:'branch-id',name:'Ветка'}],stages:[{id:'stage-id',title:'Этап'}]}]}
  assert.deepEqual(authorizeWorkspaceActions('Перемести этап на ветку',[action('moveMilestone',{id:'stage-id',branch:'branch-id'})],partialBranches,null),[])
  assert.equal(authorizeWorkspaceActions('Перемести этап на ветку branch-id',[action('moveMilestone',{id:'stage-id',branch:'branch-id'})],partialBranches,null)[0].payload.boardId,'b')
})

test('single task and milestone deletion require confirmation, including completed tasks',()=>{
  assert.equal(needsActionConfirmation([action('deleteTask',{id:'t'})],'Удали задачу'),true)
  assert.equal(needsActionConfirmation([action('deleteMilestone',{id:'stage'})],'Удали этап'),true)
  const snapshot={
    ...scope,
    boards:[{id:'b',name:'Основная',role:'owner',shared:false,taskIds:['done-task']}],
    tasks:[{id:'done-task',title:'Завершённая задача',type:'TASK_WEEK',done:true,boardIds:['b']}],
  }
  assert.ok(prepareConfirmation([action('deleteTask',{id:'done-task',boardId:'b'})],snapshot))
  const archived={...snapshot,tasks:[{id:'done-task',title:'Задача в архиве',type:'TASK_WEEK',archived:true,boardIds:['b']}]}
  assert.equal(prepareConfirmation([action('archiveTask',{id:'done-task',boardId:'b'})],archived),null)
  const bulkSnapshot={
    ...snapshot,
    boards:[{id:'b',name:'Основная',role:'owner',shared:false,taskIds:['open-task','archived-task']}],
    tasks:[
      {id:'open-task',title:'Открытая',type:'TASK_WEEK',boardIds:['b']},
      {id:'archived-task',title:'Архивная',type:'TASK_WEEK',archived:true,boardIds:['b']},
    ],
  }
  const bulk=prepareConfirmation([action('deleteTasks',{exceptTypes:['HABIT'],includeArchived:true})],bulkSnapshot)
  assert.equal(bulk.actions.length,2)
})

test('Timi actions are scoped to the selected board and reject cross-board graph links',()=>{
  const extended={
    ...scope,
    boards:[
      {...scope.boards[0],branchNodes:[{id:'active-branch',name:'Основная ветка'}],stages:[{id:'active-stage',title:'Текущий этап',status:'active',taskIds:['t']}]},
      {...scope.boards[1],taskIds:['foreign-task'],branchNodes:[{id:'foreign-branch',name:'Чужая ветка'}],stages:[{id:'foreign-stage',title:'Чужой этап',branch:'Чужая ветка',branchId:'foreign-branch',status:'active',taskIds:['foreign-task']}]},
      scope.boards[2],
    ],
    tasks:[
      ...scope.tasks,
      {id:'foreign-task',title:'Чужая задача',type:'TASK_WEEK',onBoard:false,stageIds:['foreign-stage'],boardIds:['test']},
    ],
    activeBoardBranches:[{id:'active-branch',name:'Основная ветка'}],
  }
  const accepted=[
    action('updateTask',{id:'foreign-task',newTitle:'Изменено'}),
    action('completeTask',{id:'foreign-task'}),
    action('deleteTask',{id:'foreign-task'}),
    action('archiveTask',{id:'foreign-task'}),
    action('updateMilestone',{id:'foreign-stage',name:'Изменено'}),
    action('deleteMilestone',{id:'foreign-stage'}),
    action('moveMilestone',{id:'foreign-stage',branch:'foreign-branch'}),
    action('addStageTasks',{id:'foreign-stage',tasks:['Новая задача']}),
  ]
  for(const candidate of accepted) {
    const authorized=authorizeWorkspaceActions('Выполни действие без точного указания объекта',[candidate],extended,null)
    assert.equal(authorized.length,1,candidate.kind)
    assert.equal(authorized[0].payload.boardId,'test',candidate.kind)
  }
  assert.deepEqual(authorizeWorkspaceActions('Соедини этапы',[
    action('linkStages',{from:'active-stage',to:'foreign-stage'}),
  ],extended,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Перенеси этап на другую ветку',[
    action('moveMilestone',{id:'active-stage',branch:'foreign-branch'}),
  ],extended,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Создай задачу на доске Тестовая',[
    action('createTask',{title:'Новая задача',type:'TASK_DAY'}),
  ],extended,null),[
    action('createTask',{title:'Новая задача',type:'TASK_DAY',boardId:'test'}),
  ])
  assert.deepEqual(authorizeWorkspaceActions('Создай этап в ветке Чужая ветка на доске Тестовая',[
    action('createMilestone',{title:'Этап',branch:'Чужая ветка'}),
  ],extended,null),[
    action('createMilestone',{title:'Этап',branch:'Чужая ветка',boardId:'test'}),
  ])
  assert.deepEqual(authorizeWorkspaceActions('Создай задачу',[action('createTask',{title:'Без доски',type:'TASK_DAY'})],null,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Создай этап',[action('createMilestone',{title:'Без доски'})],null,null),[])
})

test('authenticated H3 mocked provider and DB: real board action, confirmation bound to scope and no replay',async t=>{
  const oldEnv={...process.env}, oldFetch=globalThis.fetch, oldConfig=globalThis.useRuntimeConfig, oldError=globalThis.createError, oldQuery=pg.Pool.prototype.query
  t.after(()=>{globalThis.fetch=oldFetch;globalThis.useRuntimeConfig=oldConfig;globalThis.createError=oldError;pg.Pool.prototype.query=oldQuery;for(const k of Object.keys(process.env))if(!(k in oldEnv))delete process.env[k];Object.assign(process.env,oldEnv)})
  globalThis.createError=createError;globalThis.useRuntimeConfig=()=>({databaseUrl:'postgresql://test:test@127.0.0.1:1/test',authSessionSecret:'test-fixture-not-a-production-credential-for-signing',runtimeMode:'production'})
  Object.assign(process.env,{AI_API_KEY:'fixture',AI_MODEL:'fixture',AI_BASE_URL:'https://api.openai.com/v1',AI_NATIVE_TOOLS:'0',AI_RATE_LIMIT_USER:'50',TIMI_AI_PROVIDER:''})
  let pending=null
  pg.Pool.prototype.query=async function(sql,params=[]){const q=sql.replace(/\s+/g,' ')
    if(q.includes('FROM cof_users WHERE id =')&&q.includes('public_code, created_at'))return {rows:[{id:params[0],email:'test@example.test',provider:'google',name:'Test',public_code:'123456',created_at:'2026-01-01T00:00:00Z'}]}
    if(q.includes('SELECT expires_at FROM cof_subscriptions'))return {rows:[{expires_at:new Date(Date.now()+86400000)}]}
    if(q.includes('INSERT INTO cof_ai_pending_actions'))pending={id:params[0],chat:params[1],scope:params[2],actions:JSON.parse(params[3])}
    if(q.includes('DELETE FROM cof_ai_pending_actions') && q.includes('RETURNING actions')){if(!pending||pending.id!==params[0]||pending.chat!==params[1]||pending.scope!==params[2])return {rows:[]};const actions=pending.actions;pending=null;return {rows:[{actions}]}}
    if(q.includes('DELETE FROM cof_ai_pending_actions')&&!q.includes('RETURNING actions'))pending=null
    return {rows:[]}
  }
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts');const {sessionTokenFor}=await jiti.import('../server/utils/oauth.ts');const {resetDatabasePool}=await jiti.import('../server/utils/database.ts');t.after(resetDatabasePool)
  const token=sessionTokenFor({id:'google:test',email:'test@example.test',name:'Test',avatar:'',provider:'google'})
  const app=createApp();app.use('/act',handler);const server=createServer(toNodeListener(app));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
  const queue=[action('createBoard',{name:'Работа'}),action('updateBoard',{id:'test',name:'Проект'}),action('deleteBoard',{id:'test'}),action('deleteBoard',{id:'shared'}),action('createTask',{title:'Зарядка',type:'HABIT'}),action('createHabit',{title:'Зарядка'}),action('createTask',{title:'Отчёт',type:'TASK_MONTH'})]
  globalThis.fetch=async (target,options)=>{assert.equal(new URL(String(target)).hostname,'api.openai.com');const result=queue.shift();assert.ok(result,'unexpected model call');return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({message:'Предлагаю указанное изменение.',actions:[result]})}}]})}
  const send=async (text,snapshot=scope)=>{const response=await oldFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({text,snapshot,chatId:'workspace-test'})});const value=await response.json();assert.equal(response.status,200,JSON.stringify(value));return value.reply}
  assert.equal((await send('Создай доску Работа')).actions[0].kind,'createBoard')
  assert.equal((await send('Переименуй доску Тестовая в Проект')).actions[0].kind,'updateBoard')
  const proposed=await send('Удали доску Тестовая');assert.equal(proposed.actions.length,0);assert.ok(proposed.question);assert.ok(pending)
  assert.equal((await send('Подтверждаю действие')).actions[0].payload.id,'test');assert.equal(pending,null)
  assert.deepEqual((await send('Подтверждаю действие')).actions,[])
  assert.deepEqual((await send('Удали доску Общая')).actions,[])
  assert.deepEqual((await send('Создай доску Работа',{...scope,activeBoardOnly:true})).actions,[])
  assert.equal((await send('Создай привычку зарядка ежедневно')).actions[0].kind,'createHabit')
  assert.equal((await send('Создай задачу отчёт на месяц')).actions[0].payload.type,'TASK_MONTH')
  assert.deepEqual((await send('Создай привычку зарядка еженедельно')).actions,[])
  const viewerScope={...scope,activeBoard:{id:'shared',name:'Общая'},readOnly:true}
  queue.push(action('deleteBoard',{id:'test'}))
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  assert.equal((await send('Подтверждаю действие',viewerScope)).actions[0].payload.id,'test')
  queue.push(action('deleteBoard',{id:'test'}))
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  pending.actions=[action('archiveTask',{id:'shared-task',boardId:'shared'})] // a viewer role cannot mutate its shared board
  assert.deepEqual((await send('Подтверждаю действие',viewerScope)).actions,[])
  assert.equal(queue.length,0)
})