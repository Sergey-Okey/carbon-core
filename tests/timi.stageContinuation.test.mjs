import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { createJiti } from 'jiti'
import ts from 'typescript'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '../shared/sharedAccountBinding.ts'

const jiti = createJiti(import.meta.url)
const { continuationItems, continuationPath, placeContinuation } = await jiti.import('../utils/stageContinuation.ts')
const flow = await readFile(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
const edge = (source, target) => ({ id: source + '-' + target, source, target })

test('continuation follows only the unambiguous pending path', () => {
  const active = { id: 'a', status: 'active' }
  const next = { id: 'b', status: 'pending' }
  const branch = { milestones: [active, next, { id: 'c', status: 'pending' }] }
  const edges = [edge('prev', 'a'), edge('a', 'b'), edge('other', 'unrelated')]
  const path = continuationPath(branch, active, edges)
  assert.equal(path.blocked, false)
  assert.deepEqual(path.following, [next])
  assert.deepEqual([...path.edgeIds], ['prev-a', 'a-b'])
  for (const extra of [edge('a', 'c'), edge('c', 'b'), edge('b', 'a'), edge('b', 'outside')]) {
    assert.equal(continuationPath(branch, active, [...edges, extra]).blocked, true, extra.id)
  }
  next.achieved = true
  assert.equal(continuationPath(branch, active, edges).blocked, true)
  next.achieved = false
  next.status = 'completed'
  assert.equal(continuationPath(branch, active, edges).blocked, true)
})

test('preview removes duplicates, limits stages and selects tasks within weekly capacity', () => {
  const items = continuationItems([
    null, { label: 12 }, { label: ' старт ' },
    { label: ' Анализ ', hint: ' Опрос ; лишнее' }, { label: 'АНАЛИЗ' },
    { label: 'Дизайн', hint: 'опрос' }, { label: 'Запуск', hint: 'Проверка' },
    { label: 'Отчёт' },
  ], [{ name: 'План' }], ['Старт'], 1)
  assert.deepEqual(items, [
    { title: 'Анализ', task: 'Опрос', includeTask: true, previous: 'План' },
    { title: 'Дизайн', task: '', includeTask: false, previous: undefined },
    { title: 'Запуск', task: 'Проверка', includeTask: false, previous: undefined },
  ])
})

// Exercise the actual SFC handlers with in-memory stores and a controlled AI response.
const handlers = flow.slice(flow.indexOf('function dismissStageProposals('), flow.indexOf('function undoProposal('))
const script = ts.transpileModule('let proposalRequest;\n' + handlers, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText

function board() {
  const branch = {
    id: 'branch', taskIds: ['original'],
    milestones: [
      { id: 'a', name: 'A', status: 'active' },
      { id: 'b', name: 'B', status: 'pending', taskIds: ['original'], description: 'keep' },
    ],
  }
  const history = []
  const tasks = [{ id: 'original', title: 'Original' }]
  const state = {
    AbortController, continuationItems, continuationPath, placeContinuation, SHARED_EXPECTED_ACCOUNT_HEADER,
    auth: { currentUser: { id: 'alice' }, authMode: 'cloud', cloudSessionStatus: 'verified' },
    uiStore: { activeNav: 'board' }, canEditSharedBoard: { value: true },
    stageProposals: { value: null }, weekCapacity: { value: 2 },
    branchesStore: {
      activeBoardId: 'board', branches: [branch], edges: [edge('a', 'b')],
      updateMilestone(id, patch) { Object.assign(branch.milestones.find(m => m.id === id), patch) },
      createMilestoneFromSource(id, data) {
        const stage = { ...data, id: 'new-' + branch.milestones.length }
        branch.milestones.push(stage)
        this.edges.push(edge(id, stage.id))
        return stage
      },
      flushActiveBoard() {}, getActiveBoard() {},
    },
    tasksStore: {
      tasks,
      addTask(data) {
        const task = { ...data, id: 'task-' + tasks.length }
        tasks.push(task)
        return task
      },
    },
    history: { value: history }, historyIndex: { value: -1 },
    saveToHistory(createdTasks) {
      history.push({ createdTasks })
      state.historyIndex.value++
    },
    nodes: { value: ['a', 'b', 'occupied'].map((id, i) => ({ id, x: i * 280, y: 0, width: 200, height: 150 })) },
    getBranchByNodeId: () => branch, frameOf: node => node,
    buildTimiSnapshot: () => ({}), planStageLook: () => ({}),
    watch() {}, onBeforeUnmount() {}, nextTick() {}, framePreview() {}, syncNodesAndEdges() {},
    warning(message) { state.warningMessage = message },
    async $fetch(url, { body, headers }) {
      state.request = { url, body, headers }
      return { reply: { widget: { items: [
        { label: 'B2', hint: 'First' }, { label: 'C', hint: 'Second' }, { label: 'D' },
      ] } } }
    },
  }
  runInNewContext(script, state)
  return state
}

test('stage proposal stops when cloud identity is unverified and binds a verified owner', async () => {
  const b = board()
  b.auth.cloudSessionStatus = 'unverified'
  await b.proposeStageBundles('a')
  assert.equal(b.request, undefined)
  assert.match(b.warningMessage, /аккаунт/u)
  b.auth.cloudSessionStatus = 'verified'
  await b.proposeStageBundles('a')
  assert.equal(b.request.headers[SHARED_EXPECTED_ACCOUNT_HEADER], 'alice')
  assert.ok(b.stageProposals.value)
})
test('continuation gives a useful error when the model is unavailable or rate-limited', async () => {
  for (const [statusCode, expected] of [[503, /нет ключа модели/], [429, /Слишком много запросов/]]) {
    const b = board()
    const before = JSON.stringify(b.branchesStore.branches)
    b.$fetch = async () => { throw { statusCode } }
    await b.proposeStageBundles('a')
    assert.equal(b.stageProposals.value.loading, false)
    assert.match(b.stageProposals.value.error, expected)
    assert.equal(JSON.stringify(b.branchesStore.branches), before)
  }
})

test('preview is separate from Vue Flow nodes, avoids occupied space and cancels without writes', async () => {
  assert.match(flow, /<template #zoom-pane>\s*<StagePreview [^>]*:frames="previewFrames"/)
  const b = board()
  const snapshot = () => JSON.stringify([b.branchesStore, b.tasksStore, b.nodes, b.history])
  const before = snapshot()
  await b.proposeStageBundles('a')
  assert.equal(b.request.body.snapshot.selectedStage.id, 'a')
  assert.equal(b.request.body.snapshot.followingStages[0].id, 'b')
  const { frames, items } = b.stageProposals.value
  assert.equal(items[0].previous, 'B')
  assert.equal(frames[1].id, 'b')
  assert.equal(frames[2].x, 560)
  assert.ok(frames[2].y >= 150 + 24)
  assert.equal(snapshot(), before)
  b.dismissStageProposals()
  assert.equal(b.stageProposals.value, null)
  assert.equal(snapshot(), before)
})

test('accept preserves linked tasks and details, commits the preview geometry and records one undo step', async () => {
  const b = board()
  await b.proposeStageBundles('a')
  const { frames, items } = b.stageProposals.value
  items[1].includeTask = false
  b.acceptStageProposal(items)
  b.acceptStageProposal(items)
  const stages = b.branchesStore.branches[0].milestones
  assert.deepEqual(stages.map(m => m.name), ['A', 'B2', 'C', 'D'])
  assert.equal(stages[1].description, 'keep')
  assert.deepEqual([...stages[1].taskIds], ['original', 'task-1'])
  assert.equal(stages[2].taskIds.length, 0)
  for (const i of [2, 3]) {
    assert.deepEqual({ ...stages[i].position }, { x: frames[i].x, y: frames[i].y })
    assert.deepEqual(b.branchesStore.edges[i - 1], edge(stages[i - 1].id, stages[i].id))
  }
  assert.deepEqual(b.tasksStore.tasks.map(t => t.title), ['Original', 'First'])
  assert.equal(b.history.value.length, 2)
  assert.deepEqual([...b.history.value[1].createdTasks], [b.tasksStore.tasks[1]])
})

test('discard late responses and reject stale proposals before any write', async () => {
  const late = board()
  const pending = late.proposeStageBundles('a')
  late.branchesStore.activeBoardId = 'other'
  await pending
  assert.equal(late.stageProposals.value, null)
  for (const change of [
    b => { b.branchesStore.activeBoardId = 'other' },
    b => { b.branchesStore.branches[0].id = 'other' },
    b => { b.tasksStore.tasks[0].title = 'Edited' },
    b => { b.canEditSharedBoard.value = false },
    b => { b.weekCapacity.value = 0 },
  ]) {
    const b = board()
    await b.proposeStageBundles('a')
    change(b)
    const snapshot = () => JSON.stringify([b.branchesStore, b.tasksStore, b.history])
    const before = snapshot()
    b.acceptStageProposal(b.stageProposals.value.items)
    assert.equal(b.stageProposals.value, null)
    assert.ok(b.warningMessage)
    assert.equal(snapshot(), before)
  }
})

test('typed stage proposal survives summary filtering and cannot execute changes', async () => {
  const b = board()
  await b.proposeStageBundles('a')
  const { shouldRenderSummaryWidget } = await jiti.import('../server/utils/timiContextWidget.ts')
  assert.equal(b.request.body.purpose, 'stage-continuation-preview')
  assert.equal(shouldRenderSummaryWidget(b.request.body.text), true)
  const act = await readFile(new URL('../server/api/ai/act.post.ts', import.meta.url), 'utf8')
  assert.match(act, /const canWrite = !stagePreview/)
  assert.match(act, /renderSummary = stagePreview \|\|/)
  assert.match(act, /candidate: TimiReply\) => stagePreview \? null/)
})

test('card-scoped mutations always bind to selected stage, not model branch', async () => {
  const { authorizeWorkspaceActions } = await jiti.import('../server/utils/timiWorkspaceActions.ts')
  const snapshot = {
    activeBoard: {id:'board', name:'Тест'}, activeBoardOnly:true,
    selectedCard:{id:'a',kind:'milestone',boardId:'board'},
    boards:[{id:'board',name:'Тест',stages:[{id:'a',title:'A'}],branchNodes:[{id:'x',name:'X'},{id:'y',name:'Y'}]}],
  }
  const plan = {kind:'createBoardPlan',payload:{boardId:'board',sourceStageId:'other',stages:[{title:'C',tasks:['t']},{title:'D',tasks:['u'],parent:0}]}}
  const create = {kind:'createMilestone',payload:{boardId:'board',branch:'Y',title:'Новый',tasks:['дело']}}
  const actions = authorizeWorkspaceActions('Составь план продолжения этого этапа',[plan,create],snapshot,null,'new')
  assert.equal(actions.length,2)
  assert.ok(actions.every(action=>action.payload.sourceStageId==='a'&&!action.payload.branch))
  assert.equal(authorizeWorkspaceActions('Составь план продолжения этого этапа',[plan],{...snapshot,selectedCard:{...snapshot.selectedCard,id:'missing'}},null,'new').length,0)
})

test('a branching card can suggest and accept an additional path without replacing existing siblings',async()=>{
 const b=board()
 const branch=b.branchesStore.branches[0]
 branch.milestones.push({id:'c',name:'Existing sibling',status:'pending',taskIds:[]})
 b.branchesStore.edges.push(edge('a','c'))
 const before=JSON.stringify(branch.milestones)
 const edges=JSON.stringify(b.branchesStore.edges)
 await b.proposeStageBundles('a')
 assert.equal(b.stageProposals.value.error,'')
 assert.equal(b.request.body.snapshot.followingStages.length,0)
 assert.equal(b.stageProposals.value.items[0].previous,undefined)
 assert.equal(JSON.stringify(branch.milestones),before)
 b.acceptStageProposal(b.stageProposals.value.items)
 assert.equal(JSON.stringify(branch.milestones.slice(0,3)),before)
 assert.equal(JSON.stringify(b.branchesStore.edges.slice(0,2)),edges)
 assert.equal(b.branchesStore.edges[2].source,'a')
 assert.equal(b.branchesStore.edges[2].target,branch.milestones[3].id)
})
