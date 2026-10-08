import type { Edge } from '@vue-flow/core'
import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { ref, shallowRef, watch } from 'vue'
import type { BoardDoc, Branch, BranchId, Milestone } from '~/types/branch.types'
import { MAX_BOARDS } from '~/types/branch.types'
import { accessAwareStorage } from '~/utils/accessStorage'
import { isHorizonTask } from '~/utils/taskArchive'
import { useTasksStore } from './tasks.store'

const edgeStyle = { stroke: 'var(--dim)', strokeWidth: 1.35 }
const edgePathOptions = { curvature: 0 }
const defaultMarkerColor = '#d6d6d6'
const defaultBoardIcon = 'folder-kanban'

export type EdgeType = 'sequence' | 'parallel' | 'depends'

function createEmptyBoard(partial?: Partial<BoardDoc>): BoardDoc {
  return {
    id: partial?.id || uuidv4(),
    name: partial?.name || 'Доска',
    icon: partial?.icon || defaultBoardIcon,
    markerColor: partial?.markerColor || defaultMarkerColor,
    branches: partial?.branches || [],
    edges: partial?.edges || [],
    tasks: partial?.tasks || [],
    updatedAt: partial?.updatedAt || new Date().toISOString(),
    revision: partial?.revision,
    shared: partial?.shared || false,
    inviteCode: partial?.inviteCode,
    role: partial?.role,
  }
}

function collectBoardLinkedTaskIds(board: BoardDoc): string[] {
  const ids = new Set<string>()
  for (const branch of board.branches || []) {
    for (const id of branch.directTaskIds || []) ids.add(id)
    for (const id of branch.taskIds || []) ids.add(id)
    for (const milestone of branch.milestones || []) {
      for (const id of milestone.taskIds || []) ids.add(id)
    }
  }
  // Habits are personal — never count as board-claimed / board-scoped tasks.
  const habitIds = new Set(
    useTasksStore()
      .tasks.filter((task) => task.type === 'HABIT')
      .map((task) => task.id)
  )
  return [...ids].filter((id) => id && !habitIds.has(id))
}

function unionIds(local: string[] | undefined, remote: string[] | undefined): string[] {
  const out = new Set<string>()
  for (const id of local || []) if (id) out.add(id)
  for (const id of remote || []) if (id) out.add(id)
  return [...out]
}

/** Keep local graph task links when LWW skips a full branch replace. */
function mergeRemoteTaskLinksIntoBoard(local: BoardDoc, remote: BoardDoc) {
  if (!Array.isArray(remote.branches) || !remote.branches.length) return false
  let changed = false
  const localById = new Map((local.branches || []).map((branch) => [branch.id, branch]))
  for (const remoteBranch of remote.branches) {
    const localBranch = localById.get(remoteBranch.id)
    if (!localBranch) continue

    const nextDirect = unionIds(localBranch.directTaskIds, remoteBranch.directTaskIds)
    const nextTaskIds = unionIds(localBranch.taskIds, remoteBranch.taskIds)
    if (
      nextDirect.length !== (localBranch.directTaskIds || []).length ||
      nextDirect.some((id, index) => id !== (localBranch.directTaskIds || [])[index])
    ) {
      localBranch.directTaskIds = nextDirect
      changed = true
    }
    if (
      nextTaskIds.length !== (localBranch.taskIds || []).length ||
      nextTaskIds.some((id, index) => id !== (localBranch.taskIds || [])[index])
    ) {
      localBranch.taskIds = nextTaskIds
      changed = true
    }

    const localMs = new Map((localBranch.milestones || []).map((item) => [item.id, item]))
    for (const remoteMs of remoteBranch.milestones || []) {
      const localMilestone = localMs.get(remoteMs.id)
      if (!localMilestone) continue
      const nextMsTasks = unionIds(localMilestone.taskIds, remoteMs.taskIds)
      if (
        nextMsTasks.length !== (localMilestone.taskIds || []).length ||
        nextMsTasks.some((id, index) => id !== (localMilestone.taskIds || [])[index])
      ) {
        localMilestone.taskIds = nextMsTasks
        changed = true
      }
    }
  }
  return changed
}

type PortSide = 'top' | 'right' | 'bottom' | 'left'

function sourcePort(nodeId: string, side: PortSide = 'right') {
  return `source-${side}-${nodeId}`
}

function targetPort(nodeId: string, side: PortSide = 'left') {
  // Loose mode: one source handle per side is both start and drop target.
  return `source-${side}-${nodeId}`
}

function oppositePortSide(side: PortSide): PortSide {
  if (side === 'top') return 'bottom'
  if (side === 'right') return 'left'
  if (side === 'bottom') return 'top'
  return 'right'
}

