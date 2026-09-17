import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import type { Edge } from '@vue-flow/core'
import { v4 as uuidv4 } from 'uuid'
import type { Branch, BranchId, Milestone } from '~/types/branch.types'
import { useTasksStore } from './tasks.store'
import { accessAwareStorage } from '~/utils/accessStorage'
import { isHorizonTask } from '~/utils/taskArchive'

const edgeStyle = { stroke: 'var(--dim)', strokeWidth: 1.35 }
const edgePathOptions = { curvature: 0 }
const defaultMarkerColor = '#d6d6d6'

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
  targetHandle?: string | null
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
    const branches = ref<Branch[]>([])
    const edges = shallowRef<Edge[]>([])
    const graphRevision = ref(0)
    const lastTouchedBranchId = ref('')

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
      return collectRelatedMilestoneIds(branchId)
    }

    function findBranchByMilestone(milestoneId: string): Branch | undefined {
      return getMilestoneLocation(milestoneId)?.branch
    }

    function findMilestone(milestoneId: string): Milestone | undefined {
      return getMilestoneLocation(milestoneId)?.milestone
    }

    function collectBranchTaskIds(branch: Branch): string[] {
      const reachableMilestoneIds = collectBranchMilestoneIds(branch.id)
      const reachableMilestones = getAllMilestones().filter((milestone) =>
        reachableMilestoneIds.has(milestone.id)
      )
      const milestoneTaskIds = new Set(reachableMilestones.flatMap((milestone) => milestone.taskIds))
      if (!branch.directTaskIds) {
        branch.directTaskIds = (branch.taskIds || []).filter((id) => !milestoneTaskIds.has(id))
      }
      const ids = new Set<string>(branch.directTaskIds)
      reachableMilestones.forEach((milestone) => {
        milestone.taskIds.forEach((id) => ids.add(id))
      })
      return [...ids]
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

    function getBranchTotalTasks(branchId: string): number {
      const branch = branches.value.find((item) => item.id === branchId)
      if (!branch) return 0
      return collectBranchTaskIds(branch).length
    }

    function getBranchCompletedTasks(branchId: string): number {
      const tasksStore = useTasksStore()
      const branch = branches.value.find((item) => item.id === branchId)
      if (!branch) return 0
      return collectBranchTaskIds(branch).filter(
        (id) => tasksStore.tasks.find((task) => task.id === id)?.done
      ).length
    }

    function getBranchTaskIds(branchId: string): string[] {
      const branch = branches.value.find((item) => item.id === branchId)
      return branch ? collectBranchTaskIds(branch) : []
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
    }

    function updateBranchPosition(
      branchId: string,
      position: { x: number; y: number }
    ) {
      const branch = branches.value.find((item) => item.id === branchId)
      if (branch) branch.position = position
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
      targetHandle?: string | null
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

      addEdge(createEdge(sourceId, targetId, sourceHandle, targetHandle))
      return { ok: true }
    }

    function replaceEdges(nextEdges: Edge[]) {
      edges.value = nextEdges.map((edge) => normalizeEdgePorts(edge))
      normalizeBoard()
    }

    if (import.meta.client) {
      syncAllBranchTaskIds()
      refreshAllBranches()
      cleanupEdges()
    }

    return {
      branches,
      edges,
      graphRevision,
      lastTouchedBranchId,
      addBranch,
      deleteBranch,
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
      getBranchTaskIds,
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
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-branches',
          storage: accessAwareStorage,
          afterHydrate: (ctx) => {
            try {
              const raw = accessAwareStorage.getItem('carbon-branches')
              if (!raw) return
              const parsed = JSON.parse(raw) as { edges?: Edge[] }
              if (!Array.isArray(parsed.edges)) return
              const store = ctx.store as ReturnType<typeof useBranchesStore>

              store.replaceEdges(parsed.edges)
            } catch {

            }
          },
        }
      : undefined,
  }
)
