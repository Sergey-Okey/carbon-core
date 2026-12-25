import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import { buildTimiSnapshot, useTimi } from '~/composables/useTimi'
import { timiSyncGate } from '~/shared/timiSyncGuard'
import { useTaskFilters } from '~/composables/useTaskFilters'
import { useAuthStore } from '~/stores/auth.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useUIStore } from '~/stores/ui.store'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

const originalWidth = window.innerWidth
type AgentAction = { kind: string; payload: Record<string, unknown> }

async function apply(actions: AgentAction[]) {
  vi.mocked($fetch).mockResolvedValue({
    chatId: 'mobile-board-test',
    reply: { message: 'Ответ Тими', question: null, options: [], actions },
    persisted: false,
    memory: [],
  } as never)
  const timi = useTimi()
  await timi.send('Выполни указанное для текущей доски')
  await flushPromises()
  expect(timi.status.value).toBe('idle')
  return timi
}

function makeDeferred() {
  let resolve!: (value: unknown) => void
  const promise = new Promise(fulfill => { resolve = fulfill })
  return { promise, resolve }
}

describe('mobile web Timi works on the current board', () => {
  beforeEach(() => {
    window.innerWidth = 390
    setActivePinia(createPinia())
    Object.assign(useAuthStore(), { currentUser: { id: 'timi-unit-user' }, isAuthenticated: true, authMode: 'local' })
    useBranchesStore().ensureBoardsHydrated()
    useTimi().clear()
    useUIStore().setActiveNav('board')
  })

  afterEach(() => {
    useTimi().clear()
    window.innerWidth = originalWidth
    vi.mocked($fetch).mockReset()
  })

  it('includes standalone task records alongside board-linked tasks in the all-board snapshot', () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const linkedBoardId = boards.activeBoardId
    const linked = tasks.addTask({ title: 'Связанная задача', type: 'TASK_DAY', tagIds: [] })!
    boards.linkTaskToActiveBoard(linked.id)
    boards.addBoard({ name: 'Вторая доска' })
    const standalone = tasks.addTask({ title: 'Личная задача', type: 'TASK_WEEK', tagIds: [] })!

    const snapshot = buildTimiSnapshot(false)
    const linkedRow = snapshot.tasks.find(task => task.id === linked.id)
    const standaloneRow = snapshot.tasks.find(task => task.id === standalone.id)

    expect(linkedRow?.boardIds).toContain(linkedBoardId)
    expect(standaloneRow).toMatchObject({ onBoard: false, boardIds: [], stageIds: [] })
  })

  it('links a standalone task to an already populated board so it appears in Tasks and remains undoable', async () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const id = boards.activeBoardId
    const existing = tasks.addTask({ title: 'Существующая задача', type: 'TASK_DAY', tagIds: [] })!
    boards.linkTaskToActiveBoard(existing.id)

    const timi = await apply([{ kind: 'createTask', payload: { title: 'Новая задача' } }])
    const created = tasks.tasks.find(task => task.title === 'Новая задача')!
    expect(boards.activeBoardId).toBe(id)
    expect(boards.getActiveBoardTaskIds()).toEqual(expect.arrayContaining([existing.id, created.id]))
    expect(useTaskFilters().visibleDayTasks.value.map(task => task.id)).toContain(created.id)
    expect(useUIStore().activeNav).toBe('board')
    expect(timi.appliedActions.value[0].undoable).toBe(true)
    timi.undoAppliedAction(timi.appliedActions.value[0].id)
    await flushPromises()
    expect(boards.getActiveBoardTaskIds()).not.toContain(created.id)
  })

  it('updates a legacy task on the only board when the action carries its board id', async () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Старая задача', type: 'TASK_DAY', tagIds: [] })!

    const timi = await apply([{
      kind: 'updateTask',
      payload: { id: task.id, boardId: boards.activeBoardId, newTitle: 'Новое название' },
    }])

    expect(tasks.tasks.find(item => item.id === task.id)?.title).toBe('Новое название')
    expect(timi.appliedActions.value).toHaveLength(1)
  })

  it('updates tasks and stages on a non-active board without changing the selected board', async () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const target = boards.addBoard({ name: 'Целевая доска' })!
    const task = tasks.addTask({ title: 'Старая задача', type: 'TASK_DAY', tagIds: [] })!
    const branch = boards.withBoardContext(target.id, () => boards.addBranch('Цель', 'target'))
    if (!branch) throw new Error('Could not create target board branch')
    const stage = boards.withBoardContext(target.id, () => boards.addMilestone(branch.id, 'Старый этап'))
    if (!stage) throw new Error('Could not create target board stage')
    boards.withBoardContext(target.id, () => boards.linkTaskToActiveBoard(task.id))
    const other = boards.addBoard({ name: 'Текущая доска' })!
    expect(boards.activeBoardId).toBe(other.id)

    const timi = await apply([
      { kind: 'updateTask', payload: { id: task.id, boardId: target.id, newTitle: 'Новая задача' } },
      { kind: 'updateMilestone', payload: { id: stage.id, boardId: target.id, name: 'Новый этап' } },
      { kind: 'updateBoard', payload: { id: target.id, boardId: target.id, name: 'Переименованная доска' } },
    ])

    expect(tasks.tasks.find(item => item.id === task.id)?.title).toBe('Новая задача')
    expect(boards.boards.find(item => item.id === target.id)?.name).toBe('Переименованная доска')
    expect(boards.withBoardContext(target.id, () => boards.branches.flatMap(item => item.milestones).find(item => item.id === stage.id)?.name))
      .toBe('Новый этап')
    expect(boards.activeBoardId).toBe(other.id)
    expect(timi.appliedActions.value).toHaveLength(3)
  })

  it('adds a generated named plan to the current board while preserving the original graph', async () => {
    const boards = useBranchesStore()
    const id = boards.activeBoardId
    const count = boards.boards.length
    const previous = boards.addBranch('Прежняя ветка', 'target')
    const stage = boards.addMilestoneWithoutEdge(previous.id, 'Прежний этап')
    boards.connectNodes(previous.id, stage.id)
    const previousPosition = { ...previous.position }

    await apply([{ kind: 'createBoardPlan', payload: {
      name: 'План поездки', stages: [{ title: 'Подготовка', tasks: ['Проверить даты'] }],
    } }])
    const next = boards.branches.find(branch => branch.displayName === 'План поездки')
    expect(boards.activeBoardId).toBe(id)
    expect(boards.boards).toHaveLength(count)
    expect(boards.branches.find(branch => branch.id === previous.id)?.position).toEqual(previousPosition)
    expect(boards.edges.some(edge => edge.source === previous.id && edge.target === stage.id)).toBe(true)
    expect(next?.milestones[0].taskIds).toHaveLength(1)
    expect(useTaskFilters().visibleWeekTasks.value.map(task => task.title)).toContain('Проверить даты')
  })

  it('applies a late write to its original target board and preserves the current selection', async () => {
    window.innerWidth = 1440
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const other = boards.addBoard({ name: 'Чужая задача' })!
    const foreign = tasks.addTask({ title: 'Не менять', type: 'TASK_DAY', tagIds: [] })!
    boards.linkTaskToActiveBoard(foreign.id)
    boards.addBoard({ name: 'Другая доска' })
    const target = boards.addBoard({ name: 'Текущая доска' })!

    await apply([
      { kind: 'archiveTask', payload: { id: foreign.id } },
      { kind: 'createMilestone', payload: { title: 'Проверить погоду', tasks: ['Выбрать дату'] } },
    ])
    expect(boards.branches.flatMap(item => item.milestones)).toHaveLength(0)
    expect(tasks.tasks).not.toContainEqual(expect.objectContaining({ title: 'Новая задача' }))
    expect(tasks.tasks.find(item => item.id === foreign.id)?.archivedAt).toBeFalsy()
    expect(boards.boards).toHaveLength(4)

    const delayed = makeDeferred()
    let markRequestStarted!: () => void
    const requestStarted = new Promise<void>(resolve => { markRequestStarted = resolve })
    vi.mocked($fetch).mockImplementation((async (request: unknown) => {
      const url = String(request)
      if (url === '/api/reminders') return { reminders: [] } as never
      if (url === '/api/friends') return { friends: [] } as never
      if (url === '/api/ai/act') {
        markRequestStarted()
        return delayed.promise as never
      }
      return {} as never
    }) as unknown as typeof $fetch)
    const request = useTimi().send('Добавь задачу для текущей доски')
    await requestStarted
    boards.setActiveBoard(other.id)
    delayed.resolve({ reply: { message: 'Ответ', question: null, options: [], actions: [
      { kind: 'createTask', payload: { title: 'Опоздавшая задача' } },
    ] }, persisted: false })
    await request
    const lateTask = tasks.tasks.find(item => item.title === 'Опоздавшая задача')!
    expect(lateTask).toBeTruthy()
    expect(boards.getTaskBoardIds(lateTask.id)).toContain(target.id)
    expect(boards.activeBoardId).toBe(other.id)
  })

  it('does not apply an action bundle that would create a different board', async () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const id = boards.activeBoardId
    const count = boards.boards.length

    const timi = await apply([
      { kind: 'createBoard', payload: { name: 'Не создавать' } },
      { kind: 'createTask', payload: { title: 'Не переносить на текущую доску' } },
    ])
    expect(boards.activeBoardId).toBe(id)
    expect(boards.boards).toHaveLength(count)
    expect(tasks.tasks.some(task => task.title === 'Не переносить на текущую доску')).toBe(false)
    expect(timi.appliedActions.value[0].kind).toBe('warn')
  })
  it('refuses an older write if the referenced task changed during the network request', async () => {
    const boards = useBranchesStore()
    const tasks = useTasksStore()
    const task = tasks.addTask({ title: 'Initial', type: 'TASK_DAY', tagIds: [] })!
    boards.linkTaskToActiveBoard(task.id)
    const delayed = makeDeferred()
    let started!: () => void
    const began = new Promise<void>(resolve => { started = resolve })
    vi.mocked($fetch).mockImplementation((async (request: unknown) => {
      if (String(request) === '/api/ai/act') { started(); return delayed.promise }
      return {}
    }) as unknown as typeof $fetch)
    const timi = useTimi()
    const request = timi.send('Change the task')
    await began
    tasks.updateTask(task.id, { title: 'Manual edit' })
    delayed.resolve({ reply: { message: 'Changed', actions: [{ kind: 'updateTask', payload: { id: task.id, newTitle: 'Stale' } }] }, persisted: false })
    await request
    expect(tasks.tasks.find(row => row.id === task.id)?.title).toBe('Manual edit')
    expect(timi.appliedActions.value.every(row => row.kind === 'warn')).toBe(true)
  })

  it('clearing conversation cannot silently continue the previous server chat', async () => {
    const timi = useTimi()
    vi.mocked($fetch).mockResolvedValue({ chatId: 'old-server-id', reply: { message: 'Done' }, persisted: true } as never)
    await timi.send('First chat')
    expect(timi.chats.value[0].serverId).toBe('old-server-id')
    timi.clear()
    expect(timi.chats.value[0].serverId).toBeUndefined()
    expect(timi.messages.value).toHaveLength(0)
    await timi.send('New chat')
    const requests = vi.mocked($fetch).mock.calls.filter(row => row[0] === '/api/ai/act')
    const body = requests.at(-1)?.[1]?.body as { chatId?: string }
    expect(body.chatId).not.toBe('old-server-id')
  })

  it('only reports cloud persistence after the server verifies the specific receipt', async () => {
    const publish = vi.fn(async () => 'persisted' as const)
    const unregister = timiSyncGate.register(publish, async () => 'a'.repeat(64))
    vi.mocked($fetch).mockImplementation((async (request: unknown, options?: { body?: { requestId?: string } }) => {
      if (String(request) === '/api/ai/act') return {
        reply: { message: 'Model assertion', actions: [{ kind: 'createTask', payload: { title: 'Verified task' } }] },
        persisted: true, actionReceipt: { requestId: options?.body?.requestId, status: 'pending' },
      }
      if (String(request) === '/api/ai/receipt') return { status: 'verified', verifiedCount: 1, total: 1 }
      return {}
    }) as unknown as typeof $fetch)
    const timi = useTimi()
    await timi.send('Create task')
    const answer = timi.messages.value.at(-1)
    expect(answer?.receiptStatus).toBe('verified')
    expect(answer?.text).toBe('Изменения сохранены и проверены на сервере.')
    expect(vi.mocked($fetch).mock.calls.filter(row => row[0] === '/api/ai/receipt')).toHaveLength(1)
    expect(publish).toHaveBeenCalledWith('timi-unit-user', expect.any(String), 'a'.repeat(64))
    unregister()
  })

  it('preserves a newer manual edit after tagged cloud conflict and blocks ordinary sync', async () => {
    const tasks = useTasksStore()
    const original = tasks.addTask({ title: 'Initial', type: 'TASK_DAY', tagIds: [] })!
    useBranchesStore().linkTaskToActiveBoard(original.id)
    const publish = vi.fn(async () => {
      // The tagged body has been frozen when a later manual edit takes place.
      tasks.updateTask(original.id, { description: 'Manual edit' })
      return 'conflict' as const
    })
    const unregister = timiSyncGate.register(publish, async () => 'b'.repeat(64))
    vi.mocked($fetch).mockImplementation((async (request: unknown, options?: { body?: { requestId?: string } }) => {
      if (String(request) === '/api/ai/act') return {
        reply: { message: 'Model assertion', actions: [{ kind: 'updateTask', payload: { id: original.id, newTitle: 'Rejected Timi' } }] },
        persisted: true, actionReceipt: { requestId: options?.body?.requestId, status: 'pending' },
      }
      return {}
    }) as unknown as typeof $fetch)
    const timi = useTimi()
    try {
      await timi.send('Change task title')
      expect(tasks.tasks.find(row => row.id === original.id)?.title).toBe('Initial')
      expect(tasks.tasks.find(row => row.id === original.id)?.description).toBe('Manual edit')
      expect(timi.appliedActions.value.every(row => row.kind === 'warn')).toBe(true)
      expect(timiSyncGate.blocked('timi-unit-user')).toBe(true)
      expect(vi.mocked($fetch).mock.calls.filter(row => row[0] === '/api/ai/receipt')).toHaveLength(0)
    } finally {
      const requestId = timiSyncGate.requestId('timi-unit-user')
      if (requestId) timiSyncGate.recover('timi-unit-user', requestId)
      unregister()
    }
  })

})