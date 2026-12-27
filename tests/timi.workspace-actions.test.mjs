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
    authorizeWorkspaceActions('Измени задачу Задача другой доски',[action('updateTask',{id:'foreign-task',boardId:'test',newTitle:'Обновлено'})],editableOtherBoard,null),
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
  assert.deepEqual(authorizeWorkspaceActions('Перенеси задачу Зарядка на завтра',[action('updateTask',{id:'t',type:'TASK_YEAR',dueDate:'2026-12-24'})],scope,null)[0].payload,{id:'t',type:'TASK_DAY',dueDate:'2026-12-23',boardId:'b'})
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
    authorizeWorkspaceActions('Обнови этап Чужой этап',[
      action('updateMilestone',{id:'foreign-stage',name:'Обновлённый этап'}),
    ],allBoardsSnapshot,null),
    [action('updateMilestone',{id:'foreign-stage',name:'Обновлённый этап',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Переименуй задачу «Чужая задача» на доске Тестовая',[
      action('updateTask',{title:'Чужая задача',newTitle:'Новое название'}),
    ],allBoardsSnapshot,null),
    [action('updateTask',{newTitle:'Новое название',id:'foreign-task',boardId:'test'})],
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Добавь задачи к этапу Чужой этап',[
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
    authorizeWorkspaceActions('Измени задачу Общий проект',[
      action('updateTask',{id:'multi-task',newTitle:'Обновлено'}),
    ],multiSnapshot,null),
    [action('updateTask',{id:'multi-task',newTitle:'Обновлено',boardId:'b'})],
    'ambiguous task uses the active board by default',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу Общий проект на доске Тестовая',[
      action('updateTask',{id:'multi-task',newTitle:'Не та доска',boardId:'b'}),
    ],multiSnapshot,null),
    [],
    'model-supplied active board ID cannot override an explicit target board',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу Общий проект на доске Тестовая',[
      action('updateTask',{id:'multi-task',newTitle:'Обновлено'}),
    ],multiSnapshot,null),
    [action('updateTask',{id:'multi-task',newTitle:'Обновлено',boardId:'test'})],
    'an explicit board reference overrides the active board',
  )
  assert.deepEqual(
    authorizeWorkspaceActions('Измени задачу Общий проект',[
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
    [action('createBoard',{name:'Работа'})],
    'native clients can explicitly create a personal board',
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
  assert.equal(authorizeWorkspaceActions('Перемести этап stage-id на ветку branch-id',[action('moveMilestone',{id:'stage-id',branch:'branch-id'})],partialBranches,null)[0].payload.boardId,'b')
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
    assert.deepEqual(authorizeWorkspaceActions('Выполни действие без точного указания объекта',[candidate],extended,null),[])
    const commands={updateTask:'Измени задачу Чужая задача',completeTask:'Отметь задачу Чужая задача',deleteTask:'Удали задачу Чужая задача',archiveTask:'Архивируй задачу Чужая задача',updateMilestone:'Обнови этап Чужой этап',deleteMilestone:'Удали этап Чужой этап',moveMilestone:'Перенеси этап Чужой этап на ветку Чужая ветка',addStageTasks:'Добавь задачи к этапу Чужой этап'}
    const authorized=authorizeWorkspaceActions(commands[candidate.kind],[candidate],extended,null)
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
  const receiptIds=new Set()
  const syncedState={branches:{boards:[{id:'b',name:'Основная',branches:[{id:'main',directTaskIds:['t'],milestones:[]}]},{id:'test',name:'Тестовая',branches:[]}]},tasks:{tasks:[...scope.tasks,{id:'h',title:'Зарядка',type:'HABIT'}]}}
  pg.Pool.prototype.query=async function(sql,params=[]){const q=sql.replace(/\s+/g,' ')
    if(q.includes('FROM cof_users WHERE id =')&&q.includes('public_code, created_at'))return {rows:[{id:params[0],email:'test@example.test',provider:'google',name:'Test',public_code:'123456',created_at:'2026-01-01T00:00:00Z'}]}
    if(q.includes('INSERT INTO cof_ai_action_receipts')&&q.includes('RETURNING request_hash')) {const key=params[0]+':'+params[1];if(receiptIds.has(key))return {rows:[]};receiptIds.add(key);return {rows:[{request_hash:params[1]}]}}
    if(q.includes('FROM cof_sync_state WHERE user_id =')) return {rows:[{payload:syncedState}]}
    if(q.includes('FROM cof_shared_board_members m')&&q.includes("m.invite_status = 'accepted'")) return {rows:[{id:'shared',role:'viewer',owner_id:'other',name:'Общая'}]}
    if(q.includes('FROM cof_shared_boards b')&&q.includes('WHERE b.id =')) return {rows:[{id:'shared',role:'viewer',owner_id:'other',name:'Общая',payload:{branches:[],edges:[],tasks:[]}}]}
    if(q.includes('SELECT expires_at FROM cof_subscriptions'))return {rows:[{expires_at:new Date(Date.now()+86400000)}]}
    if(q.includes('INSERT INTO cof_ai_pending_actions')){pending={id:params[0],chat:params[1],scope:params[2],actions:JSON.parse(params[3])};return {rows:[{user_id:params[0]}]}}
    if(q.includes('SELECT actions FROM cof_ai_pending_actions'))return {rows:pending&&pending.id===params[0]&&pending.chat===params[1]&&pending.scope===params[2]?[{actions:pending.actions}]:[]}
    if(q.includes('DELETE FROM cof_ai_pending_actions') && q.includes('RETURNING actions')){if(!pending||pending.id!==params[0]||pending.chat!==params[1]||pending.scope!==params[2])return {rows:[]};const actions=pending.actions;pending=null;return {rows:[{actions}]}}
    if(q.includes('DELETE FROM cof_ai_pending_actions')&&!q.includes('RETURNING actions'))pending=null
    return {rows:[]}
  }
  const {default:handler}=await jiti.import('../server/api/ai/act.post.ts');const {sessionTokenFor}=await jiti.import('../server/utils/oauth.ts');const {resetDatabasePool}=await jiti.import('../server/utils/database.ts');t.after(resetDatabasePool)
  const token=sessionTokenFor({id:'google:test',email:'test@example.test',name:'Test',avatar:'',provider:'google'})
  const app=createApp();app.use('/act',handler);const server=createServer(toNodeListener(app));await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))

  const byInput = new Map([
    ['Создай доску Работа',action('createBoard',{name:'Работа'})],
    ['Переименуй доску Тестовая в Проект',action('updateBoard',{id:'test',name:'Проект'})],
    ['Удали доску Тестовая',action('deleteBoard',{id:'test'})],
    ['Удали доску Общая',action('deleteBoard',{id:'shared'})],
    ['Создай привычку зарядка ежедневно',action('createTask',{title:'Зарядка',type:'HABIT'})],
    ['Создай задачу отчёт на месяц',action('createTask',{title:'Отчёт',type:'TASK_MONTH'})],
    ['Создай привычку зарядка еженедельно',action('createHabit',{title:'Зарядка'})],
    ['Обнули всю аналитику',action('resetAnalytics',{})],
    ['Удали привычку Зарядка',action('deleteTask',{id:'h'})],
  ])
  let currentText='', requestSequence=0
  const modelCalls=[]
  globalThis.fetch=async (target,options)=>{assert.equal(new URL(String(target)).hostname,'api.openai.com');const result=byInput.get(currentText);assert.ok(result,'unexpected model call: '+currentText);modelCalls.push(currentText);return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({message:'Предлагаю указанное изменение.',actions:[result],...(currentText==='Создай задачу отчёт на месяц'?{widget:{kind:'list',title:'Готово',items:[{label:'Задача создана'}]},liveWidget:'stats',infoWidgets:[{kind:'progress',title:'Задача создана',items:[{label:'Готово',number:1,total:1}]}]}:{})})}}]})}
  const send=async (text,snapshot=scope)=>{currentText=text;const response=await oldFetch('http://127.0.0.1:'+server.address().port+'/act',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({text,snapshot,...(text==='Создай задачу отчёт на месяц'?{presentation:'cof-web-v1'}:{}),chatId:'workspace-test',requestId:'00000000-0000-4000-8000-'+String(++requestSequence).padStart(12,'0')})});const value=await response.json();assert.equal(response.status,200,JSON.stringify(value));return value.reply}
  assert.equal((await send('Создай доску Работа')).actions[0].kind,'createBoard')
  assert.equal((await send('Переименуй доску Тестовая в Проект')).actions[0].kind,'updateBoard')
  const proposed=await send('Удали доску Тестовая');assert.equal(proposed.actions.length,0);assert.ok(proposed.question);assert.ok(pending)
  assert.equal((await send('Подтверждаю действие')).actions[0].payload.id,'test');assert.equal(pending,null)
  assert.deepEqual((await send('Подтверждаю действие')).actions,[])
  assert.deepEqual((await send('Удали доску Общая')).actions,[])
  assert.deepEqual((await send('Создай доску Работа',{...scope,activeBoardOnly:true})).actions,[])
  assert.equal((await send('Создай привычку зарядка ежедневно')).actions[0].kind,'createHabit')
  const pendingTask = await send('Создай задачу отчёт на месяц')
  assert.equal(pendingTask.actions[0].payload.type,'TASK_MONTH')
  assert.match(pendingTask.message,/ещё не подтверждены/)
  assert.equal(pendingTask.widget,null)
  assert.equal(pendingTask.infoWidgets,undefined)
  assert.equal(pendingTask.liveWidget,undefined)
  assert.deepEqual((await send('Создай привычку зарядка еженедельно')).actions,[])
  const viewerScope={...scope,activeBoard:{id:'shared',name:'Общая'},readOnly:true}
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  assert.equal((await send('Подтверждаю действие',viewerScope)).actions[0].payload.id,'test')
  assert.ok((await send('Удали доску Тестовая',viewerScope)).question)
  pending.actions=[action('archiveTask',{id:'shared-task',boardId:'shared'})] // a viewer role cannot mutate its shared board
  assert.deepEqual((await send('Подтверждаю действие',viewerScope)).actions,[])
  const personalScope={...scope,activeBoard:null,activeBoardOnly:false,accountOnly:true,boards:[],activeBoardBranches:[]}
  const reset=await send('Обнули всю аналитику',personalScope)
  assert.ok(reset.question)
  assert.equal(reset.actions.length,0)
  assert.ok(pending)
  assert.deepEqual((await send('Подтверждаю действие',personalScope)).actions,[action('resetAnalytics',{})])
  assert.deepEqual((await send('Подтверждаю действие',personalScope)).actions,[])
  assert.deepEqual((await send('Удали привычку Зарядка',personalScope)).actions,[])
  assert.deepEqual((await send('Подтверждаю действие',personalScope)).actions,[action('deleteTask',{id:'h'})])
  assert.ok(modelCalls.includes('Создай доску Работа'))
  assert.ok(modelCalls.includes('Переименуй доску Тестовая в Проект'))
})
test('account tools work without a board, keep task and habit IDs separate, and protect shared graphs', async () => {
  const {accountWorkspaceIntent,isAccountWorkspaceConfirmation}=await jiti.import('../shared/timiWorkspaceIntent.ts')
  const {executeTimiTool}=await jiti.import('../server/utils/timiTools.ts')
  const account={...scope,activeBoard:null,activeBoardOnly:false,accountOnly:true,boards:[],activeBoardBranches:[]}
  assert.equal(accountWorkspaceIntent('Удали привычку Зарядка'),'habit')
  assert.equal(accountWorkspaceIntent('Удалить привычку Зарядка'),null)
  assert.equal(accountWorkspaceIntent('Обнули всю аналитику'),'analytics')
  assert.equal(accountWorkspaceIntent('Удали задачу Зарядка на текущей доске'),null)
  assert.equal(isAccountWorkspaceConfirmation('Подтверждаю действие','Обнули всю аналитику','Подтверди эти изменения?'),true)
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTask',{id:'h'})],account,null),[action('deleteTask',{id:'h'})])
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTask',{id:'t'})],account,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Удали привычку Зарядка',[action('deleteTasks',{})],account,null),[])
  const habitBulk=authorizeWorkspaceActions('Удали все привычки',[action('deleteTasks',{})],account,null)
  assert.deepEqual(prepareConfirmation(habitBulk,account).actions[0].payload.ids,['h'])
  assert.deepEqual(authorizeWorkspaceActions('Обнули всю аналитику',[action('updateTask',{id:'t',newTitle:'Wrong'})],account,null),[])
  assert.ok(prepareConfirmation([action('resetAnalytics',{})],account))
  assert.equal(prepareConfirmation([action('resetAnalytics',{})],{...account,activeBoardOnly:true}),null)
  const graph={...scope,activeBoardOnly:true,activeBoardBranches:[{id:'branch',name:'Проект'}],boards:[{id:'b',name:'Основная',role:'owner',shared:false,stages:[{id:'stage',title:'Этап'}]}]}
  assert.deepEqual(authorizeWorkspaceActions('Удали ветку Проект',[action('deleteBranch',{id:'other'})],graph,null),[])
  assert.ok(prepareConfirmation([action('deleteBranch',{id:'branch'})],graph))
  assert.deepEqual(authorizeWorkspaceActions('Удали этап',[action('deleteMilestone',{id:'other'})],graph,null),[])
  assert.equal(needsActionConfirmation([action('deleteMilestone',{id:'stage'})],'Удали этап'),true)
  assert.ok(prepareConfirmation([action('deleteMilestone',{id:'stage'})],graph))
  assert.equal(needsActionConfirmation([action('deleteTask',{id:'h'})],'Удали привычку'),true)
  const transferScope={...graph,activeBoardOnly:false,boards:[...graph.boards,{id:'dest',name:'Работа',role:'owner',shared:false}]}
  const transfer=action('moveBranchToBoard',{id:'branch',targetBoardId:'dest'})
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],transferScope,null),[transfer])
  assert.ok(prepareConfirmation([transfer],transferScope))
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],{...transferScope,activeBoardOnly:true},null),[])
  const sharedDestination={...transferScope,boards:transferScope.boards.map(board=>board.id==='dest'?{...board,shared:true}:board)}
  assert.equal(prepareConfirmation([transfer],sharedDestination),null)
  assert.deepEqual(authorizeWorkspaceActions('Перенеси ветку Проект на доску Работа',[transfer],sharedDestination,null),[])
  const restoredScope={...account,deletedTasks:[{id:'trash',title:'Старое дело',type:'TASK_DAY'}],tasks:[{id:'a',title:'Архив',type:'TASK_DAY',archived:true},{id:'d',title:'Готовая',type:'TASK_DAY',done:true}]}
  assert.deepEqual(authorizeWorkspaceActions('Восстанови задачу Старое дело из корзины',[action('restoreTask',{id:'trash'})],restoredScope,null),[action('restoreTask',{id:'trash'})])
  assert.deepEqual(authorizeWorkspaceActions('Восстанови задачу Старое дело из корзины',[action('restoreTask',{id:'outside'})],restoredScope,null),[])
  assert.deepEqual(authorizeWorkspaceActions('Верни задачу Архив из архива',[action('unarchiveTask',{id:'a'})],restoredScope,null),[action('unarchiveTask',{id:'a'})])
  assert.deepEqual(authorizeWorkspaceActions('Верни задачу Готовая в работу',[action('reopenTask',{id:'d'})],restoredScope,null),[action('reopenTask',{id:'d'})])
  const invoke=(name,args,input,snapshot)=>executeTimiTool({id:'tool-test',type:'function',function:{name,arguments:JSON.stringify(args)}},{input,snapshot,lifeProfile:[],memory:[],readOnly:false})
  assert.deepEqual((await invoke('delete_task',{task_id:'h'},'Удали привычку Зарядка',account)).action,action('deleteTask',{id:'h'}))
  assert.deepEqual((await invoke('reset_analytics',{},'Обнули всю аналитику',account)).action,action('resetAnalytics',{scope:'completion'}))
  assert.deepEqual((await invoke('move_milestone',{milestone_id:'stage',branch:'branch'},'Перенеси этап stage на ветку Проект',graph)).action,action('moveMilestone',{id:'stage',branch:'branch'}))
  assert.equal((await invoke('delete_task',{task_id:'outside'},'Удали задачу',account)).action,undefined)
})

