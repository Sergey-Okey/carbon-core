import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import { useTimi } from '~/composables/useTimi'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUserStore } from '~/stores/user.store'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

const NOW = new Date(2026, 10, 13, 12).getTime()
const YESTERDAY = new Date(2026, 10, 12, 12).getTime()
const REMAINING_TITLE = 'Другая строка отчёта'
type AgentAction = { kind: string, payload: Record<string, unknown> }
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value))

async function apply(actions: AgentAction[]) {
  vi.mocked($fetch).mockResolvedValue({
    chatId: 'undo-test',
    reply: { message: 'Готово', question: null, options: [], actions },
    persisted: false,
    memory: [],
  } as never)
  const timi = useTimi()
  await timi.send(actions.some(action => action.kind === 'deleteBoard') ? 'Удали доски из запроса' : 'выполни действия')
  await flushPromises()
  expect(timi.status.value).toBe('idle')
  expect(timi.appliedActions.value).toHaveLength(actions.length)
  return timi
}

async function applyWithRemainder(action: AgentAction) {
  const timi = await apply([
    action,
    { kind: 'createHabit', payload: { title: REMAINING_TITLE } },
  ])
  const [report, remaining] = timi.appliedActions.value
  expect(report.undoable).toBe(true)
  expect(report.id).not.toBe(remaining.id)
  return {
    undo: async () => {
      timi.undoAppliedAction(report.id)
      await flushPromises()
      expect(timi.appliedActions.value).toEqual([remaining])
      expect(useTasksStore().tasks.some((task) => task.title === REMAINING_TITLE)).toBe(true)
    },
  }
}

function completionState() {
  const tasks = useTasksStore()
  const user = useUserStore()
  return copy({
    log: tasks.completionLog,
    history: tasks.completedTasksHistory,
    count: user.completedTasksCount,
    points: user.leaguePoints,
  })
}

