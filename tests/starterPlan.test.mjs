import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { localStarterPlan, previewFromReply, starterBoardRequest, starterLimits } from '../utils/starterPlan.ts'

const stages = [
  { title: '  Первый   этап ', tasks: ['Начать\n работу', 'Лишняя задача'], id: 'foreign' },
  { title: 'Второй', tasks: ['Проверить'] },
  { title: 'Третий', tasks: ['Завершить'] },
]

function response(items) {
  return { reply: { actions: [
    { kind: 'createTask', payload: { title: 'Постороннее действие' } },
    { kind: 'createBoardPlan', payload: { name: 'Чужая цель', stages: items, boardId: 'other' } },
  ] } }
}

test('starter preview keeps the user goal and only three visible steps with one task each', () => {
  const reply = response([...stages, { title: 'Дополнительный', tasks: ['Другое'] }])
  assert.deepEqual(previewFromReply('  Моя   цель ', reply), {
    goal: 'Моя цель',
    stages: [
      { title: 'Первый этап', task: 'Начать работу' },
      { title: 'Второй', task: 'Проверить' },
      { title: 'Третий', task: 'Завершить' },
    ],
  })
})

test('starter preview declines incomplete, malformed or sensitive content as a whole', () => {
  for (const reply of [
    null, {}, { reply: { actions: [{ kind: 'createTask', payload: { stages } }] } },
    response(stages.slice(0, 2)), response(null),
  ]) assert.equal(previewFromReply('Цель', reply), null)

  for (const item of [
    null, { title: 'Этап', tasks: [] }, { title: 'Этап', tasks: [42] },
    { title: '  ', tasks: ['Дело'] }, { title: 'Этап', tasks: ['user@example.org'] },
    { title: 'а'.repeat(starterLimits.title + 1), tasks: ['Дело'] },
    { title: 'Этап', tasks: ['б'.repeat(starterLimits.task + 1)] },
  ]) assert.equal(previewFromReply('Цель', response([stages[0], item, stages[2]])), null)

  for (const goal of ['', ' ', 'Пароль', 'я'.repeat(starterLimits.goal + 1)]) {
    assert.equal(previewFromReply(goal, response(stages)), null)
  }
})

test('offline plans cover all example goals and a maximum-length custom goal within editor limits', () => {
  const goals = ['Запустить свой проект', 'Заговорить на английском', 'Вернуться в форму', 'я'.repeat(starterLimits.goal)]
  const plans = goals.map(localStarterPlan)
  assert.equal(new Set(plans.map(plan => plan.stages[0].task)).size, goals.length)
  plans.forEach(({ goal, stages }, i) => {
    assert.equal(goal, goals[i])
    assert.equal(stages.length, 3)
    for (const { title, task } of stages) {
      assert.ok(title.trim() && title.length <= starterLimits.title)
      assert.ok(task.trim() && task.length <= starterLimits.task)
    }
  })
})

