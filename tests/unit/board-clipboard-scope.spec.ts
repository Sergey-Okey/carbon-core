import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import { useBranchesStore } from '~/stores/branches.store'
import { useTasksStore } from '~/stores/tasks.store'
import { useBoardClipboard } from '~/composables/useBoardClipboard'

const session = vi.hoisted(() => ({ auth: {} as { currentUser: { id: string }; isAuthenticated: boolean; authMode: string }, access: {} as { isDemo: boolean; activatedAt: string }, workspaceOwner: '', success: vi.fn(), warning: vi.fn() }))
vi.mock('~/stores/auth.store', () => ({ useAuthStore: () => session.auth }))
vi.mock('~/stores/access.store', () => ({ useAccessStore: () => session.access }))
vi.mock('~/composables/useNotification', () => ({ useNotification: () => ({ success: session.success, warning: session.warning }) }))
vi.mock('~/shared/personalSyncPolicy', async (importOriginal) => ({ ...await importOriginal<typeof import('~/shared/personalSyncPolicy')>(), browserWorkspaceOwner: () => session.workspaceOwner }))

beforeEach(() => {
  setActivePinia(createPinia())
  session.auth = reactive({ currentUser: { id: 'a' }, isAuthenticated: true, authMode: 'cloud' })
  session.access = reactive({ isDemo: false, activatedAt: '' })
  session.workspaceOwner = 'a'
  session.success.mockClear(); session.warning.mockClear()
})

function fixture() {
  const boards = useBranchesStore()
  const source = boards.addBoard({ name: 'Личная' }, { claimUnlinked: false })!
  boards.setActiveBoard(source.id)
  const branch = boards.addBranch('План', 'target')
  const stage = boards.addMilestone(branch.id, 'Этап')
  useTasksStore().addTask({ id: 'task', title: 'Синтетическая задача', type: 'TASK_DAY', tagIds: [] })
  const liveBranch = boards.branches.find(item => item.id === branch.id)!
  liveBranch.taskIds = ['task']; liveBranch.directTaskIds = ['task']
  liveBranch.milestones[0]!.taskIds = ['task']; liveBranch.milestones[0]!.sourceTaskIds = ['task']
  const clipboard = useBoardClipboard()
  expect(clipboard.copySelection([branch.id])).toBe(true)
  return { boards, source, branch, stage, clipboard }
}

it('keeps task links for same-board copy but copies only graph structure to another board', () => {
  const { boards, source, branch, clipboard } = fixture()
  expect(clipboard.pasteClipboard()).toBe(true)
  const copy = boards.branches.find(item => item.id !== branch.id && item.displayName.includes('копия'))!
  expect(copy.directTaskIds).toContain('task')
  expect(copy.milestones[0]?.taskIds).toContain('task')
  const target = boards.addBoard({ name: 'Общая' }, { claimUnlinked: false })!
  target.shared = true; target.role = 'editor'; boards.setActiveBoard(target.id)
  expect(clipboard.pasteClipboard()).toBe(true)
  expect(boards.branches).toHaveLength(1)
  expect(boards.branches[0]).toMatchObject({ taskIds: [], directTaskIds: [] })
  expect(boards.branches[0]?.milestones[0]?.taskIds).toEqual([])
  expect(boards.branches[0]?.milestones[0]?.sourceTaskIds).toBeUndefined()
  expect(session.success).toHaveBeenLastCalledWith(expect.stringContaining('без задач'))
  boards.setActiveBoard(source.id)
  expect(boards.branches.find(item => item.id === branch.id)?.directTaskIds).toContain('task')
})

it('does not expose or paste clipboard from another account, a mismatched workspace, or an earlier demo session', () => {
  const { boards, clipboard } = fixture()
  const before = boards.branches.length
  session.workspaceOwner = 'different'
  expect(clipboard.hasClipboard()).toBe(false)
  expect(clipboard.pasteClipboard()).toBe(false)
  session.workspaceOwner = 'b'; session.auth.currentUser = { id: 'b' }
  expect(clipboard.hasClipboard()).toBe(false)
  expect(clipboard).not.toHaveProperty('clipboard')
  expect(clipboard.pasteClipboard()).toBe(false)
  expect(boards.branches).toHaveLength(before)
  session.access.activatedAt = 'demo-one'; session.access.isDemo = true
  expect(clipboard.copySelection([boards.branches[0]!.id])).toBe(true)
  session.access.activatedAt = 'demo-two'
  expect(clipboard.hasClipboard()).toBe(false)
  expect(clipboard.pasteClipboard()).toBe(false)
})

it('rejects direct paste to a viewer board even when a valid clipboard exists', () => {
  const { boards, clipboard } = fixture()
  const target = boards.addBoard({ name: 'Чтение' }, { claimUnlinked: false })!
  target.shared = true; target.role = 'viewer'; boards.setActiveBoard(target.id)
  expect(clipboard.hasClipboard()).toBe(true)
  expect(clipboard.pasteClipboard()).toBe(false)
  expect(boards.branches).toHaveLength(0)
})
