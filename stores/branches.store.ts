import type { Edge } from '@vue-flow/core'
import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { computed, ref, shallowRef, watch } from 'vue'
import type { BoardDoc, Branch, BranchId, Milestone } from '~/types/branch.types'
import { MAX_BOARDS } from '~/types/branch.types'
import type { Task } from '~/types/task.types'
import { accessAwareStorage } from '~/utils/accessStorage'
import { centralizePortHandle, parsePortHandle, portHandleId } from '~/utils/boardPorts'
import { isHorizonTask } from '~/utils/taskArchive'
import { useTasksStore } from './tasks.store'

const edgeStyle = { stroke: 'var(--dim)', strokeWidth: 1.35 }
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

export type TaskBoardLink = {
  boardId: string
  branchId?: string
  direct?: boolean
  milestoneIds?: string[]
  snapshotOnly?: boolean
}

export function collectBoardLinkedTaskIds(board: BoardDoc): string[] {
  const ids = new Set<string>()
  for (const branch of board.branches || []) {
    for (const id of branch.directTaskIds || []) ids.add(id)
    for (const id of branch.taskIds || []) ids.add(id)
    for (const milestone of branch.milestones || []) {
      for (const id of milestone.taskIds || []) ids.add(id)
    }
  }
  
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
  return portHandleId(nodeId, side)
}