test('the first plan is offered only inside the signed-in, non-demo app and saved on acceptance', () => {
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  assert.doesNotMatch(read('pages/index.vue'), /GoalPlanner|starterPlan|\/api\/ai\/act/i)
  const app = read('pages/app.vue')
  assert.match(app, /<GoalPlanner\b[^>]*@accept="acceptPlan"/)
  assert.match(app, /const firstKey = computed\(\(\) => auth\.isAuthenticated && auth\.currentUser\?\.id && !access\.isDemo/)
  assert.match(app, /if \([^)]*!firstKey\.value \|\| access\.isDemo\) return/)
  const planner = read('components/guided/GoalPlanner.vue')
  assert.match(planner, /async function generate\(\) \{\s*if \([^)]*!auth\.isAuthenticated \|\| access\.isDemo\) return/)
  assert.match(planner, /preview \|\| localStarterPlan\(/)
})


test('board onboarding installs only into its original empty private board', async () => {
  const { runInNewContext } = await import('node:vm')
  const { default: ts } = await import('typescript')
  const source = readFileSync(new URL('../utils/installStarterPlan.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  })
  let seq = 0
  const exports = {}
  const dependencies = {
    v4: () => 'id-' + ++seq,
    useAutoLayout: () => ({ applyNetworkLayout: (nodes, edges) => ({ nodes, edges }) }),
    getLocalDateKey: () => '2026-01-01',
    planBranchLook: () => ({}),
    planStageLook: () => ({}),
  }
  runInNewContext(outputText, { exports, require: () => dependencies })
  const { installStarterPlan, targetStarterBoard } = exports
  const other = { id: 'existing', branches: [{ id: 'keep' }], edges: [] }
  const fresh = { id: 'new', branches: [], edges: [] }
  let active = other
  const boards = {
    boards: [other, fresh],
    get branches() { return active.branches },
    get edges() { return active.edges },
    getActiveBoard: () => active,
    addBoard: () => assert.fail('must not create another board'),
    updateBoard(id, update) {
      assert.equal(id, 'new')
      Object.assign(fresh, update)
    },
    touchActiveBoard() { assert.equal(active, fresh) },
  }
  const tasks = { tasks: [{ id: 'untouched' }], $patch: update => update(tasks) }
  const plan = localStarterPlan('Learn a new skill')
  assert.equal(installStarterPlan(plan, boards, tasks, { boardId: 'new' }), null)
  active = fresh
  fresh.shared = true
  assert.equal(targetStarterBoard(boards, 'new'), undefined)
  fresh.shared = false
  assert.equal(installStarterPlan(plan, boards, tasks, { boardId: 'new' }).boardId, 'new')
  assert.equal(fresh.branches[0].milestones.length, 3)
  assert.equal(fresh.edges.length, 3)
  assert.equal(tasks.tasks.length, 4)
  assert.equal(installStarterPlan(plan, boards, tasks, { boardId: 'new' }), null)
  assert.equal(tasks.tasks.length, 4)
  assert.deepEqual(other.branches, [{ id: 'keep' }])
})

test('onboarding preserves long goals rather than silently truncating the request', () => {
  const goal = 'Организовать вымышленный пикник для четырёх человек в городском парке, бюджет 1000 рублей. Составить только три простых этапа с задачами в этой тестовой доске.'
  assert.ok(goal.length > 120 && goal.length < starterLimits.goal)
  assert.equal(previewFromReply(goal, response(stages)).goal, goal)
  assert.equal(localStarterPlan(goal).goal, goal)
  const board = readFileSync(new URL('../components/guided/BoardStart.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(board, /:maxlength="starterLimits.goal"/)
  assert.match(board, /target.length > starterLimits.goal/)
})

test('board canvas fits all nodes and persists only committed drag positions', () => {
  const board = readFileSync(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
  const fit = board.slice(board.indexOf('async function fitBoardView('), board.indexOf('async function exportBoardPng('))
  assert.doesNotMatch(fit, /lastTouchedBranchId|branchesStore.branches/)
  assert.match(board, /@fit-view="fitBoardView\(\)"/)
  assert.match(board, /@node-drag-start="onNodeDragStart"/)
  assert.doesNotMatch(board, /@node-drag="onNodeDrag"/)
  assert.match(board, /dragBoardId !== branchesStore.activeBoardId/)
  assert.match(board, /branchesStore.touchActiveBoard\(\)[\s\S]*?syncNodesAndEdges\(\)[\s\S]*?saveToHistory\(\)/)
})

test('onboarding only sends the original empty board and asks the planner for one allowed action', async () => {
  const { createJiti } = await import('jiti')
  const jiti = createJiti(import.meta.url)
  const { classifyTimiIntent } = await jiti.import('../server/utils/timiIntent.ts')
  const { allowedGuideActions } = await jiti.import('../server/utils/timiGuide.ts')
  const request = starterBoardRequest('Подготовить пикник для четырёх человек', { id: 'target', name: 'Пикник' })
  assert.equal(request.snapshot.activeBoardOnly, true)
  assert.deepEqual(request.snapshot.boards, [{ id: 'target', name: 'Пикник', stages: [], branches: 0 }])
  assert.deepEqual(request.snapshot.tasks, [])
  assert.equal(classifyTimiIntent(request.text), 'planner')
  const permitted=allowedGuideActions(request.text, response(stages).reply.actions)
  assert.equal(permitted.length,1)
  assert.equal(permitted[0].kind,'createBoardPlan')
  assert.equal(permitted[0].payload.name,undefined)
  assert.equal(permitted[0].payload.boardId,undefined)
  assert.equal(permitted[0].payload.stages[0].id,undefined)
  const {authorizeWorkspaceActions}=await jiti.import('../server/utils/timiWorkspaceActions.ts')
  assert.equal(authorizeWorkspaceActions(request.text,permitted,request.snapshot,null,'new')[0].payload.boardId,'target')
  assert.deepEqual(authorizeWorkspaceActions(request.text,permitted,{...request.snapshot,tasks:[{id:'one',title:'Already exists'}]},null,'new'),[])
  assert.match(request.text, /name=null/)
})

test('starter preserves complete branches and constraints against a new board do not imply read-only', async () => {
 const { createJiti } = await import('jiti')
 const jiti = createJiti(import.meta.url)
 const { allowedGuideActions, permitsImplicitPlan, isStarterBoardPlanRequest } = await jiti.import('../server/utils/timiGuide.ts')
 const { authorizeWorkspaceActions } = await jiti.import('../server/utils/timiWorkspaceActions.ts')
 const request = starterBoardRequest('Кофейня: 6 этапов и 12 задач, две независимые ветви. Не создавай новую доску.', { id:'b',name:'QA' })
 assert.equal(isStarterBoardPlanRequest(request.text),true)
 assert.equal(permitsImplicitPlan(request.text),true)
 const parents=[-1,0,0,-1,3,3]
 const full=parents.map((parent,i)=>({title:'Stage '+i,tasks:['Task '+i+' A','Task '+i+' B'],parent}))
 const filtered=allowedGuideActions(request.text,[{kind:'createBoardPlan',payload:{name:'wrong',stages:full}}],'new')
 assert.equal(filtered.length,1)
 assert.equal(filtered[0].payload.stages.flatMap(stage=>stage.tasks).length,12)
 assert.deepEqual(filtered[0].payload.stages.map(stage=>stage.parent??-1),parents)
 assert.equal(authorizeWorkspaceActions(request.text,filtered,request.snapshot,null,'new')[0].payload.boardId,'b')
 assert.equal(permitsImplicitPlan('Продолжи выбранный этап, не создавай новую ветку отдельно снизу'),true)
 assert.equal(permitsImplicitPlan('Составь план, но не записывай его на доску'),false)
 assert.equal(permitsImplicitPlan('Не создавай новую ветку'),false)
})

test('empty board reuses the full-size mobile Timi renderer above the compact composer', async () => {
  const board = readFileSync(new URL('../components/guided/BoardStart.vue', import.meta.url), 'utf8')
  assert.match(board, /<TimiHeroOrb\s+:animated="animateOrb"/)
  assert.match(board, /&__orb-stage\s*\{[\s\S]*?container-type: size;[\s\S]*?place-items: center;/)
  assert.match(board, /&__orb\s*\{\s*inline-size: min\(100cqw, 100cqh, 520px\)/)
  assert.match(board, /&__composition\s*\{[\s\S]*?grid-template-rows: minmax\(0, 1fr\) auto;/)
  assert.match(board, /&__lower\s*\{[\s\S]*?pointer-events: auto;/)
  assert.match(board, /backdrop-filter: var\(--glass-filter\)/)
  assert.match(board, /@include hide-scrollbar/)
  assert.doesNotMatch(board, /inline-size: 7rem|inline-size: 5rem/)
})