function dominantPortSide(dx: number, dy: number): PortSide {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

function isSourceHandle(handle?: string | null) {
  return !!handle && handle.startsWith('source-')
}

function isTargetHandle(handle?: string | null) {
  return !!handle && handle.startsWith('target-')
}

function createEdge(
  source: string,
  target: string,
  sourceHandle?: string | null,
  targetHandle?: string | null,
  edgeType: EdgeType = 'sequence'
): Edge {
  return {
    id: `edge-${source}-${target}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    source,
    target,
    sourceHandle: sourceHandle || sourcePort(source),
    targetHandle: targetHandle || targetPort(target),
    type: 'default',
    pathOptions: edgePathOptions,
    animated: false,
    style: edgeStyle,
    data: { edgeType },
  }
}

type BoardNodeKind = 'branch' | 'milestone'

type MilestoneLocation = {
  branch: Branch
  milestone: Milestone
  index: number
}

type BoardActionResult = {
  ok: boolean
  reason?: string
}

export const useBranchesStore = defineStore(
  'branches',
  () => {
    const boards = ref<BoardDoc[]>([])
    const activeBoardId = ref('')
    const branches = ref<Branch[]>([])
    const edges = shallowRef<Edge[]>([])
    const graphRevision = ref(0)
    const lastTouchedBranchId = ref('')
    let syncingBoard = false

    function flushActiveBoard(opts?: { touch?: boolean }) {
      if (syncingBoard) return
      const board = boards.value.find((item) => item.id === activeBoardId.value)
      if (!board) return
      board.branches = branches.value
      board.edges = edges.value as unknown[]
      // Keep shared task snapshots aligned with the live task store so
      // collaborators and board-scoped filters do not drift from graph links.
      if (board.shared) {
        const tasksStore = useTasksStore()
        const linked = new Set(collectBoardLinkedTaskIds(board))
        board.tasks = tasksStore.tasks
          .filter((task) => linked.has(task.id) && task.type !== 'HABIT')
          .map((task) => ({
            id: task.id,
            title: task.title,
            description: task.description,
            type: task.type,
            tagIds: task.tagIds || [],
            done: Boolean(task.done),
            completedAt: task.completedAt,
            targetDate: task.targetDate,
            targetTime: task.targetTime,
            lastCompletedAt: task.lastCompletedAt,
            purchaseRewardId: task.purchaseRewardId,
            xpReward: task.xpReward,
            createdAt: task.createdAt,
            updatedAt: task.updatedAt,
            archivedAt: task.archivedAt,
          }))
      }
      // Default: snapshot only. Bumping updatedAt on every watch tick makes the
      // local LWW clock win over remote edits until the author drags a node.
      if (opts?.touch === true) {
        board.updatedAt = new Date().toISOString()
      }
    }

    function touchActiveBoard() {
      flushActiveBoard({ touch: true })
    }

    function bindBoard(board: BoardDoc) {
      syncingBoard = true
      activeBoardId.value = board.id
      branches.value = board.branches
      edges.value = (board.edges as Edge[]) || []
      lastTouchedBranchId.value = ''
      graphRevision.value += 1
      syncingBoard = false
    }

    function ensureBoardsHydrated() {
      if (boards.value.length) {
        const active =
          boards.value.find((board) => board.id === activeBoardId.value) ||
          boards.value[0]
        bindBoard(active)
        ensureLegacyTasksClaimed()
        return
      }

      const migrated = createEmptyBoard({
        name: 'Доска',
        branches: branches.value,
        edges: edges.value as unknown[],
      })
      boards.value = [migrated]
      bindBoard(migrated)
    }

    /** After cloud/backup patch: keep top-level branches/edges as source of truth. */
    function hydrateBoardsAfterSync() {
      if (!boards.value.length) {
        ensureBoardsHydrated()
        flushActiveBoard()
        return
      }

      const active =
        boards.value.find((board) => board.id === activeBoardId.value) ||
        boards.value[0]
      if (!active) {
        ensureBoardsHydrated()
        flushActiveBoard()
        return
      }

      if (activeBoardId.value !== active.id) {
        activeBoardId.value = active.id
      }

      const hasLiveGraph =
        branches.value.length > 0 || (edges.value as Edge[]).length > 0
      if (hasLiveGraph) {
        flushActiveBoard()
        return
      }

      bindBoard(active)
      flushActiveBoard()
    }

    function getActiveBoard(): BoardDoc | undefined {
      return boards.value.find((board) => board.id === activeBoardId.value)
    }

    function canAddBoard() {
      return boards.value.length < MAX_BOARDS
    }

    function setActiveBoard(boardId: string) {
      if (!boardId || boardId === activeBoardId.value) return
      const next = boards.value.find((board) => board.id === boardId)
      if (!next) return
      ensureLegacyTasksClaimed()
      flushActiveBoard()
      bindBoard(next)
      if (next.tasks?.length) {
        useTasksStore().upsertSharedTasks(next.tasks, next.id)
      }
      normalizeBoard()
    }

    function addBoard(partial?: Partial<Pick<BoardDoc, 'name' | 'icon' | 'markerColor'>>) {
      if (!canAddBoard()) return null
      // Keep existing tasks on the current board before opening an empty one.
      claimUnlinkedTasksToActiveBoard()
      flushActiveBoard()
      const nextIndex = boards.value.length + 1
      const board = createEmptyBoard({
        name: partial?.name || `Доска ${nextIndex}`,
        icon: partial?.icon,
        markerColor: partial?.markerColor,
        branches: [],
        edges: [],
      })
      boards.value.push(board)
      bindBoard(board)
      return board
    }

    function updateBoard(
      boardId: string,
      updates: Partial<
        Pick<
          BoardDoc,
          | 'name'
          | 'icon'
          | 'markerColor'
          | 'shared'
          | 'inviteCode'
          | 'updatedAt'
          | 'branches'
          | 'edges'
          | 'revision'
        >
      > & { role?: BoardDoc['role'] | null }
    ) {
      const board = boards.value.find((item) => item.id === boardId)
      if (!board) return
      if (typeof updates.name === 'string') {
        const name = updates.name.trim()
        if (name) board.name = name.slice(0, 48)
      }
      if (typeof updates.icon === 'string' && updates.icon) board.icon = updates.icon
      if (typeof updates.markerColor === 'string' && updates.markerColor) {
        board.markerColor = updates.markerColor
      }
      if (typeof updates.shared === 'boolean') board.shared = updates.shared
      if (typeof updates.inviteCode === 'string') board.inviteCode = updates.inviteCode
      if (
        updates.role === 'owner' ||
        updates.role === 'member' ||
        updates.role === 'editor' ||
        updates.role === 'viewer' ||
        updates.role === 'copy'
      ) {
        board.role = updates.role === 'member' ? 'editor' : updates.role
      }
      if (updates.role === null) board.role = undefined
      if (typeof updates.updatedAt === 'string' && updates.updatedAt) {
        board.updatedAt = updates.updatedAt
      }
      if (typeof updates.revision === 'number' && Number.isInteger(updates.revision)) {
        board.revision = updates.revision
      }
      if (Array.isArray(updates.branches)) board.branches = updates.branches
      if (Array.isArray(updates.edges)) board.edges = updates.edges

      if (board.id === activeBoardId.value && (updates.branches || updates.edges)) {
        syncingBoard = true
        if (updates.branches) branches.value = board.branches
        if (updates.edges) edges.value = (board.edges as Edge[]) || []
        graphRevision.value += 1
        syncingBoard = false
      }
    }

    function upsertSharedBoard(doc: BoardDoc) {
      const existing = boards.value.find((board) => board.id === doc.id)
      if (existing) {
        updateBoard(doc.id, {
          name: doc.name,
          icon: doc.icon,
          markerColor: doc.markerColor,
          shared: true,
          inviteCode: doc.inviteCode,
          role: doc.role,
          updatedAt: doc.updatedAt,
          revision: doc.revision,
          branches: doc.branches,
          edges: doc.edges,
        })
        return existing
      }
      if (!canAddBoard()) return null
      flushActiveBoard()
      const board = createEmptyBoard({
        ...doc,
        shared: true,
      })
      boards.value.push(board)
      return board
    }

    function applyRemoteBoard(doc: BoardDoc, opts?: { force?: boolean }) {
      const local = boards.value.find((board) => board.id === doc.id)
      if (!local) {
        upsertSharedBoard(doc)
        if (Array.isArray(doc.tasks)) {
          useTasksStore().upsertSharedTasks(doc.tasks, doc.id)
        }
        return
      }
      const localTime = Date.parse(local.updatedAt || '')
      const remoteTime = Date.parse(doc.updatedAt || '')
      const skipGraph =
        !opts?.force &&
        Number.isFinite(localTime) &&
        Number.isFinite(remoteTime) &&
        localTime > remoteTime

      if (!skipGraph) {
        updateBoard(doc.id, {
          name: doc.name,
          icon: doc.icon,
          markerColor: doc.markerColor,
          shared: true,
          inviteCode: doc.inviteCode || local.inviteCode,
          role: doc.role || local.role,
          updatedAt: doc.updatedAt,
          revision: doc.revision,
          branches: doc.branches,
          edges: doc.edges,
        })
      } else if (mergeRemoteTaskLinksIntoBoard(local, doc)) {
        if (local.id === activeBoardId.value) {
          syncingBoard = true
          branches.value = local.branches
          graphRevision.value += 1
          syncingBoard = false
        }
      }

      // Task snapshots must apply even when the local graph clock is ahead
      // (owner sitting on the board bumps updatedAt via layout edits).
      if (Array.isArray(doc.tasks)) {
        const prev = local.tasks || []
        const sameLength = prev.length === doc.tasks.length
        const unchanged =
          sameLength &&
          doc.tasks.every((task, index) => {
            const localTask = prev[index]
            return (
              localTask &&
              localTask.id === task.id &&
              Boolean(localTask.done) === Boolean(task.done) &&
              (localTask.updatedAt || 0) === (task.updatedAt || 0) &&
              (localTask.title || '') === (task.title || '')
            )
          })
        if (!unchanged) {
          local.tasks = doc.tasks
          if (local.id === activeBoardId.value) {
            graphRevision.value += 1
          }
        }
      }
    }

    function deleteBoard(boardId: string) {
      if (boards.value.length <= 1) return false
      const index = boards.value.findIndex((board) => board.id === boardId)
      if (index === -1) return false
      const removingActive = boardId === activeBoardId.value
      boards.value.splice(index, 1)
      if (removingActive) {
        const fallback = boards.value[Math.max(0, index - 1)] || boards.value[0]
        bindBoard(fallback)
        normalizeBoard()
      } else {
        flushActiveBoard()
      }
      return true
    }

    function resetBoards() {
      const board = createEmptyBoard({ name: 'Доска', branches: [], edges: [] })
      boards.value = [board]
      bindBoard(board)
    }

    function replaceBoardsFromSync(nextBoards: BoardDoc[]) {
      boards.value = nextBoards
    }

    function touchBranch(branchId?: string | null) {
      if (branchId) lastTouchedBranchId.value = branchId
    }

    function getBranch(branchId: string): Branch | undefined {
      return branches.value.find((branch) => branch.id === branchId)
    }

    function getNodeKind(nodeId: string): BoardNodeKind | null {
      if (getBranch(nodeId)) return 'branch'
      return getMilestoneLocation(nodeId) ? 'milestone' : null
    }

    function allNodeIds(): Set<string> {
      const ids = new Set<string>()
      branches.value.forEach((branch) => {
        ids.add(branch.id)
        branch.milestones.forEach((milestone) => ids.add(milestone.id))
      })
      return ids
    }

    function getMilestoneLocation(
      milestoneId: string
    ): MilestoneLocation | undefined {
      for (const branch of branches.value) {
        const index = branch.milestones.findIndex(
          (milestone) => milestone.id === milestoneId
        )
        if (index !== -1) {
          return { branch, milestone: branch.milestones[index], index }
        }
      }
      return undefined
    }

    function getNodePosition(nodeId: string) {
      const branch = getBranch(nodeId)
      if (branch) return branch.position || { x: 100, y: 100 }
      return getMilestoneLocation(nodeId)?.milestone.position
    }

    function getNodeCenter(nodeId: string) {
      const position = getNodePosition(nodeId)
      if (!position) return null
      const isBranch = !!getBranch(nodeId)
      const width = isBranch ? 240 : 220
      const height = isBranch ? 138 : 120
      return {
        x: position.x + width / 2,
        y: position.y + height / 2,
      }
    }

    function portSideFromHandle(handle?: string | null): PortSide | null {
      if (!handle) return null
      if (handle.includes('-top-')) return 'top'
      if (handle.includes('-right-')) return 'right'
      if (handle.includes('-bottom-')) return 'bottom'
      if (handle.includes('-left-')) return 'left'
      return null
    }

    function normalizeEdgePorts(edge: Edge, forceFromPositions = false): Edge {
      let next = { ...edge }

      if (isTargetHandle(next.sourceHandle)) {
        next = {
          ...next,
          source: edge.target,
          target: edge.source,
          sourceHandle: edge.targetHandle,
          targetHandle: edge.sourceHandle,
        }
      }

      if (isSourceHandle(next.targetHandle) || isTargetHandle(next.targetHandle)) {
        const side = portSideFromHandle(next.targetHandle) || 'left'
        next = {
          ...next,
          targetHandle: targetPort(next.target, side),
        }
      }

      if (isTargetHandle(next.sourceHandle)) {
        const side = portSideFromHandle(next.sourceHandle) || 'right'
        next = {
          ...next,
          sourceHandle: sourcePort(next.source, side),
        }
      }

      const sourceCenter = getNodeCenter(next.source)
      const targetCenter = getNodeCenter(next.target)
      const canCompute =
        !!sourceCenter &&
        !!targetCenter &&
        (forceFromPositions ||
          !isSourceHandle(next.sourceHandle) ||
          !isSourceHandle(next.targetHandle))

      if (canCompute && sourceCenter && targetCenter) {
        const dx = targetCenter.x - sourceCenter.x
        const dy = targetCenter.y - sourceCenter.y
        const side = dominantPortSide(dx, dy)
        return {
          ...next,
          sourceHandle: sourcePort(next.source, side),
          targetHandle: targetPort(next.target, oppositePortSide(side)),
          type: 'default',
          pathOptions: edgePathOptions,
          style: edgeStyle,
        } as Edge
      }

      return {
        ...next,
        sourceHandle: next.sourceHandle || sourcePort(next.source),
        targetHandle: next.targetHandle || targetPort(next.target),
        type: 'default',
        pathOptions: edgePathOptions,
        style: edgeStyle,
      } as Edge
    }

    function refreshEdgePortsFromPositions() {
      edges.value = (edges.value as Edge[]).map((edge) =>
        normalizeEdgePorts(edge, true)
      )
    }

    function getAllMilestones(): Milestone[] {
      return branches.value.flatMap((branch) => branch.milestones)
    }

    function collectReachableNodeIds(startId: string): Set<string> {
      const visited = new Set<string>()
      const queue = [startId]
      const normalizedEdges: Edge[] = (edges.value as Edge[]).map((edge) =>
        normalizeEdgePorts(edge)
      )

      while (queue.length) {
        const currentId = queue.shift()!
        for (const edge of normalizedEdges) {
          if (edge.source !== currentId) continue
          if (visited.has(edge.target)) continue
          visited.add(edge.target)
          queue.push(edge.target)
        }
      }

      return visited
    }

    function collectReachableMilestoneIds(startId: string): Set<string> {
      const milestoneIds = new Set(
        getAllMilestones().map((milestone) => milestone.id)
      )
      const reachable = collectReachableNodeIds(startId)
      return new Set([...reachable].filter((id) => milestoneIds.has(id)))
    }

    function collectRelatedMilestoneIds(startIds: string | string[]): Set<string> {
      const milestoneIds = new Set(
        getAllMilestones().map((milestone) => milestone.id)
      )
      const initialIds = Array.isArray(startIds) ? startIds : [startIds]
      const visitedNodes = new Set<string>(initialIds)
      const visitedMilestones = new Set<string>()
      const queue = [...initialIds]
      const normalizedEdges: Edge[] = (edges.value as Edge[]).map((edge) =>
        normalizeEdgePorts(edge)
      )

      initialIds.forEach((id) => {
        if (milestoneIds.has(id)) visitedMilestones.add(id)
      })

      while (queue.length) {
        const currentId = queue.shift()!

        for (const edge of normalizedEdges) {
          const nextId =
            edge.source === currentId
              ? edge.target
              : edge.target === currentId
                ? edge.source
                : null

          if (!nextId || visitedNodes.has(nextId)) continue

          visitedNodes.add(nextId)
          if (milestoneIds.has(nextId)) visitedMilestones.add(nextId)
          queue.push(nextId)
        }
      }

      return visitedMilestones
    }

    function collectBranchMilestoneIds(branchId: string): Set<string> {
      graphRevision.value
      const milestoneIds = new Set(
        getAllMilestones().map((milestone) => milestone.id)
      )
      const otherBranchIds = new Set(
        branches.value.map((branch) => branch.id).filter((id) => id !== branchId)
      )
      const visitedNodes = new Set<string>([branchId])
      const visitedMilestones = new Set<string>()
      const queue = [branchId]
      const normalizedEdges: Edge[] = (edges.value as Edge[]).map((edge) =>
        normalizeEdgePorts(edge)
      )

      while (queue.length) {
        const currentId = queue.shift()!

        for (const edge of normalizedEdges) {
          const nextId =
            edge.source === currentId
              ? edge.target
              : edge.target === currentId
                ? edge.source
                : null

          if (!nextId || visitedNodes.has(nextId)) continue
          // Do not walk through other branch nodes — only this branch and its stage chain.
          if (otherBranchIds.has(nextId)) continue

          visitedNodes.add(nextId)
          if (milestoneIds.has(nextId)) visitedMilestones.add(nextId)
          queue.push(nextId)
        }
      }

      return visitedMilestones
    }

    function findBranchByMilestone(milestoneId: string): Branch | undefined {
      return getMilestoneLocation(milestoneId)?.branch
    }

    function findMilestone(milestoneId: string): Milestone | undefined {
      return getMilestoneLocation(milestoneId)?.milestone
    }

    function collectBranchTaskIds(branch: Branch): string[] {
      // Only stages owned by this branch — do not walk edges into other branches.
      const milestoneTaskIds = new Set(
        (branch.milestones || []).flatMap((milestone) => milestone.taskIds || [])
      )
      if (!branch.directTaskIds) {
        branch.directTaskIds = (branch.taskIds || []).filter((id) => !milestoneTaskIds.has(id))
      }
      return [...milestoneTaskIds]
    }

    function syncBranchTaskIds(branch: Branch) {
      branch.taskIds = collectBranchTaskIds(branch)
    }

    function syncAllBranchTaskIds() {
      branches.value.forEach((branch) => syncBranchTaskIds(branch))
    }

    function cleanupEdges() {
      const ids = allNodeIds()
      const seen = new Set<string>()
      const nextEdges: Edge[] = []
      const currentEdges = edges.value as Edge[]

      for (const currentEdge of currentEdges) {
        const edge = normalizeEdgePorts(currentEdge)
        const key = `${edge.source}->${edge.target}`
        if (!ids.has(edge.source) || !ids.has(edge.target) || seen.has(key)) {
          continue
        }
        seen.add(key)
        nextEdges.push(edge)
      }

      edges.value = nextEdges
    }

    function normalizeBoard() {
      graphRevision.value += 1
      branches.value.forEach((branch, index) => {
        branch.order = index
        updateBranchStatus(branch)
      })
      cleanupEdges()
    }

    function updateMilestoneStatus(milestone: Milestone) {
      const tasksStore = useTasksStore()
      const linkedHorizon = milestone.taskIds
        .map((id) => tasksStore.tasks.find((task) => task.id === id))
        .filter(
          (task): task is NonNullable<typeof task> =>
            Boolean(task) && isHorizonTask(task!.type)
        )

      if (linkedHorizon.length === 0) {
        if (milestone.achieved || milestone.status === 'completed') {
          milestone.status = 'completed'
          milestone.achieved = true
        }
        return
      }

      const completed = linkedHorizon.filter((task) => task.done).length

      if (completed === 0) {
        milestone.status = 'pending'
        milestone.achieved = false
      } else if (completed >= linkedHorizon.length) {
        milestone.status = 'completed'
        milestone.achieved = true
      } else {
        milestone.status = 'active'
        milestone.achieved = false
      }
    }

    function updateBranchStatus(branch: Branch) {
      branch.milestones.forEach((milestone) => updateMilestoneStatus(milestone))
      syncBranchTaskIds(branch)
    }

    function refreshBranch(branchId: string) {
      const branch = branches.value.find((item) => item.id === branchId)
      if (branch) updateBranchStatus(branch)
    }

    function refreshAllBranches() {
      branches.value.forEach((branch) => updateBranchStatus(branch))
    }

    function refreshMilestonesByTaskId(taskId: string) {
      branches.value.forEach((branch) => {
        if (
          branch.milestones.some((milestone) =>
            milestone.taskIds.includes(taskId)
          )
        ) {
          updateBranchStatus(branch)
        }
      })
    }

    function removeTaskFromMilestones(taskId: string) {
      let changed = false

      branches.value.forEach((branch) => {
        const nextDirectTaskIds = (branch.directTaskIds || []).filter((id) => id !== taskId)
        if (nextDirectTaskIds.length !== (branch.directTaskIds || []).length) {
          branch.directTaskIds = nextDirectTaskIds
          changed = true
        }
        branch.milestones.forEach((milestone) => {
          const nextTaskIds = milestone.taskIds.filter((id) => id !== taskId)
          if (nextTaskIds.length !== milestone.taskIds.length) {
            milestone.taskIds = nextTaskIds
            changed = true
          }
        })
      })

      if (changed) refreshAllBranches()
    }

    function getBranchHorizonTasks(branchId: string) {
      const tasksStore = useTasksStore()
      const branch = branches.value.find((item) => item.id === branchId)
      if (!branch) return []
      return collectBranchTaskIds(branch)
        .map((id) => tasksStore.tasks.find((task) => task.id === id))
        .filter(
          (task): task is NonNullable<typeof task> =>
            Boolean(task) && isHorizonTask(task!.type)
        )
    }

    function getBranchTotalTasks(branchId: string): number {
      return getBranchHorizonTasks(branchId).length
    }

    function getBranchCompletedTasks(branchId: string): number {
      return getBranchHorizonTasks(branchId).filter((task) => task.done).length
    }

    function getBranchTaskIds(branchId: string): string[] {
      const branch = branches.value.find((item) => item.id === branchId)
      return branch ? collectBranchTaskIds(branch) : []
    }

    /** All task ids linked on the active board (milestones + branch lists). Habits never included. */
    function getActiveBoardTaskIds(): string[] {
      graphRevision.value
      const board = getActiveBoard()
      if (!board) return []
      const linked = collectBoardLinkedTaskIds(board)
      const tasksStore = useTasksStore()

      // Shared boards: always union embedded snapshots so newly pushed tasks
      // stay visible even if a newer local graph clock skipped remote links.
      if (board.shared) {
        const snapIds = (board.tasks || [])
          .map((task) => (task && typeof task.id === 'string' ? task.id : ''))
          .filter((id) => {
            if (!id) return false
            const task = tasksStore.tasks.find((item) => item.id === id)
            return !task || task.type !== 'HABIT'
          })
        if (!linked.length && !snapIds.length) return []
        return [...new Set([...linked, ...snapIds])]
      }

      if (linked.length > 0) return linked

      // Local board without links: show tasks not claimed by other boards.
      const claimedElsewhere = new Set<string>()
      for (const other of boards.value) {
        if (other.id === board.id) continue
        for (const id of collectBoardLinkedTaskIds(other)) claimedElsewhere.add(id)
      }
      return tasksStore.tasks
        .filter((task) => task.type !== 'HABIT' && !claimedElsewhere.has(task.id))
        .map((task) => task.id)
    }

    /** Attach orphan tasks to the open board so other boards stay empty. */
    function claimUnlinkedTasksToActiveBoard() {
      const board = getActiveBoard()
      if (!board || board.shared) return
      const claimed = new Set<string>()
      for (const other of boards.value) {
        for (const id of collectBoardLinkedTaskIds(other)) claimed.add(id)
      }
      const unlinked = useTasksStore()
        .tasks.filter((task) => task.type !== 'HABIT' && !claimed.has(task.id))
        .map((task) => task.id)
      if (!unlinked.length) return
      for (const taskId of unlinked) linkTaskToActiveBoard(taskId)
      graphRevision.value += 1
    }

    /** One-shot migration when several boards exist but nothing is linked yet. */
    function ensureLegacyTasksClaimed() {
      if (boards.value.length <= 1) return
      const anyLinked = boards.value.some(
        (board) => collectBoardLinkedTaskIds(board).length > 0
      )
      if (anyLinked) return
      const target =
        boards.value.find((board) => (board.branches || []).length > 0) ||
        boards.value[0]
      if (!target) return
      if (target.id !== activeBoardId.value) {
        flushActiveBoard()
        bindBoard(target)
      }
      claimUnlinkedTasksToActiveBoard()
    }

    /** Keep newly created tasks visible on the tasks page for the open board. */
    function linkTaskToActiveBoard(taskId: string) {
      if (!taskId) return
      const task = useTasksStore().tasks.find((item) => item.id === taskId)
      // Habits stay personal and never join a board workspace / shared session.
      if (task?.type === 'HABIT') return
      const board = getActiveBoard()
      if (!board) return
      let branch =
        branches.value.find((item) => item.id === lastTouchedBranchId.value) ||
        branches.value[0]
      if (!branch) {
        addBranch('Задачи', 'folder-kanban', '', [taskId])
        return
      }
      if (!branch.directTaskIds) branch.directTaskIds = []
      if (!branch.directTaskIds.includes(taskId)) {
        branch.directTaskIds = [...branch.directTaskIds, taskId]
      }
      if (!branch.taskIds.includes(taskId)) {
        branch.taskIds = [...branch.taskIds, taskId]
      }
      touchBranch(branch.id)
      flushActiveBoard()
    }

    function syncMilestoneIcon(_milestoneId: string) {
      return
    }

    function addEdge(edge: Edge) {
      if (edge.source === edge.target) return
      if (
        edges.value.some(
          (item) => item.source === edge.source && item.target === edge.target
        )
      ) {
        return
      }
      const normalizedEdge: Edge = normalizeEdgePorts(edge)
      edges.value = [...(edges.value as Edge[]), normalizedEdge]
      touchBranch(getOwnerBranchId(normalizedEdge.source) || getOwnerBranchId(normalizedEdge.target))
      normalizeBoard()
    }

    function removeEdge(edgeId: string) {
      edges.value = (edges.value as Edge[]).filter((edge) => edge.id !== edgeId)
      normalizeBoard()
    }

    function disconnectEdge(
      edgeOrId: string | Pick<Edge, 'id' | 'source' | 'target'>
    ) {
      const edge =
        typeof edgeOrId === 'string'
          ? edges.value.find((item) => item.id === edgeOrId)
          : edgeOrId
      if (!edge) return

      edges.value = (edges.value as Edge[]).filter((item) => item.id !== edge.id)
      touchBranch(getOwnerBranchId(edge.source) || getOwnerBranchId(edge.target))
      normalizeBoard()
    }

    function updateEdge(updatedEdge: Edge) {
      const index = edges.value.findIndex((edge) => edge.id === updatedEdge.id)
      if (index !== -1) {
        edges.value = edges.value.map((edge, edgeIndex) =>
          edgeIndex === index ? updatedEdge : edge
        )
      }
      normalizeBoard()
    }

    function addBranch(
      displayName: string,
      icon: string,
      description: string = '',
      taskIds: string[] = [],
      markerColor: string = defaultMarkerColor
    ) {
      const lastBranch = branches.value.at(-1)
      const lastPosition = lastBranch?.position || { x: 100, y: 100 }
      let nextY = lastPosition.y + 220
      if (lastBranch) {
        const networkBottom = lastBranch.milestones.reduce((maxY, milestone) => {
          return Math.max(maxY, (milestone.position?.y ?? lastPosition.y) + 160)
        }, lastPosition.y + 160)
        nextY = networkBottom + 120
      }
      const newBranch: Branch = {
        id: uuidv4(),
        displayName,
        icon,
        description,
          markerColor,
          taskIds,
          directTaskIds: [...taskIds],
          milestones: [],
        order: branches.value.length,
        position: { x: lastPosition.x, y: nextY },
      }
      branches.value.push(newBranch)
      touchBranch(newBranch.id)
      normalizeBoard()
      return newBranch
    }

    function updateBranch(branchId: string, updates: Partial<Branch>) {
      const branch = branches.value.find((item) => item.id === branchId)
      if (!branch) return
      const { taskIds, ...branchUpdates } = updates
      const previousColor = branch.markerColor || branch.backgroundColor
      Object.assign(branch, branchUpdates)
      if (taskIds) branch.directTaskIds = [...taskIds]
      const nextColor = branch.markerColor
      branch.milestones.forEach((milestone) => {
        const own = milestone.markerColor || milestone.backgroundColor
        if (nextColor && (!own || own === previousColor)) milestone.markerColor = nextColor
      })
      touchBranch(branchId)
      normalizeBoard()
      touchActiveBoard()
    }

    function updateBranchPosition(
      branchId: string,
      position: { x: number; y: number },
      manual = false
    ) {
      const branch = branches.value.find((item) => item.id === branchId)
      if (branch) {
        branch.position = position
        if (manual) branch.isManualPosition = true
      }
    }

    function updateMilestonePosition(
      milestoneId: string,
      position: { x: number; y: number },
      manual = false
    ) {
      const milestone = findMilestone(milestoneId)
      if (milestone) {
        milestone.position = position
        if (manual) milestone.isManualPosition = true
      }
    }

    function resetManualPositions() {
      branches.value.forEach((branch) => {
        branch.isManualPosition = false
        branch.milestones.forEach((milestone) => {
          milestone.isManualPosition = false
        })
      })
    }

    function deleteBranch(branchId: string) {
      const branch = getBranch(branchId)
      if (!branch) return

      edges.value = edges.value.filter(
        (edge) => edge.source !== branchId && edge.target !== branchId
      )

      if (branch.milestones.length) {
        branch.detached = true
      } else {
        branches.value = branches.value.filter((item) => item.id !== branchId)
      }

      if (lastTouchedBranchId.value === branchId) {
        lastTouchedBranchId.value =
          branches.value.find((item) => !item.detached)?.id || branches.value.at(-1)?.id || ''
      }
      normalizeBoard()
    }

    function cloneBoardValue<T>(value: T): T {
      return JSON.parse(JSON.stringify(value)) as T
    }

    function moveBranchToBoard(branchId: string, targetBoardId: string) {
      if (!branchId || !targetBoardId || targetBoardId === activeBoardId.value) return false
      flushActiveBoard()
      const sourceBoard = getActiveBoard()
      const targetBoard = boards.value.find((item) => item.id === targetBoardId)
      const branch = branches.value.find((item) => item.id === branchId)
      if (!sourceBoard || !targetBoard || !branch || branch.detached) return false

      const currentEdges = edges.value as Edge[]
      const milestoneById = new Map<string, { host: Branch; milestone: Milestone }>()
      branches.value.forEach((item) => {
        item.milestones.forEach((milestone) => {
          milestoneById.set(milestone.id, { host: item, milestone })
        })
      })

      const nodeIds = new Set<string>([branch.id, ...branch.milestones.map((item) => item.id)])
      let growing = true
      while (growing) {
        growing = false
        currentEdges.forEach((edge) => {
          const hasSource = nodeIds.has(edge.source)
          const hasTarget = nodeIds.has(edge.target)
          if (hasSource === hasTarget) return
          const other = hasSource ? edge.target : edge.source
          if (!milestoneById.has(other) || nodeIds.has(other)) return
          nodeIds.add(other)
          growing = true
        })
      }

      const stolen: Milestone[] = []
      const stolenIds = new Set<string>()
      nodeIds.forEach((id) => {
        if (id === branch.id) return
        const found = milestoneById.get(id)
        if (!found || stolenIds.has(id)) return
        stolen.push(cloneBoardValue(found.milestone))
        stolenIds.add(id)
        found.host.milestones = found.host.milestones.filter((item) => item.id !== id)
      })

      branches.value = branches.value.filter(
        (item) => item.id === branchId || !item.detached || item.milestones.length > 0
      )

      const movingEdges = currentEdges.filter(
        (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)
      )
      const leftoverEdges = currentEdges.filter(
        (edge) => !nodeIds.has(edge.source) && !nodeIds.has(edge.target)
      )

      const movedBranch = cloneBoardValue({ ...branch, milestones: stolen })
      const targetBranches = (targetBoard.branches || []) as Branch[]
      let minX = movedBranch.position?.x ?? 0
      let minY = movedBranch.position?.y ?? 0
      movedBranch.milestones.forEach((milestone) => {
        minX = Math.min(minX, milestone.position?.x ?? minX)
        minY = Math.min(minY, milestone.position?.y ?? minY)
      })
      let destY = 80
      targetBranches.forEach((item) => {
        destY = Math.max(destY, item.position?.y ?? destY)
        item.milestones.forEach((milestone) => {
          destY = Math.max(destY, milestone.position?.y ?? destY)
        })
      })
      const dx = 80 - minX
      const dy = destY + 200 - minY
      movedBranch.position = {
        x: (movedBranch.position?.x ?? 0) + dx,
        y: (movedBranch.position?.y ?? 0) + dy,
      }
      movedBranch.milestones = movedBranch.milestones.map((milestone) => ({
        ...milestone,
        position: {
          x: (milestone.position?.x ?? 0) + dx,
          y: (milestone.position?.y ?? 0) + dy,
        },
      }))

      branches.value = branches.value.filter((item) => item.id !== branchId)
      edges.value = leftoverEdges
      sourceBoard.branches = branches.value
      sourceBoard.edges = leftoverEdges as unknown[]
      if (lastTouchedBranchId.value === branchId) {
        lastTouchedBranchId.value =
          branches.value.find((item) => !item.detached)?.id || branches.value.at(-1)?.id || ''
      }

      const now = new Date().toISOString()
      targetBoard.branches = [...targetBranches, movedBranch]
      targetBoard.edges = [...((targetBoard.edges as Edge[]) || []), ...movingEdges]
      targetBoard.updatedAt = now
      sourceBoard.updatedAt = now
      normalizeBoard()
      graphRevision.value += 1
      return true
    }

    function addMilestoneWithoutEdge(
      branchId: BranchId | null,
      name: string,
      position?: { x: number; y: number }
    ): Milestone {
      const branch = branchId
        ? branches.value.find((item) => item.id === branchId)
        : branches.value[0]
      const basePosition = branch?.position || { x: 100, y: 100 }
      const lastMilestone = branch?.milestones.at(-1)
      const anchor = lastMilestone?.position || basePosition
      const milestone: Milestone = {
        id: uuidv4(),
        name,
        icon: branch?.icon || 'target',
        description: '',
        markerColor: branch?.markerColor || branch?.backgroundColor || defaultMarkerColor,
        status: 'pending',
        taskIds: [],
        position: position || {
          x: anchor.x + 300,
          y: anchor.y,
        },
      }
      branch?.milestones.push(milestone)
      touchBranch(branch?.id)
      normalizeBoard()
      return milestone
    }

    function addMilestone(
      branchId: BranchId | null,
      name: string,
      position?: { x: number; y: number }
    ): Milestone {
      const milestone = addMilestoneWithoutEdge(branchId, name, position)
      const branch = findBranchByMilestone(milestone.id)
      if (branch) {
        const index = branch.milestones.findIndex(
          (item) => item.id === milestone.id
        )
        const source = index === 0 ? branch.id : branch.milestones[index - 1].id
        addEdge(createEdge(source, milestone.id))
      }
      return milestone
    }

    function createMilestoneFromSource(
      sourceId: string,
      data: Partial<Milestone>
    ): Milestone | null {
      const sourceKind = getNodeKind(sourceId)
      const sourceLocation =
        sourceKind === 'milestone' ? getMilestoneLocation(sourceId) : undefined
      const branch =
        sourceKind === 'branch' ? getBranch(sourceId) : sourceLocation?.branch
      if (!branch) return null

      const sourcePosition =
        sourceKind === 'branch'
          ? branch.position || { x: 100, y: 100 }
          : sourceLocation?.milestone.position || branch.position || { x: 100, y: 100 }

      const milestone: Milestone = {
        id: uuidv4(),
        name: data.name || 'Новый этап',
        icon: data.icon || branch.icon || 'target',
        description: data.description || '',
        markerColor: data.markerColor || data.backgroundColor || branch.markerColor || branch.backgroundColor || defaultMarkerColor,
        status: data.status || 'pending',
        taskIds: data.taskIds || [],
        position: data.position || {
          x: sourcePosition.x + 260,
          y: sourcePosition.y,
        },
      }

      branch.milestones.push(milestone)
      edges.value = [...edges.value, createEdge(sourceId, milestone.id)]
      touchBranch(branch.id)
      normalizeBoard()
      return milestone
    }

    function createStandaloneMilestone(data: Partial<Milestone>): Milestone {
      const anchor =
        branches.value.find((branch) => !branch.detached)?.position ||
        branches.value.at(-1)?.position ||
        { x: 120, y: 120 }

      const milestone: Milestone = {
        id: uuidv4(),
        name: data.name || 'Новый этап',
        icon: data.icon || 'target',
        description: data.description || '',
        markerColor: data.markerColor || data.backgroundColor || defaultMarkerColor,
        status: data.status || 'pending',
        taskIds: data.taskIds || [],
        position: data.position || {
          x: anchor.x + 280,
          y: anchor.y + 40,
        },
      }

      const container: Branch = {
        id: uuidv4(),
        displayName: milestone.name,
        icon: milestone.icon || 'help-circle',
        description: '',
        markerColor: milestone.markerColor || defaultMarkerColor,
        taskIds: [],
        directTaskIds: [],
        milestones: [milestone],
        order: branches.value.length,
        detached: true,
        position: {
          x: Math.max(40, milestone.position.x - 280),
          y: milestone.position.y,
        },
      }
      branches.value.push(container)
      normalizeBoard()
      return milestone
    }

    function updateMilestone(milestoneId: string, updates: Partial<Milestone>) {
      const milestone = findMilestone(milestoneId)
      if (!milestone) return
      Object.assign(milestone, updates)
      touchBranch(findBranchByMilestone(milestoneId)?.id)
      normalizeBoard()
      touchActiveBoard()
    }

    function deleteMilestone(milestoneId: string) {
      const branch = findBranchByMilestone(milestoneId)
      if (!branch) return
      branch.milestones = branch.milestones.filter(
        (milestone) => milestone.id !== milestoneId
      )
      edges.value = edges.value.filter(
        (edge) => edge.source !== milestoneId && edge.target !== milestoneId
      )
      touchBranch(branch.id)
      normalizeBoard()
      touchActiveBoard()
    }

    function moveMilestoneToBranch(
      milestoneId: string,
      branchId: string,
      attachAfterMilestoneId?: string,
      options: { attachEdge?: boolean } = {}
    ) {
      const location = getMilestoneLocation(milestoneId)
      const targetBranch = getBranch(branchId)
      if (!location || !targetBranch) return

      const sourceBranch = location.branch
      const chainIds = collectReachableMilestoneIds(milestoneId)
      chainIds.add(milestoneId)
      const movedIds = new Set(
        [...chainIds].filter(
          (id) => getMilestoneLocation(id)?.branch.id === sourceBranch.id
        )
      )
      if (movedIds.size === 0) return

      const movedMilestones = sourceBranch.milestones.filter((milestone) =>
        movedIds.has(milestone.id)
      )
      movedMilestones.forEach((milestone) => {
        if (!milestone.icon) milestone.icon = 'target'
      })

      if (sourceBranch.id !== targetBranch.id) {
        sourceBranch.milestones = sourceBranch.milestones.filter(
          (milestone) => !movedIds.has(milestone.id)
        )

        if (sourceBranch.detached && sourceBranch.milestones.length === 0) {
          branches.value = branches.value.filter((item) => item.id !== sourceBranch.id)
        }

        const insertAfterIndex = attachAfterMilestoneId
          ? targetBranch.milestones.findIndex(
              (item) => item.id === attachAfterMilestoneId
            )
          : -1
        const insertIndex =
          insertAfterIndex === -1
            ? targetBranch.milestones.length
            : insertAfterIndex + 1
        targetBranch.milestones.splice(insertIndex, 0, ...movedMilestones)
      }

      edges.value = edges.value.filter((edge) => {
        const sourceMoved = movedIds.has(edge.source)
        const targetMoved = movedIds.has(edge.target)
        return sourceMoved === targetMoved
      })

      if (options.attachEdge !== false) {
        const source = attachAfterMilestoneId || targetBranch.id
        edges.value = [...edges.value, createEdge(source, milestoneId)]
      }

      normalizeBoard()
    }

    function attachMilestoneToBranch(milestoneId: string, branchId: string) {
      moveMilestoneToBranch(milestoneId, branchId)
    }

    function detachMilestoneFromBranch(milestoneId: string) {
      const location = getMilestoneLocation(milestoneId)
      if (!location) return

      const sourceBranch = location.branch
      const [milestone] = sourceBranch.milestones.splice(location.index, 1)
      edges.value = edges.value.filter(
        (edge) => edge.source !== milestoneId && edge.target !== milestoneId
      )

      const newBranchId = uuidv4()
      milestone.icon = 'help-circle'
      const newBranch: Branch = {
        id: newBranchId,
        displayName: milestone.name,
        icon: 'help-circle',
        description: '',
          markerColor: defaultMarkerColor,
          taskIds: [],
          directTaskIds: [],
          milestones: [milestone],
        order: branches.value.length,
        position: {
          x: Math.max(40, milestone.position.x - 280),
          y: milestone.position.y,
        },
      }
      branches.value.push(newBranch)
      edges.value = [...edges.value, createEdge(newBranchId, milestone.id)]

      normalizeBoard()
    }

    function getOwnerBranchId(nodeId: string): string | null {
      if (getBranch(nodeId)) return nodeId
      return findBranchByMilestone(nodeId)?.id ?? null
    }

    function canConnectNodes(
      sourceId: string,
      targetId: string,
      options: { allowExisting?: boolean } = {}
    ): BoardActionResult {
      if (sourceId === targetId) {
        return { ok: false, reason: 'Нельзя связать узел с самим собой' }
      }

      const sourceKind = getNodeKind(sourceId)
      const targetKind = getNodeKind(targetId)
      if (!sourceKind || !targetKind) {
        return { ok: false, reason: 'Узел связи не найден' }
      }
      if (
        !options.allowExisting &&
        edges.value.some(
          (edge) => edge.source === sourceId && edge.target === targetId
        )
      ) {
        return { ok: false, reason: 'Такая связь уже существует' }
      }
      if (sourceKind === 'branch' && targetKind === 'branch') {
        return { ok: false, reason: 'Связывайте ветку с этапом' }
      }

      const sourceBranchId = getOwnerBranchId(sourceId)
      const targetBranchId = getOwnerBranchId(targetId)
      if (!sourceBranchId || !targetBranchId) {
        return { ok: false, reason: 'Источник связи не найден' }
      }

      if (sourceBranchId !== targetBranchId) {
        // Allow attaching a milestone created on another / fallback branch —
        // connectNodes re-parents it onto the counterpart's branch.
        if (sourceKind === 'milestone' || targetKind === 'milestone') {
          return { ok: true }
        }
        return {
          ok: false,
          reason: 'Связи только внутри одной ветки',
        }
      }

      return { ok: true }
    }

    function connectNodes(
      sourceId: string,
      targetId: string,
      sourceHandle?: string | null,
      targetHandle?: string | null,
      edgeType?: EdgeType
    ): BoardActionResult {
      const check = canConnectNodes(sourceId, targetId)
      if (!check.ok) return check

      const sourceKind = getNodeKind(sourceId)
      const targetKind = getNodeKind(targetId)
      const sourceBranchId = getOwnerBranchId(sourceId)
      const targetBranchId = getOwnerBranchId(targetId)

      if (
        sourceBranchId &&
        targetBranchId &&
        sourceBranchId !== targetBranchId
      ) {
        const skipEdge = { attachEdge: false as const }
        if (sourceKind === 'milestone' && targetKind === 'branch') {
          moveMilestoneToBranch(sourceId, targetId, undefined, skipEdge)
        } else if (sourceKind === 'milestone' && targetKind === 'milestone') {
          moveMilestoneToBranch(sourceId, targetBranchId, undefined, skipEdge)
        } else if (targetKind === 'milestone' && sourceKind === 'branch') {
          moveMilestoneToBranch(targetId, sourceId, undefined, skipEdge)
        } else if (targetKind === 'milestone' && sourceKind === 'milestone') {
          moveMilestoneToBranch(targetId, sourceBranchId, undefined, skipEdge)
        }
      }

      addEdge(createEdge(sourceId, targetId, sourceHandle, targetHandle, edgeType))
      return { ok: true }
    }

    function replaceEdges(nextEdges: Edge[]) {
      edges.value = nextEdges.map((edge) => normalizeEdgePorts(edge))
      flushActiveBoard()
      normalizeBoard()
    }

    if (import.meta.client) {
      ensureBoardsHydrated()
      syncAllBranchTaskIds()
      refreshAllBranches()
      cleanupEdges()
      flushActiveBoard()

      watch(
        [branches, edges],
        () => {
          flushActiveBoard({ touch: false })
        },
        { deep: true }
      )
}

    function updateEdgeType(edgeId: string, edgeType: EdgeType) {
      const edge = edges.value.find((e) => e.id === edgeId)
      if (!edge) return
      edge.data = { ...edge.data, edgeType }
      edges.value = [...edges.value]
      normalizeBoard()
    }

    return {
      boards,
      activeBoardId,
      branches,
      edges,
      graphRevision,
      lastTouchedBranchId,
      canAddBoard,
      setActiveBoard,
      addBoard,
      replaceBoardsFromSync,
      updateBoard,
      upsertSharedBoard,
      applyRemoteBoard,
      deleteBoard,
      resetBoards,
      flushActiveBoard,
      touchActiveBoard,
      ensureBoardsHydrated,
      hydrateBoardsAfterSync,
      getActiveBoard,
      addBranch,
      deleteBranch,
      moveBranchToBoard,
      addMilestone,
      addMilestoneWithoutEdge,
      createMilestoneFromSource,
      createStandaloneMilestone,
      updateMilestone,
      deleteMilestone,
      addEdge,
      removeEdge,
      disconnectEdge,
      updateEdge,
      updateBranch,
      updateBranchPosition,
      updateMilestonePosition,
      resetManualPositions,
      getBranchTaskIds,
      getActiveBoardTaskIds,
      linkTaskToActiveBoard,
      ensureLegacyTasksClaimed,
      claimUnlinkedTasksToActiveBoard,
      getBranchTotalTasks,
      getBranchCompletedTasks,
      refreshMilestonesByTaskId,
      removeTaskFromMilestones,
      syncMilestoneIcon,
      attachMilestoneToBranch,
      canConnectNodes,
      connectNodes,
      moveMilestoneToBranch,
      detachMilestoneFromBranch,
      refreshBranch,
      refreshAllBranches,
      replaceEdges,
      refreshEdgePortsFromPositions,
      updateEdgeType,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-branches',
          storage: accessAwareStorage,
          afterHydrate: (ctx) => {
            try {
              const store = ctx.store as ReturnType<typeof useBranchesStore>
              store.ensureBoardsHydrated()

              const raw = accessAwareStorage.getItem('carbon-branches')
              if (!raw) {
                store.flushActiveBoard()
                return
              }
              const parsed = JSON.parse(raw) as {
                edges?: Edge[]
                boards?: BoardDoc[]
                activeBoardId?: string
              }

              if (Array.isArray(parsed.boards) && parsed.boards.length) {
                store.flushActiveBoard()
                return
              }

              if (Array.isArray(parsed.edges)) {
                store.replaceEdges(parsed.edges)
              }
              store.flushActiveBoard()
            } catch {
              // Ignore corrupt persistence payloads.
            }
          },
        }
      : undefined,
  }
)