function targetPort(nodeId: string, side: PortSide = 'left') {
  return portHandleId(nodeId, side)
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
    type: 'board-bezier',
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
    // Runtime-only notification, intentionally excluded from the persisted Pinia state.
    const remoteGraphUpdateCounter = ref(0)
    const remoteGraphUpdate = computed(() => remoteGraphUpdateCounter.value)
    const lastTouchedBranchId = ref('')
    // Lazily track task-array membership/IDs, retaining the first match as find did.
    // Values are reactive task objects: status/type edits do not rebuild this index.
    const taskById = computed(() => {
      const indexed = new Map<string, Task>()
      for (const task of useTasksStore().tasks) {
        if (!indexed.has(task.id)) indexed.set(task.id, task)
      }
      return indexed
    })
    let syncingBoard = false

    function flushActiveBoard(opts?: { touch?: boolean }) {
      if (syncingBoard) return
      const board = boards.value.find((item) => item.id === activeBoardId.value)
      if (!board) return
      board.branches = branches.value
      board.edges = edges.value as unknown[]
      
      
      if (board.shared) {
        const tasksStore = useTasksStore()
        const linked = new Set(collectBoardLinkedTaskIds(board))
        const snapshotTasks = tasksStore.tasks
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
            scheduleTimezone: task.scheduleTimezone,
            lastCompletedAt: task.lastCompletedAt,
            purchaseRewardId: task.purchaseRewardId,
            xpReward: task.xpReward,
            createdAt: task.createdAt,
            updatedAt: task.updatedAt,
            archivedAt: task.archivedAt,
          }))
        if (JSON.stringify(board.tasks || []) !== JSON.stringify(snapshotTasks)) board.tasks = snapshotTasks
      }
      
      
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
      edges.value = ((board.edges as Edge[]) || []).map((edge) => normalizeEdgePorts(edge))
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

    function setActiveBoard(boardId: string, opts: { claimLegacy?: boolean } = {}) {
      if (!boardId || boardId === activeBoardId.value) return
      const next = boards.value.find((board) => board.id === boardId)
      if (!next) return
      if (opts.claimLegacy !== false) ensureLegacyTasksClaimed()
      flushActiveBoard()
      bindBoard(next)
      if (next.tasks?.length) {
        useTasksStore().upsertSharedTasks(next.tasks, next.id)
      }
      normalizeBoard()
    }

    /**
     * Execute a synchronous mutation against another board, then restore the
     * user's original board. Both graphs are flushed before switching back.
     */
    function withBoardContext<T>(boardId: string, operation: () => T): T | null {
      const originalBoardId = activeBoardId.value
      const target = boards.value.find((board) => board.id === boardId)
      if (!target || target.role === 'viewer' || target.role === 'copy' ||
          (target.shared && !['owner', 'editor', 'member'].includes(target.role ?? ''))) return null
      if (boardId !== originalBoardId) setActiveBoard(boardId, { claimLegacy: false })
      try {
        return operation()
      } finally {
        flushActiveBoard({ touch: true })
        if (originalBoardId && originalBoardId !== activeBoardId.value) {
          setActiveBoard(originalBoardId, { claimLegacy: false })
        }
      }
    }

    function addBoard(
      partial?: Partial<Pick<BoardDoc, 'name' | 'icon' | 'markerColor'>>,
      options: { claimUnlinked?: boolean } = {}
    ) {
      if (!canAddBoard()) return null
      
      if (options.claimUnlinked !== false) claimUnlinkedTasksToActiveBoard()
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
        if (updates.edges)
          edges.value = ((board.edges as Edge[]) || []).map((edge) => normalizeEdgePorts(edge))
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
        if (doc.id === activeBoardId.value) remoteGraphUpdateCounter.value += 1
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
          inviteCode: doc.role === 'owner' ? (doc.inviteCode || local.inviteCode) : '',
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
      if (doc.id === activeBoardId.value) remoteGraphUpdateCounter.value += 1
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
      return parsePortHandle(handle)?.side ?? null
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
      } else {
        next = {
          ...next,
          sourceHandle: centralizePortHandle(next.sourceHandle),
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
          type: 'board-bezier',
          style: edgeStyle,
        } as Edge
      }

      return {
        ...next,
        sourceHandle: next.sourceHandle || sourcePort(next.source),
        targetHandle: next.targetHandle || targetPort(next.target),
        type: 'board-bezier',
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

    function collectReachableNodeIds(startId: string, allowed: ReadonlySet<string>): Set<string> {
      const visited = new Set<string>()
      const queue = [startId]
      const normalizedEdges: Edge[] = (edges.value as Edge[]).map((edge) =>
        normalizeEdgePorts(edge)
      )

      while (queue.length) {
        const currentId = queue.shift()!
        for (const edge of normalizedEdges) {
          if (edge.source !== currentId || !allowed.has(edge.target)) continue
          if (visited.has(edge.target)) continue
          visited.add(edge.target)
          queue.push(edge.target)
        }
      }

      return visited
    }

    function findBranchByMilestone(milestoneId: string): Branch | undefined {
      return getMilestoneLocation(milestoneId)?.branch
    }

    function findMilestone(milestoneId: string): Milestone | undefined {
      return getMilestoneLocation(milestoneId)?.milestone
    }

    function collectBranchTaskIds(branch: Branch): string[] {
      
      const milestoneTaskIds = new Set(
        (branch.milestones || []).flatMap((milestone) => milestone.taskIds || [])
      )
      if (!branch.directTaskIds) {
        branch.directTaskIds = (branch.taskIds || []).filter((id) => !milestoneTaskIds.has(id))
      }
      return [...milestoneTaskIds]
    }

    function syncBranchTaskIds(branch: Branch) {
      const next = collectBranchTaskIds(branch)
      const previous = branch.taskIds
      if (!Array.isArray(previous) || previous.length !== next.length || next.some((id, i) => previous[i] !== id)) {
        branch.taskIds = next
      }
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
      const indexed = taskById.value
      const linkedHorizon = milestone.taskIds
        .map((id) => indexed.get(id))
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
        // A stage can be started explicitly before its first task is completed.
        if (milestone.status !== 'active') milestone.status = 'pending'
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
      const taskRecord = useTasksStore().tasks.find(task => task.id === taskId)
      for (const board of boards.value) {
        const graphBranches = board.id === activeBoardId.value ? branches.value : (board.branches || [])
        let changed = false
        graphBranches.forEach((branch) => {
          if (!branch.milestones.some((milestone) => milestone.taskIds.includes(taskId))) return
          updateBranchStatus(branch)
          changed = true
        })
        if (board.shared && taskRecord && board.tasks?.some(task => task.id === taskId)) {
          board.tasks = board.tasks.map(task => task.id === taskId ? { ...task, ...taskRecord } : task)
          changed = true
        }
        if (changed) {
          board.updatedAt = new Date().toISOString()
          if (board.id === activeBoardId.value) flushActiveBoard({ touch: true })
        }
      }
    }

    function removeTaskFromMilestones(taskId: string) {
      for (const board of boards.value) {
        const graphBranches = board.id === activeBoardId.value ? branches.value : (board.branches || [])
        let changed = false
        graphBranches.forEach((branch) => {
          let branchChanged = false
          const milestoneIds = new Set(branch.milestones.flatMap(item => item.taskIds))
          const previousDirectIds = branch.directTaskIds ?? branch.taskIds.filter(id => !milestoneIds.has(id))
          const nextDirectTaskIds = previousDirectIds.filter((id) => id !== taskId)
          if (nextDirectTaskIds.length !== previousDirectIds.length) {
            branch.directTaskIds = nextDirectTaskIds
            branchChanged = true
          }
          branch.milestones.forEach((milestone) => {
            const nextTaskIds = milestone.taskIds.filter((id) => id !== taskId)
            if (nextTaskIds.length !== milestone.taskIds.length) {
              milestone.taskIds = nextTaskIds
              branchChanged = true
            }
          })
          if (branchChanged) {
            changed = true
            updateBranchStatus(branch)
          }
        })
        if (board.tasks?.some(task => task.id === taskId)) {
          board.tasks = board.tasks.filter(task => task.id !== taskId)
          changed = true
        }
        if (changed) {
          board.updatedAt = new Date().toISOString()
          if (board.id === activeBoardId.value) flushActiveBoard({ touch: true })
        }
      }
    }

    function restoreBoardGraph(
      boardId: string,
      graph: { branches: Branch[]; edges: Edge[] },
    ): boolean {
      return Boolean(withBoardContext(boardId, () => {
        branches.value = JSON.parse(JSON.stringify(graph.branches)) as Branch[]
        edges.value = JSON.parse(JSON.stringify(graph.edges)) as Edge[]
        normalizeBoard()
        flushActiveBoard({ touch: true })
        return true
      }))
    }

    function getTaskBoardIds(taskId: string): string[] {
      return boards.value.filter(board => {
        if (board.shared && board.tasks?.some(task => task.id === taskId)) return true
        const graphBranches = board.id === activeBoardId.value ? branches.value : (board.branches || [])
        return graphBranches.some(branch =>
          branch.taskIds.includes(taskId) ||
          (branch.directTaskIds || []).includes(taskId) ||
          branch.milestones.some(milestone => milestone.taskIds.includes(taskId)),
        )
      }).map(board => board.id)
    }

    function getTaskBoardLinks(taskId: string): TaskBoardLink[] {
      const links: TaskBoardLink[] = []
      for (const board of boards.value) {
        const graphBranches = board.id === activeBoardId.value ? branches.value : (board.branches || [])
        for (const branch of graphBranches) {
          const milestoneIds = branch.milestones
            .filter(milestone => milestone.taskIds.includes(taskId))
            .map(milestone => milestone.id)
          const direct = (branch.directTaskIds || []).includes(taskId) ||
            (!(branch.directTaskIds?.length) && branch.taskIds.includes(taskId) && milestoneIds.length === 0)
          if (direct || milestoneIds.length) {
            links.push({ boardId: board.id, branchId: branch.id, direct, milestoneIds })
          }
        }
        if (board.shared && board.tasks?.some(task => task.id === taskId) && !links.some(link => link.boardId === board.id)) {
          links.push({ boardId: board.id, snapshotOnly: true })
        }
      }
      return links
    }

    function canRestoreTaskBoardLinks(links: TaskBoardLink[]): boolean {
      return links.every(link => {
        if (!link || typeof link.boardId !== 'string') return false
        const board = boards.value.find(item => item.id === link.boardId)
        if (!board || board.role === 'viewer' || board.role === 'copy' ||
            (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return false
        if (link.snapshotOnly) return Boolean(board.shared)
        const graph = board.id === activeBoardId.value ? branches.value : (board.branches || [])
        const branch = graph.find(item => item.id === link.branchId)
        return Boolean(branch) && (!link.milestoneIds || Array.isArray(link.milestoneIds)) &&
          (link.milestoneIds || []).every(id => branch!.milestones.some(item => item.id === id))
      })
    }

    function restoreTaskBoardLinks(
      taskId: string,
      links: TaskBoardLink[],
    ): boolean {
      // Validate every destination before touching any graph. Missing stages or
      // revoked access must not produce a partly restored task.
      if (!canRestoreTaskBoardLinks(links)) return false
      const grouped = new Map<string, typeof links>()
      for (const link of links) {
        const current = grouped.get(link.boardId) || []
        current.push(link)
        grouped.set(link.boardId, current)
      }
      for (const [boardId, boardLinks] of grouped) {
        const restored = withBoardContext(boardId, () => {
          for (const link of boardLinks) {
            if (link.snapshotOnly) {
              const board = boards.value.find(item => item.id === boardId)
              const task = useTasksStore().tasks.find(item => item.id === taskId)
              if (!board || !task) return false
              if (!board.tasks?.some(item => item.id === taskId)) board.tasks = [...(board.tasks || []), task]
              continue
            }
            const branch = branches.value.find(item => item.id === link.branchId)
            if (!branch) return false
            if (link.direct) {
              branch.directTaskIds = [...new Set([...(branch.directTaskIds || []), taskId])]
            }
            for (const milestoneId of link.milestoneIds || []) {
              const milestone = branch.milestones.find(item => item.id === milestoneId)
              if (!milestone) return false
              if (!milestone.taskIds.includes(taskId)) milestone.taskIds = [...milestone.taskIds, taskId]
            }
            syncBranchTaskIds(branch)
            updateBranchStatus(branch)
            touchBranch(branch.id)
          }
          normalizeBoard()
          return true
        })
        if (!restored) return false
      }
      return true
    }

    function getBranchHorizonTasks(branchId: string) {
      const branch = branches.value.find((item) => item.id === branchId)
      if (!branch) return []
      const indexed = taskById.value
      return collectBranchTaskIds(branch)
        .map((id) => indexed.get(id))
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

    
    function getActiveBoardTaskIds(options?: { strict?: boolean }): string[] {
      graphRevision.value
      const board = getActiveBoard()
      if (!board) return []
      const linked = collectBoardLinkedTaskIds(board)
      const tasksStore = useTasksStore()

      
      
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

      if (linked.length > 0 || (options?.strict && boards.value.length > 1)) return linked

      
      const claimedElsewhere = new Set<string>()
      for (const other of boards.value) {
        if (other.id === board.id) continue
        for (const id of collectBoardLinkedTaskIds(other)) claimedElsewhere.add(id)
      }
      return tasksStore.tasks
        .filter((task) => task.type !== 'HABIT' && !task.sharedBoardIds?.length && !claimedElsewhere.has(task.id))
        .map((task) => task.id)
    }

    
    function claimUnlinkedTasksToActiveBoard() {
      const board = getActiveBoard()
      if (!board || board.shared) return
      const claimed = new Set<string>()
      for (const other of boards.value) {
        for (const id of collectBoardLinkedTaskIds(other)) claimed.add(id)
      }
      const unlinked = useTasksStore()
        .tasks.filter((task) => task.type !== 'HABIT' && !task.sharedBoardIds?.length && !claimed.has(task.id))
        .map((task) => task.id)
      if (!unlinked.length) return
      for (const taskId of unlinked) linkTaskToActiveBoard(taskId)
      graphRevision.value += 1
    }

    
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

    
    function linkTaskToActiveBoard(taskId: string) {
      if (!taskId) return
      const task = useTasksStore().tasks.find((item) => item.id === taskId)
      
      if (!task || task.type === 'HABIT' || !useTasksStore().canEditTask(taskId)) return
      const board = getActiveBoard()
      if (!board || board.role === 'viewer' || board.role === 'copy' ||
          (board.shared && !['owner', 'editor', 'member'].includes(board.role ?? ''))) return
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
      addEdge(createEdge(sourceId, milestone.id))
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
      const allowed = new Set(sourceBranch.milestones.map((milestone) => milestone.id))
      const movedIds = collectReachableNodeIds(milestoneId, allowed)
      movedIds.add(milestoneId)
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
        addEdge(createEdge(source, milestoneId))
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
      addEdge(createEdge(newBranchId, milestone.id))

      normalizeBoard()
    }

    function getOwnerBranchId(nodeId: string): string | null {
      if (getBranch(nodeId)) return nodeId
      return findBranchByMilestone(nodeId)?.id ?? null
    }

    function canConnectNodes(
      sourceId: string,
      targetId: string,
      options: { allowExisting?: boolean; ignoreEdgeId?: string } = {}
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
          (edge) => edge.id !== options.ignoreEdgeId && edge.source === sourceId && edge.target === targetId
        )
      ) {
        return { ok: false, reason: 'Такая связь уже существует' }
      }
      if (sourceKind === 'branch' && targetKind === 'branch') {
        return { ok: false, reason: 'Связывайте ветку с этапом' }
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

      addEdge(createEdge(sourceId, targetId, sourceHandle, targetHandle, edgeType))
      return { ok: true }
    }

    function reconnectEdge(
      edgeId: string,
      sourceId: string,
      targetId: string,
      sourceHandle?: string | null,
      targetHandle?: string | null,
    ): BoardActionResult {
      const current = edges.value.find((edge) => edge.id === edgeId)
      if (!current) return { ok: false, reason: 'Связь не найдена' }

      const check = canConnectNodes(sourceId, targetId, { ignoreEdgeId: edgeId })
      if (!check.ok) return check

      updateEdge({
        ...current,
        source: sourceId,
        target: targetId,
        sourceHandle: sourceHandle || sourcePort(sourceId),
        targetHandle: targetHandle || targetPort(targetId),
      })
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
      remoteGraphUpdate,
      lastTouchedBranchId,
      canAddBoard,
      setActiveBoard,
      withBoardContext,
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
      getTaskBoardIds,
      getTaskBoardLinks,
      restoreTaskBoardLinks,
      canRestoreTaskBoardLinks,
      restoreBoardGraph,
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
      reconnectEdge,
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
            const store = ctx.store as ReturnType<typeof useBranchesStore>
            try {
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
              accessAwareStorage.removeItem('carbon-branches')
              store.flushActiveBoard()
            }
          },
        }
      : undefined,
  }
)