describe('useTimi: недостающие типы отмены', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    Object.assign(useAuthStore(), { currentUser: { id: 'timi-unit-user' }, isAuthenticated: true, authMode: 'local' })
    useBranchesStore().ensureBoardsHydrated()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    useTimi().clear()
  })

  afterEach(() => {
    useTimi().clear()
    vi.mocked($fetch).mockReset()
    vi.useRealTimers()
  })

  it('возвращает только удалённую задачу с тем же id и полями, не очищая корзину', async () => {
    const tasks = useTasksStore()
    const target = tasks.addTask({
      title: 'Вернуть меня', type: 'TASK_DAY', tagIds: [],
      description: 'Описание', targetDate: '2026-11-15', targetTime: '10:00',
    })!
    const previous = copy(target)
    const oldDeleted = tasks.addTask({ title: 'Раньше удалено', type: 'TASK_WEEK', tagIds: [] })!
    tasks.deleteTask(oldDeleted.id)
    const trashBefore = copy(tasks.deletedTasks)
    const statsBefore = completionState()
    const { undo } = await applyWithRemainder({ kind: 'deleteTask', payload: { id: target.id } })
    expect(tasks.tasks.some((task) => task.id === target.id)).toBe(false)
    expect(tasks.deletedTasks.some((task) => task.id === target.id)).toBe(true)

    await undo()

    expect(tasks.tasks.find((task) => task.id === target.id)).toEqual({ ...previous, updatedAt: NOW })
    expect(tasks.deletedTasks).toEqual(trashBefore)
    expect(completionState()).toEqual(statsBefore)
  })

  it('возвращает всю удалённую пачку, сохраняя привычки, архив и выполненные задачи', async () => {
    const tasks = useTasksStore()
    const first = tasks.addTask({ title: 'Первая', type: 'TASK_DAY', tagIds: [] })!
    const second = tasks.addTask({ title: 'Вторая', type: 'TASK_WEEK', tagIds: [] })!
    const habit = tasks.addTask({ title: 'Привычка', type: 'HABIT', tagIds: [] })!
    const archived = tasks.addTask({ title: 'Архив', type: 'TASK_MONTH', tagIds: [], archivedAt: NOW })!
    const done = tasks.addTask({ title: 'Готовая', type: 'TASK_YEAR', tagIds: [] })!
    tasks.completeTask(done.id)
    const untouched = copy([habit, archived, done])
    const deleted = copy([first, second])
    const statsBefore = completionState()
    const { undo } = await applyWithRemainder({ kind: 'deleteTasks', payload: { ids: [first.id, second.id] } })
    expect(tasks.deletedTasks.map((task) => task.id).sort()).toEqual([first.id, second.id].sort())
    expect(tasks.tasks.filter((task) => [first.id, second.id].includes(task.id))).toEqual([])

    await undo()

    for (const task of deleted) {
      expect(tasks.tasks.find((item) => item.id === task.id)).toEqual({ ...task, updatedAt: NOW })
    }
    for (const task of untouched) expect(tasks.tasks.find((item) => item.id === task.id)).toEqual(task)
    expect(tasks.deletedTasks).toEqual([])
    expect(completionState()).toEqual(statsBefore)
  })

  it.each([true, false])('восстанавливает доску, граф и выбор доски (удалена активная: %s)', async (active) => {
    const branches = useBranchesStore()
    const originalBoardId = branches.activeBoardId
    const board = branches.addBoard({ name: 'Удаляемая доска' })!
    const branch = branches.addBranch('Цель', 'target')
    const milestone = branches.addMilestone(branch.id, 'Этап')
    await flushPromises()
    const before = copy(branches.boards.find((item) => item.id === board.id)!)
    if (!active) branches.setActiveBoard(originalBoardId)
    const activeBefore = branches.activeBoardId
    const { undo } = await applyWithRemainder({ kind: 'deleteBoard', payload: { id: board.id } })
    expect(branches.boards.some((item) => item.id === board.id)).toBe(false)

    await undo()

    expect(branches.activeBoardId).toBe(activeBefore)
    const restored = branches.boards.find((item) => item.id === board.id)!
    expect(restored).toMatchObject({ id: board.id, name: before.name, branches: before.branches, edges: before.edges })
    if (active) {
      expect(branches.branches.flatMap((item) => item.milestones).map((item) => item.id)).toContain(milestone.id)
      expect(branches.edges).toEqual(before.edges)
    }
  })

  it('отмена одной из двух удалённых досок не возвращает другую удалённую доску', async () => {
    const branches = useBranchesStore()
    const first = branches.addBoard({ name: 'Первая' })!
    const second = branches.addBoard({ name: 'Вторая' })!
    const timi = await apply([
      { kind: 'deleteBoard', payload: { id: first.id } },
      { kind: 'deleteBoard', payload: { id: second.id } },
    ])
    const [firstRow, secondRow] = timi.appliedActions.value
    expect(branches.boards.some((board) => board.id === first.id || board.id === second.id)).toBe(false)

    timi.undoAppliedAction(firstRow.id)
    await flushPromises()

    expect(timi.appliedActions.value).toEqual([secondRow])
    expect(branches.boards.some((board) => board.id === first.id)).toBe(true)
    expect(branches.boards.some((board) => board.id === second.id)).toBe(false)
  })

  it('восстанавливает удалённый этап с полями, привязкой задачи и связями графа', async () => {
    const tasks = useTasksStore()
    const branches = useBranchesStore()
    const task = tasks.addTask({ title: 'Задача этапа', type: 'TASK_WEEK', tagIds: [] })!
    const branch = branches.addBranch('Цель', 'target')
    const target = branches.addMilestone(branch.id, 'Первый этап')
    branches.updateMilestone(target.id, { description: 'Сохранить', taskIds: [task.id], status: 'active' })
    branches.addMilestone(branch.id, 'Следующий этап')
    const before = copy(branches.branches.find((item) => item.id === branch.id)!.milestones)
    const edgesBefore = copy(branches.edges)
    expect(edgesBefore.some((edge) => edge.target === target.id)).toBe(true)
    const { undo } = await applyWithRemainder({ kind: 'deleteMilestone', payload: { id: target.id } })
    expect(branches.branches.find((item) => item.id === branch.id)!.milestones).toHaveLength(1)
    expect(branches.edges.some((edge) => edge.source === target.id || edge.target === target.id)).toBe(false)

    await undo()

    expect(branches.branches.find((item) => item.id === branch.id)!.milestones).toEqual(before)
    expect(tasks.tasks.some((item) => item.id === task.id)).toBe(true)
    expect(branches.edges).toEqual(edgesBefore)
  })

  it.each([false, true])('restores connected milestones independently in either undo order (reverse: %s)', async (reverse) => {
    const branches = useBranchesStore()
    const branch = branches.addBranch('Goal', 'target')
    const first = branches.addMilestone(branch.id, 'First')
    const second = branches.addMilestone(branch.id, 'Second')
    const before = copy(branch.milestones)
    const edgesBefore = copy(branches.edges)
    const timi = await apply([
      { kind: 'deleteMilestone', payload: { id: first.id } },
      { kind: 'deleteMilestone', payload: { id: second.id } },
    ])
    const rows = [...timi.appliedActions.value]
    const order = reverse ? [1, 0] : [0, 1]

    timi.undoAppliedAction(rows[order[0]].id)
    await flushPromises()
    expect(branch.milestones.map((item) => item.id)).toEqual([before[order[0]].id])
    expect(timi.appliedActions.value).toEqual([rows[order[1]]])
    expect(branches.edges.every((edge) =>
      [branch.id, before[order[0]].id].includes(edge.source)
      && [branch.id, before[order[0]].id].includes(edge.target),
    )).toBe(true)

    timi.undoAppliedAction(rows[order[1]].id)
    await flushPromises()
    expect(branches.edges).toEqual(edgesBefore)
    expect(branch.milestones).toEqual(before)
    expect(timi.appliedActions.value).toEqual([])
  })

  it('preserves a board undo while the board limit is full and restores only that board on retry', async () => {
    const branches = useBranchesStore()
    const deleted = branches.addBoard({ name: 'Deleted' })!
    const timi = await apply([{ kind: 'deleteBoard', payload: { id: deleted.id } }])
    const report = timi.appliedActions.value[0]
    let spare = ''
    while (branches.canAddBoard()) spare = branches.addBoard({ name: 'Other' })!.id
    const full = copy(branches.boards)

    timi.undoAppliedAction(report.id)
    await flushPromises()
    expect(timi.appliedActions.value).toEqual([report])
    expect(branches.boards).toEqual(full)

    branches.deleteBoard(spare)
    timi.undoAppliedAction(report.id)
    await flushPromises()
    expect(branches.boards.some((board) => board.id === deleted.id)).toBe(true)
    expect(branches.boards.some((board) => board.id === spare)).toBe(false)
    expect(timi.appliedActions.value).toEqual([])
  })

  it('keeps board rename undo pending after edit permission is revoked', async () => {
    const branches = useBranchesStore()
    const board = branches.addBoard({ name: 'Исходная' })!
    const timi = await apply([{
      kind: 'updateBoard',
      payload: { id: board.id, boardId: board.id, name: 'Новое название' },
    }])
    const report = timi.appliedActions.value[0]
    expect(board.name).toBe('Новое название')

    branches.updateBoard(board.id, { shared: true, role: 'viewer' })
    timi.undoAppliedAction(report.id)
    await flushPromises()

    expect(board.name).toBe('Новое название')
    expect(timi.appliedActions.value).toContain(report)
  })

  it('keeps created-task undo pending when any linked board becomes read-only', async () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const firstBoardId = branches.activeBoardId
    const timi = await apply([{
      kind: 'createTask',
      payload: { title: 'Созданная задача', type: 'TASK_DAY', boardId: firstBoardId },
    }])
    const created = tasks.tasks.find(task => task.title === 'Созданная задача')!
    const report = timi.appliedActions.value[0]
    expect(created).toBeTruthy()

    const second = branches.addBoard({ name: 'Вторая доска' })!
    branches.withBoardContext(second.id, () => branches.linkTaskToActiveBoard(created.id))
    branches.updateBoard(second.id, { shared: true, role: 'viewer' })
    timi.undoAppliedAction(report.id)
    await flushPromises()

    expect(tasks.tasks.some(task => task.id === created.id)).toBe(true)
    expect(timi.appliedActions.value).toContain(report)
  })

  it('keeps task undo pending when any linked board becomes read-only', async () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Старая задача', type: 'TASK_DAY', tagIds: [] })!
    const firstBoardId = branches.activeBoardId
    branches.linkTaskToActiveBoard(task.id)
    const second = branches.addBoard({ name: 'Вторая доска' })!
    branches.withBoardContext(second.id, () => branches.linkTaskToActiveBoard(task.id))

    const timi = await apply([{
      kind: 'updateTask',
      payload: { id: task.id, boardId: firstBoardId, newTitle: 'Новое название' },
    }])
    const report = timi.appliedActions.value[0]
    expect(task.title).toBe('Новое название')

    branches.updateBoard(second.id, { shared: true, role: 'viewer' })
    timi.undoAppliedAction(report.id)
    await flushPromises()

    expect(task.title).toBe('Новое название')
    expect(timi.appliedActions.value).toContain(report)
  })

  it('keeps completion undo pending when any linked board becomes read-only', async () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Задача', type: 'TASK_DAY', tagIds: [] })!
    const firstBoardId = branches.activeBoardId
    branches.linkTaskToActiveBoard(task.id)
    const second = branches.addBoard({ name: 'Вторая доска' })!
    branches.withBoardContext(second.id, () => branches.linkTaskToActiveBoard(task.id))

    const timi = await apply([{ kind: 'completeTask', payload: { id: task.id, boardId: firstBoardId } }])
    const report = timi.appliedActions.value[0]
    expect(task.done).toBe(true)

    branches.updateBoard(second.id, { shared: true, role: 'viewer' })
    timi.undoAppliedAction(report.id)
    await flushPromises()

    expect(task.done).toBe(true)
    expect(timi.appliedActions.value).toContain(report)
  })

  it('undoes a milestone on its original board while preserving the currently selected board', async () => {
    const branches = useBranchesStore()
    const boardId = branches.activeBoardId
    const branch = branches.addBranch('Goal', 'target')
    const milestone = branches.addMilestone(branch.id, 'Stage')
    const timi = await apply([{ kind: 'deleteMilestone', payload: { id: milestone.id } }])
    const report = timi.appliedActions.value[0]
    const other = branches.addBoard({ name: 'Other' })!

    timi.undoAppliedAction(report.id)
    await flushPromises()

    expect(branches.activeBoardId).toBe(other.id)
    expect(timi.appliedActions.value).toEqual([])
    branches.setActiveBoard(boardId)
    expect(branches.branches[0].milestones.map((item) => item.id)).toEqual([milestone.id])
    expect(branches.edges.some((edge) => edge.target === milestone.id)).toBe(true)
    branches.setActiveBoard(other.id)
    expect(branches.activeBoardId).toBe(other.id)
  })

  it.each([
    { kind: 'createTask', type: 'TASK_DAY' },
    { kind: 'createHabit', type: 'HABIT' },
  ])('отменяет $kind по id, не удаляя одноимённую старую задачу', async ({ kind, type }) => {
    const tasks = useTasksStore()
    const existing = tasks.addTask({ title: 'Одинаковое имя', type: 'TASK_WEEK', tagIds: [] })!
    const before = copy(existing)
    const statsBefore = completionState()
    const { undo } = await applyWithRemainder({ kind, payload: { title: existing.title } })
    const created = tasks.tasks.find((task) => task.title === existing.title && task.id !== existing.id)!
    expect(created).toMatchObject({ type, done: false })

    await undo()

    expect(tasks.tasks.some((task) => task.id === created.id)).toBe(false)
    expect(tasks.tasks.find((task) => task.id === existing.id)).toEqual(before)
    expect(completionState()).toEqual(statsBefore)
  })

  it('отмена привычки сохраняет её прошлую отметку и чужие события, историю и очки', async () => {
    const tasks = useTasksStore()
    const habit = tasks.addTask({ title: 'Вода', type: 'HABIT', tagIds: [] })!
    vi.setSystemTime(YESTERDAY)
    tasks.completeTask(habit.id)
    vi.setSystemTime(NOW)
    const other = tasks.addTask({ title: 'Чужое выполнение', type: 'TASK_WEEK', tagIds: [] })!
    tasks.completeTask(other.id)
    const otherBefore = copy(other)
    const before = completionState()
    const { undo } = await applyWithRemainder({ kind: 'completeTask', payload: { id: habit.id } })
    expect(habit.lastCompletedAt).toBe(NOW)
    expect(tasks.completionLog).toHaveLength(before.log.length + 1)
    expect(useUserStore().leaguePoints).toBeGreaterThan(before.points)

    await undo()

    expect(tasks.tasks.find((task) => task.id === habit.id)!.lastCompletedAt).toBe(YESTERDAY)
    expect(tasks.tasks.find((task) => task.id === other.id)).toEqual(otherBefore)
    expect(completionState()).toEqual(before)
  })

  it.each([undefined, '2026-11-14'])('возвращает тип и срок %s, не откатывая незатронутое описание', async (targetDate) => {
    const tasks = useTasksStore()
    const target = tasks.addTask({ title: 'Срок', type: 'TASK_WEEK', tagIds: [], targetDate })!
    const { undo } = await applyWithRemainder({
      kind: 'updateTask', payload: { id: target.id, type: 'TASK_MONTH', dueDate: '2026-12-01' },
    })
    expect(target).toMatchObject({ type: 'TASK_MONTH', targetDate: '2026-12-01' })
    tasks.updateTask(target.id, { description: 'Изменено после ответа' })

    await undo()

    expect(target.type).toBe('TASK_WEEK')
    expect(target.targetDate).toBe(targetDate)
    expect(target.description).toBe('Изменено после ответа')
  })

  it('возвращает имя доски, не меняя выбор доски и другие строки', async () => {
    const branches = useBranchesStore()
    const id = branches.activeBoardId
    const name = branches.boards.find((board) => board.id === id)!.name
    const { undo } = await applyWithRemainder({ kind: 'updateBoard', payload: { id, name: 'Новое имя' } })
    expect(branches.boards.find((board) => board.id === id)!.name).toBe('Новое имя')

    await undo()

    expect(branches.boards.find((board) => board.id === id)!.name).toBe(name)
    expect(branches.activeBoardId).toBe(id)
  })

  it('возвращает имя, описание, задачи и статус этапа, не трогая соседний этап', async () => {
    const branches = useBranchesStore()
    const tasks = useTasksStore()
    const first = tasks.addTask({ title: 'Первая', type: 'HABIT', tagIds: [] })!
    const second = tasks.addTask({ title: 'Вторая', type: 'HABIT', tagIds: [] })!
    const branch = branches.addBranch('Цель', 'target')
    const milestone = branches.addMilestone(branch.id, 'Старое имя')
    branches.updateMilestone(milestone.id, { description: 'До', taskIds: [first.id] })
    const neighbor = copy(branches.addMilestone(branch.id, 'Сосед'))
    const before = copy(branches.branches.find((item) => item.id === branch.id)!.milestones[0])
    const { undo } = await applyWithRemainder({
      kind: 'updateMilestone',
      payload: { id: milestone.id, name: 'После', description: 'Новое описание', taskIds: [second.id], status: 'active' },
    })
    const current = () => branches.branches.find((item) => item.id === branch.id)!.milestones
    expect(current()[0]).toMatchObject({ name: 'После', description: 'Новое описание', taskIds: [first.id, second.id], status: 'active' })

    await undo()

    expect(current()[0]).toEqual(before)
    expect(current()[1]).toEqual(neighbor)
  })
  it('управляет личными задачами без активной доски и не включает общие задачи', async () => {
    const tasks = useTasksStore()
    const branches = useBranchesStore()
    const target = tasks.addTask({ title: 'Отчёт завершён', type: 'TASK_DAY', tagIds: [] })!
    tasks.completeTask(target.id)
    const shared = tasks.addTask({ title: 'Общий отчёт', type: 'TASK_WEEK', tagIds: [] })!
    shared.sharedBoardIds = ['shared-board']
    branches.activeBoardId = ''
    const timi = useTimi()
    vi.mocked($fetch).mockResolvedValue({ reply: { message: 'Удаляю', question: null, options: [], actions: [{kind:'deleteTask',payload:{id:target.id}}] }, persisted:false, memory:[] } as never)
    await timi.send('Удали задачу Отчёт завершён')
    await flushPromises()
    const request = vi.mocked($fetch).mock.calls.find(([url]) => url === '/api/ai/act')
    const body = request?.[1]?.body as { snapshot: {accountOnly?:boolean; activeBoard: unknown; tasks: Array<{id:string;done:boolean}>} }
    expect(body.snapshot.accountOnly).toBe(true)
    expect(body.snapshot.activeBoard).toBeNull()
    expect(body.snapshot.tasks).toContainEqual(expect.objectContaining({id:target.id,done:true}))
    expect(body.snapshot.tasks.some(task => task.id===shared.id)).toBe(false)
    expect(tasks.tasks.some(task => task.id===target.id)).toBe(false)
    expect(tasks.deletedTasks.some(task => task.id===target.id)).toBe(true)
    expect(tasks.tasks.some(task => task.id===shared.id)).toBe(true)
  })

  it('сброс личной истории выполняется только после подтверждения, общая задача остаётся завершённой', async () => {
    const tasks=useTasksStore()
    const branches=useBranchesStore()
    const own=tasks.addTask({title:'Личная',type:'TASK_DAY',tagIds:[]})!
    const shared=tasks.addTask({title:'Общая',type:'TASK_WEEK',tagIds:[]})!
    const habit=tasks.addTask({title:'Привычка',type:'HABIT',tagIds:[]})!
    tasks.completeTask(own.id)
    tasks.completeTask(shared.id)
    // Represents an already-completed shared record imported before access was lost.
    shared.sharedBoardIds=['shared-board']
    tasks.completeTask(habit.id)
    branches.activeBoardId=''
    const timi=useTimi()
    vi.mocked($fetch).mockResolvedValue({reply:{message:'Сбросить историю?',question:'Подтверди эти изменения?',options:[{label:'Подтверждаю действие'}],actions:[]},persisted:false,memory:[]} as never)
    await timi.send('Обнули всю аналитику')
    expect(tasks.tasks.find(task=>task.id===own.id)?.done).toBe(true)
    expect(tasks.completionLog.length).toBeGreaterThan(0)
    vi.mocked($fetch).mockResolvedValue({reply:{message:'Применяю',question:null,options:[],actions:[{kind:'resetAnalytics',payload:{}}]},persisted:false,memory:[]} as never)
    await timi.send('Подтверждаю действие')
    await flushPromises()
    const requests=vi.mocked($fetch).mock.calls.filter(([url])=>url==='/api/ai/act')
    for (const request of requests) expect((request[1]?.body as {snapshot:{accountOnly:boolean}}).snapshot.accountOnly).toBe(true)
    expect(tasks.tasks.find(task=>task.id===own.id)?.done).toBe(false)
    expect(tasks.tasks.find(task=>task.id===shared.id)?.done).toBe(true)
    expect(tasks.tasks.find(task=>task.id===habit.id)?.lastCompletedAt).toBeUndefined()
    expect(tasks.completionLog).toEqual([])
    expect(useUserStore().leaguePoints).toBe(0)
  })

  it('refuses to undo a field that was changed manually after the Timi action', async () => {
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Initial', type: 'TASK_DAY', tagIds: [] })!
    const timi = await apply([{ kind: 'updateTask', payload: { id: task.id, newTitle: 'Timi title' } }])
    const receipt = timi.appliedActions.value[0]
    tasks.updateTask(task.id, { title: 'Manual title' })
    timi.undoAppliedAction(receipt.id)
    expect(tasks.tasks.find(row => row.id === task.id)?.title).toBe('Manual title')
    expect(timi.appliedActions.value[0].undoable).toBe(false)
  })

  it('rolls back earlier writes if the second operation in a bundle fails', async () => {
    const tasks = useTasksStore()
    const before = copy(tasks.tasks)
    vi.mocked($fetch).mockResolvedValue({
      reply: { message: 'Applied', actions: [
        { kind: 'createTask', payload: { title: 'Must not remain' } },
        { kind: 'updateTask', payload: { id: 'missing', newTitle: 'No target' } },
      ] }, persisted: false,
    } as never)
    const timi = useTimi()
    await timi.send('Apply both')
    expect(tasks.tasks).toEqual(before)
    expect(timi.appliedActions.value.every(row => row.kind === 'warn')).toBe(true)
    expect(timi.messages.value.at(-1)?.text).not.toBe('Applied')
  })

  it('restores both graphs when undoing a cross-board branch transfer, without changing selected board', async () => {
    const boards = useBranchesStore()
    const source = boards.activeBoardId
    const branch = boards.addBranch('Transfer me', 'target')
    const stage = boards.addMilestone(branch.id, 'Moved stage')
    const target = boards.addBoard({ name: 'Destination' })!
    const timi = await apply([{ kind: 'moveBranchToBoard', payload: { id: branch.id, boardId: source, targetBoardId: target.id } }])
    expect(boards.boards.find(row => row.id === target.id)?.branches.some(row => row.id === branch.id)).toBe(true)
    const receipt = timi.appliedActions.value[0]
    expect(receipt.undoable).toBe(true)
    timi.undoAppliedAction(receipt.id)
    expect(boards.activeBoardId).toBe(target.id)
    expect(boards.boards.find(row => row.id === source)?.branches.find(row => row.id === branch.id)?.milestones.some(row => row.id === stage.id)).toBe(true)
    expect(boards.boards.find(row => row.id === target.id)?.branches.some(row => row.id === branch.id)).toBe(false)
  })

})
