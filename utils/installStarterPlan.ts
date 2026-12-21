import type { Edge, Node } from '@vue-flow/core'
import { v4 as uuid } from 'uuid'
import type { Branch } from '~/types/branch.types'
import type { Task } from '~/types/task.types'
import type { StarterPlan } from './starterPlan'
import type { useBranchesStore } from '~/stores/branches.store'
import type { useTasksStore } from '~/stores/tasks.store'
import { useAutoLayout } from '~/composables/useAutoLayout'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { planBranchLook, planStageLook } from '~/utils/planLook'

type Boards = ReturnType<typeof useBranchesStore>
type Tasks = ReturnType<typeof useTasksStore>

export function emptyStarterBoard(boards: Boards, tasks: Tasks) {
  const active = boards.getActiveBoard()
  return active && boards.boards.length === 1 && !active.shared && !active.role &&
    !active.tasks?.length && !active.branches.length && !active.edges.length &&
    !boards.branches.length && !boards.edges.length && !tasks.tasks.length &&
    !tasks.completionLog.length && !tasks.deletedTasks.length
    ? active : undefined
}

// Never redirect an asynchronous new-board result to the currently selected
// board, to a populated board, or to a shared workspace.
export function targetStarterBoard(boards: Boards, boardId: string) {
  const active = boards.getActiveBoard()
  return active?.id === boardId && !active.shared && !active.role &&
    !active.tasks?.length && !active.branches.length && !active.edges.length &&
    !boards.branches.length && !boards.edges.length
    ? active : undefined
}


// Prepare the graph before changing the workspace. Its dedicated board has room
// for one task today and at most two this week, even when other boards are full.
export function installStarterPlan(plan: StarterPlan, boards: Boards, tasks: Tasks, options: { boardId?: string } = {}) {
  if (!plan.goal.trim() || !plan.stages.length || plan.stages.length > 3 ||
    plan.stages.some(stage => !stage.title.trim() || !stage.task.trim())) return null

  const empty = options.boardId ? targetStarterBoard(boards, options.boardId) : emptyStarterBoard(boards, tasks)
  if (options.boardId && !empty) return null
  if (!empty && !boards.canAddBoard()) return null

  const now = new Date()
  const day = getLocalDateKey(now)
  const items = plan.stages.map<Task>(({ task }, index) => ({
    id: uuid(),
    title: task.trim(),
    type: index === 0 ? 'TASK_DAY' : 'TASK_WEEK',
    ...(index === 0 ? { targetDate: day } : {}),
    done: false,
    tagIds: [],
    createdAt: now.getTime(),
  }))
  const branch: Branch = {
    id: uuid(),
    displayName: plan.goal.trim().length > 120 ? plan.goal.trim().slice(0, 119).trimEnd() + '…' : plan.goal.trim(),
    ...(plan.goal.trim().length > 120 ? { description: plan.goal.trim() } : {}),
    order: 0,
    ...planBranchLook(),
    directTaskIds: [],
    taskIds: items.map(item => item.id),
    milestones: plan.stages.map(({ title }, index) => ({
      id: uuid(),
      name: title.trim(),
      ...planStageLook(title, index),
      taskIds: [items[index].id],
      status: index === 0 ? 'active' : 'pending',
      position: { x: 0, y: 0 },
    })),
  }
  const nodes: Node[] = [branch, ...branch.milestones].map(({ id }, index) => ({
    id,
    type: index ? 'milestone-node' : 'branch-node',
    data: { branchId: branch.id, type: index ? 'milestone' : 'branch' },
    position: { x: 0, y: 0 },
  }))
  const edges: Edge[] = branch.milestones.map(({ id }, index) => ({
    id: uuid(), source: nodes[index].id, target: id,
    type: 'board-bezier', data: { edgeType: 'sequence' },
  }))
  const result = useAutoLayout().applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 36, edgeGap: 96, componentGap: 56, marginX: 40, marginY: 40, snapGrid: 4,
  })
  const positions = new Map(result.nodes.map(node => [node.id, node.position]))
  for (const card of [branch, ...branch.milestones]) card.position = positions.get(card.id)!

  const board = empty ?? boards.addBoard({ name: branch.displayName.slice(0, 48) }, { claimUnlinked: false })
  if (!board) return null
  boards.updateBoard(board.id, { branches: [branch], edges: result.edges })
  tasks.$patch(state => { state.tasks.push(...items) })
  boards.touchActiveBoard()
  return { boardId: board.id, taskId: items[0].id }
}
