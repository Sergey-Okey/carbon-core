import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises } from '@vue/test-utils'
import { $fetch } from '#build/fetch'
import { useTimi } from '~/composables/useTimi'
import { useTaskFilters } from '~/composables/useTaskFilters'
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

describe('mobile web Timi works on the current board', () => {
  beforeEach(() => {
    window.innerWidth = 390
    setActivePinia(createPinia())
    useTimi().newChat()
    useUIStore().setActiveNav('board')
  })

  afterEach(() => {
    useTimi().newChat()
    window.innerWidth = originalWidth
    vi.mocked($fetch).mockReset()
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
})