test('operation/target and field scope reject unrelated actions',()=>{
  const wrong=action('updateTask',{id:'t',newTitle:'Вред'})
  const create=action('createTask',{title:'Купить молоко',type:'TASK_DAY'})
  assert.deepEqual(authorizeWorkspaceActions('Создай задачу Купить молоко',[wrong,create],scope,null),[action('createTask',{title:'Купить молоко',type:'TASK_DAY',boardId:'b'})])
  assert.deepEqual(authorizeWorkspaceActions('Переименуй задачу несуществующую',[wrong],scope,null),[])
  const rename=authorizeWorkspaceActions('Переименуй задачу Зарядка',[action('updateTask',{id:'t',newTitle:'Спорт',type:'TASK_YEAR',dueDate:'2027-01-01',dueTime:'01:00'})],scope,null)
  assert.deepEqual(rename,[action('updateTask',{id:'t',newTitle:'Спорт',boardId:'b'})])
  assert.deepEqual(authorizeWorkspaceActions('Создай задачу на доске Несуществующая',[create],scope,null),[])
})
test('confirmation limit rejects oversized bulk before staging',()=>{
  const tasks=Array.from({length:61},(_,i)=>({id:'bulk-'+i,title:'Задача '+i,type:'TASK_DAY',boardIds:['b']}))
  const snapshot={...scope,tasks,boards:[{...scope.boards[0],taskIds:tasks.map(t=>t.id)}]}
  assert.equal(prepareConfirmation([action('deleteTasks',{exceptTypes:['HABIT']})],snapshot),null)
  assert.equal(prepareConfirmation(tasks.map(t=>action('archiveTask',{id:t.id,boardId:'b'})),snapshot),null)
})

test('bulk archive and delete use explicit named board, never silently active board',()=>{
 const snapshot={...scope,tasks:[...scope.tasks,{id:'work-task',title:'Отчёт',type:'TASK_DAY',boardIds:['test']}],boards:scope.boards.map(b=>b.id==='test'?{...b,taskIds:['work-task']}:b)}
 assert.deepEqual(bulkArchiveActions(snapshot,'Архивируй все задачи на доске ТЕСТОВАЯ'),[action('archiveTask',{id:'work-task',boardId:'test'})])
 assert.deepEqual(bulkArchiveActions(snapshot,'Архивируй все задачи на доске Неизвестная'),[])
 const candidate=authorizeWorkspaceActions('Удали все задачи на доске Тестовая',[action('deleteTasks',{})],snapshot,null)
 assert.deepEqual(prepareConfirmation(candidate,snapshot).actions,[action('deleteTask',{id:'work-task',boardId:'test'})])
 assert.deepEqual(authorizeWorkspaceActions('Удали все задачи на доске Несуществующая',[action('deleteTasks',{})],snapshot,null),[])
})
