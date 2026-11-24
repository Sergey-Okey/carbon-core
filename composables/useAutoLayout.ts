import type { Node, Edge } from '@vue-flow/core'
import { portHandleId, type HandleSide } from '../utils/boardPorts.ts'

export type LayoutDirection = 'TB' | 'LR' | 'RL' | 'BT'

type LayoutOptions = {
  nodeSep?: number
  rankSep?: number
  edgeGap?: number
  componentGap?: number
  marginX?: number
  marginY?: number
  snapGrid?: number
  packMode?: 'grid' | 'column' | 'row' | 'staggered' | 'tree'
  preserveNodes?: Set<string>
  boardWidth?: number
}

export type NetworkLayoutResult = {
  nodes: Node[]
  edges: Edge[]
}

type Network = {
  branchId: string
  nodeIds: string[]
  edges: Edge[]
}

type TreeNode = {
  id: string
  depth: number
  children: TreeNode[]
  crossExtent: number
}

type SideGroup = {
  rankStart: number
  rankEnd: number
  trees: TreeNode[]
  crossExtent: number
  laneIndex: number
}

type AxisSizes = {
  horizontal: boolean
  rankSize: (node: Node) => number
  crossSize: (node: Node) => number
}

function snap(value: number, grid: number) {
  return Math.round(value / grid) * grid
}

function snapCeiling(value: number, grid: number) {
  return Math.ceil(value / grid) * grid
}

function getNodeSize(node: Node) {
  const measured =
    (node as Node & { measured?: { width?: number; height?: number }; dimensions?: { width?: number; height?: number } })
      .measured ||
    (node as Node & { dimensions?: { width?: number; height?: number } }).dimensions
  const fallback =
    node.type === 'branch-node' ? { width: 240, height: 96 } : { width: 220, height: 92 }
  const width = Math.max(fallback.width, Number(measured?.width) || 0)
  const height = Math.max(fallback.height, Number(measured?.height) || 0)
  return { width, height }
}

function oppositeSide(side: HandleSide): HandleSide {
  if (side === 'top') return 'bottom'
  if (side === 'right') return 'left'
  if (side === 'bottom') return 'top'
  return 'right'
}

function flowFromDirection(direction: LayoutDirection): HandleSide {
  switch (direction) {
    case 'TB':
      return 'bottom'
    case 'BT':
      return 'top'
    case 'RL':
      return 'left'
    default:
      return 'right'
  }
}

function mirrorAxisOf(direction: LayoutDirection): 'x' | 'y' | null {
  if (direction === 'RL') return 'x'
  if (direction === 'BT') return 'y'
  return null
}

function nodeBranchId(node: Node): string | null {
  const data = node.data as { branchId?: string; type?: string } | undefined
  if (data?.branchId) return data.branchId
  if (node.type === 'branch-node') return node.id
  return null
}

function getComponentBounds(component: string[], byId: Map<string, Node>) {
  return component.reduce(
    (bounds, id) => {
      const node = byId.get(id)
      if (!node) return bounds
      const size = getNodeSize(node)
      return {
        minX: Math.min(bounds.minX, node.position.x),
        minY: Math.min(bounds.minY, node.position.y),
        maxX: Math.max(bounds.maxX, node.position.x + size.width),
        maxY: Math.max(bounds.maxY, node.position.y + size.height),
      }
    },
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  )
}

function moveComponent(component: string[], byId: Map<string, Node>, deltaX: number, deltaY: number) {
  component.forEach((id) => {
    const node = byId.get(id)
    if (!node) return
    node.position.x += deltaX
    node.position.y += deltaY
  })
}

function mirrorComponent(
  nodeIds: string[],
  byId: Map<string, Node>,
  axis: 'x' | 'y',
  snapGrid: number
) {
  const bounds = getComponentBounds(nodeIds, byId)
  if (!Number.isFinite(bounds.minX)) return
  const min = axis === 'x' ? bounds.minX : bounds.minY
  const span = axis === 'x' ? bounds.maxX - bounds.minX : bounds.maxY - bounds.minY

  nodeIds.forEach((id) => {
    const node = byId.get(id)
    if (!node) return
    const size = getNodeSize(node)
    const position = axis === 'x' ? node.position.x : node.position.y
    const extent = axis === 'x' ? size.width : size.height
    const mirrored = snap(min + (span - (position - min) - extent), snapGrid)
    if (axis === 'x') node.position.x = mirrored
    else node.position.y = mirrored
  })

  const normalized = getComponentBounds(nodeIds, byId)
  if (Number.isFinite(normalized.minX)) {
    moveComponent(nodeIds, byId, min - normalized.minX, min - normalized.minY)
  }
}

function collectBranchNetworks(nodes: Node[], edges: Edge[]): Network[] {
  const byBranch = new Map<string, string[]>()

  nodes.forEach((node) => {
    const branchId = nodeBranchId(node)
    if (!branchId) return
    const list = byBranch.get(branchId) || []
    list.push(node.id)
    byBranch.set(branchId, list)
  })

  const networks: Network[] = []
  byBranch.forEach((nodeIds, branchId) => {
    const idSet = new Set(nodeIds)
    const networkEdges = edges.filter(
      (edge) =>
        edge.source !== edge.target && idSet.has(edge.source) && idSet.has(edge.target)
    )
    networks.push({ branchId, nodeIds, edges: networkEdges })
  })

  return networks.sort((a, b) => a.branchId.localeCompare(b.branchId))
}

function treeAxis(flow: HandleSide): AxisSizes {
  const horizontal = flow === 'right' || flow === 'left'
  return {
    horizontal,
    rankSize: (node) => (horizontal ? getNodeSize(node).width : getNodeSize(node).height),
    crossSize: (node) => (horizontal ? getNodeSize(node).height : getNodeSize(node).width),
  }
}

function buildForest(network: Network, byId: Map<string, Node>): TreeNode[] {
  const outgoing = new Map<string, string[]>()
  const incoming = new Map<string, number>()
  network.nodeIds.forEach((id) => incoming.set(id, 0))

  network.edges.forEach((edge) => {
    const children = outgoing.get(edge.source) || []
    children.push(edge.target)
    outgoing.set(edge.source, children)
    incoming.set(edge.target, (incoming.get(edge.target) || 0) + 1)
  })

  const visited = new Set<string>()
  const roots: TreeNode[] = []

  const build = (id: string, depth: number): TreeNode => {
    visited.add(id)
    const children: TreeNode[] = []
    for (const childId of outgoing.get(id) || []) {
      if (visited.has(childId) || !byId.has(childId)) continue
      children.push(build(childId, depth + 1))
    }
    return { id, depth, children, crossExtent: 0 }
  }

  const branchNode =
    byId.get(network.branchId) ||
    network.nodeIds.map((id) => byId.get(id)!).find((node) => node?.type === 'branch-node')
  const rootId = branchNode?.id || network.nodeIds.find((id) => (incoming.get(id) || 0) === 0)
  if (rootId && byId.has(rootId)) roots.push(build(rootId, 0))

  network.nodeIds.forEach((id) => {
    if (visited.has(id) || !byId.has(id)) return
    roots.push(build(id, 0))
  })

  return roots
}

function measureTree(nodes: TreeNode[], byId: Map<string, Node>, axis: AxisSizes, gap: number): void {
  nodes.forEach((treeNode) => {
    const node = byId.get(treeNode.id)
    if (!node) return
    const own = axis.crossSize(node)
    if (!treeNode.children.length) {
      treeNode.crossExtent = own
      return
    }
    measureTree(treeNode.children, byId, axis, gap)
    const total =
      treeNode.children.reduce((sum, child) => sum + child.crossExtent, 0) +
      gap * (treeNode.children.length - 1)
    treeNode.crossExtent = Math.max(own, total)
  })
}

function placeTree(
  treeNodes: TreeNode[],
  byId: Map<string, Node>,
  axis: AxisSizes,
  gap: number,
  rankStep: number,
  crossStart: number,
  snapGrid: number
): void {
  let offset = crossStart
  treeNodes.forEach((treeNode) => {
    placeTreeNode(treeNode, byId, axis, gap, rankStep, offset, snapGrid)
    offset += treeNode.crossExtent + gap
  })
}

function placeTreeNode(
  treeNode: TreeNode,
  byId: Map<string, Node>,
  axis: AxisSizes,
  gap: number,
  rankStep: number,
  crossStart: number,
  snapGrid: number
): void {
  const node = byId.get(treeNode.id)
  if (!node) return
  const cross = crossStart + treeNode.crossExtent / 2 - axis.crossSize(node) / 2
  if (axis.horizontal) {
    node.position = { x: snap(treeNode.depth * rankStep, snapGrid), y: snap(cross, snapGrid) }
  } else {
    node.position = { x: snap(cross, snapGrid), y: snap(treeNode.depth * rankStep, snapGrid) }
  }

  if (!treeNode.children.length) return
  const total =
    treeNode.children.reduce((sum, child) => sum + child.crossExtent, 0) +
    gap * (treeNode.children.length - 1)
  let childOffset = crossStart + (treeNode.crossExtent - total) / 2
  treeNode.children.forEach((child) => {
    placeTreeNode(child, byId, axis, gap, rankStep, childOffset, snapGrid)
    childOffset += child.crossExtent + gap
  })
}

function getTreeMetrics(treeNode: TreeNode): { depth: number; size: number } {
  if (!treeNode.children.length) return { depth: 1, size: 1 }
  const children = treeNode.children.map(getTreeMetrics)
  return {
    depth: 1 + Math.max(...children.map((child) => child.depth)),
    size: 1 + children.reduce((total, child) => total + child.size, 0),
  }
}

function getPrimaryChild(treeNode: TreeNode): TreeNode | null {
  if (treeNode.children.length < 2) return treeNode.children[0] || null

  const ranked = treeNode.children
    .map((child) => ({ child, ...getTreeMetrics(child) }))
    .sort((a, b) => b.depth - a.depth || b.size - a.size)
  const first = ranked[0]
  const second = ranked[1]
  if (!first || !second) return first?.child || null

  return first.depth === second.depth && first.size === second.size ? null : first.child
}

function setTreeDepth(treeNode: TreeNode, depth = 0): void {
  treeNode.depth = depth
  treeNode.children.forEach((child) => setTreeDepth(child, depth + 1))
}

function getTreeIds(treeNodes: TreeNode[]): string[] {
  return treeNodes.flatMap((treeNode) => [
    treeNode.id,
    ...getTreeIds(treeNode.children),
  ])
}

function layoutTreeWithSpine(
  root: TreeNode,
  byId: Map<string, Node>,
  nodeSep: number,
  edgeGap: number,
  snapGrid: number,
  flow: HandleSide,
  crossStart: number
): number {
  const axis = treeAxis(flow)
  const rankSize = Math.max(
    ...getTreeIds([root]).map((id) => {
      const node = byId.get(id)
      return node ? axis.rankSize(node) : 0
    })
  )
  const rankStep = Math.round(Math.max(rankSize + Math.max(64, edgeGap), rankSize * 1.4))
  const spine: TreeNode[] = []
  const primaryById = new Map<string, TreeNode | null>()
  let current: TreeNode | undefined = root

  while (current) {
    spine.push(current)
    const primary = getPrimaryChild(current)
    primaryById.set(current.id, primary)
    current = primary || undefined
  }

  const spineCrossSize = Math.max(
    ...spine.map((treeNode) => {
      const node = byId.get(treeNode.id)
      return node ? axis.crossSize(node) : 0
    })
  )
  const groups: SideGroup[] = []

  spine.forEach((treeNode, index) => {
    const primary = primaryById.get(treeNode.id)
    const sideTrees = treeNode.children.filter((child) => child !== primary)
    if (!sideTrees.length) return

    sideTrees.forEach((sideTree) => setTreeDepth(sideTree))
    measureTree(sideTrees, byId, axis, nodeSep)
    const crossExtent =
      sideTrees.reduce((total, sideTree) => total + sideTree.crossExtent, 0) +
      nodeSep * (sideTrees.length - 1)
    const deepestSideTree = Math.max(
      ...sideTrees.map((sideTree) => getTreeMetrics(sideTree).depth)
    )
    const rankStart = (index + 1) * rankStep

    groups.push({
      rankStart,
      rankEnd: rankStart + (deepestSideTree - 1) * rankStep + rankSize + nodeSep,
      trees: sideTrees,
      crossExtent,
      laneIndex: -1,
    })
  })

  const lanes: Array<{ intervals: Array<{ start: number; end: number }>; crossExtent: number }> = []
  groups.forEach((group) => {
    let laneIndex = lanes.findIndex((lane) =>
      lane.intervals.every(
        (interval) => group.rankStart >= interval.end || group.rankEnd <= interval.start
      )
    )
    if (laneIndex === -1) {
      laneIndex = lanes.length
      lanes.push({ intervals: [], crossExtent: 0 })
    }

    group.laneIndex = laneIndex
    const lane = lanes[laneIndex]!
    lane.intervals.push({ start: group.rankStart, end: group.rankEnd })
    lane.crossExtent = Math.max(lane.crossExtent, group.crossExtent)
  })

  spine.forEach((treeNode, index) => {
    const node = byId.get(treeNode.id)
    if (node) {
      node.position = axis.horizontal
        ? { x: snap(index * rankStep, snapGrid), y: snap(crossStart, snapGrid) }
        : { x: snap(crossStart, snapGrid), y: snap(index * rankStep, snapGrid) }
    }
  })

  const laneCrossStarts: number[] = []
  let nextLaneCrossStart = crossStart + spineCrossSize + (lanes.length ? nodeSep : 0)
  lanes.forEach((lane) => {
    laneCrossStarts.push(nextLaneCrossStart)
    nextLaneCrossStart += lane.crossExtent + edgeGap
  })

  groups.forEach((group) => {
    const lane = lanes[group.laneIndex]
    const laneCrossStart = laneCrossStarts[group.laneIndex]
    if (!lane || laneCrossStart === undefined) return
    const groupCrossStart = laneCrossStart + (lane.crossExtent - group.crossExtent) / 2
    placeTree(group.trees, byId, axis, nodeSep, rankStep, groupCrossStart, snapGrid)
    moveComponent(
      getTreeIds(group.trees),
      byId,
      axis.horizontal ? snap(group.rankStart, snapGrid) : 0,
      axis.horizontal ? 0 : snap(group.rankStart, snapGrid)
    )
  })

  const crossExtent =
    spineCrossSize +
    (lanes.length
      ? nodeSep +
        lanes.reduce((total, lane) => total + lane.crossExtent, 0) +
        edgeGap * Math.max(0, lanes.length - 1)
      : 0)
  return crossExtent
}

function layoutSingleNetwork(
  network: Network,
  byId: Map<string, Node>,
  options: Required<Pick<LayoutOptions, 'edgeGap' | 'nodeSep' | 'snapGrid'>>,
  flow: HandleSide
): void {
  if (!network.nodeIds.length) return
  const { edgeGap, nodeSep, snapGrid } = options

  const roots = buildForest(network, byId)
  let crossStart = 0
  roots.forEach((root) => {
    const crossExtent = layoutTreeWithSpine(
      root,
      byId,
      nodeSep,
      edgeGap,
      snapGrid,
      flow,
      crossStart
    )
    crossStart = snapCeiling(crossStart + crossExtent + nodeSep, snapGrid)
  })

  const bounds = getComponentBounds(network.nodeIds, byId)
  if (Number.isFinite(bounds.minX)) {
    moveComponent(network.nodeIds, byId, -bounds.minX, -bounds.minY)
  }
}

const BASELINE_BOARD_WIDTH = 1180
const STAGGERED_ROW_RATIO = 860 / BASELINE_BOARD_WIDTH
const TREE_ROW_RATIO = 680 / BASELINE_BOARD_WIDTH

function rowLimitFor(
  packMode: NonNullable<LayoutOptions['packMode']>,
  boardWidth?: number
): number {
  if (packMode === 'row') return Number.POSITIVE_INFINITY
  const width = boardWidth && boardWidth > 0 ? boardWidth : BASELINE_BOARD_WIDTH
  if (packMode === 'staggered') return Math.round(width * STAGGERED_ROW_RATIO)
  if (packMode === 'tree') return Math.round(width * TREE_ROW_RATIO)
  return width
}

function packNetworks(
  networks: Network[],
  byId: Map<string, Node>,
  marginX: number,
  marginY: number,
  componentGap: number,
  snapGrid: number,
  packMode: NonNullable<LayoutOptions['packMode']> = 'grid',
  boardWidth?: number
) {
  const ordered = [...networks].sort((a, b) => a.branchId.localeCompare(b.branchId))
  let cursorX = marginX
  let cursorY = marginY
  let rowHeight = 0
  const rowLimit = rowLimitFor(packMode, boardWidth)

  ordered.forEach((network, index) => {
    const bounds = getComponentBounds(network.nodeIds, byId)
    if (!Number.isFinite(bounds.minX)) return
    const width = bounds.maxX - bounds.minX
    const height = bounds.maxY - bounds.minY

    const forceColumn = packMode === 'column'
    if (forceColumn || (cursorX > marginX && cursorX + width > rowLimit)) {
      const rowIndex = forceColumn ? index : Math.floor(index / 2)
      cursorX = marginX
      cursorY += rowHeight + componentGap
      rowHeight = 0
      if (packMode === 'staggered' || packMode === 'tree') {
        cursorX += rowIndex % 2 === 1 ? 160 : 0
      }
    }

    moveComponent(
      network.nodeIds,
      byId,
      snap(cursorX - bounds.minX, snapGrid),
      snap(cursorY - bounds.minY, snapGrid)
    )

    const branchNode = byId.get(network.branchId)
    if (branchNode && packMode === 'column') {
      moveComponent(network.nodeIds, byId, snap(marginX - branchNode.position.x, snapGrid), 0)
    } else if (branchNode && packMode === 'row') {
      moveComponent(network.nodeIds, byId, 0, snap(marginY - branchNode.position.y, snapGrid))
    }
    cursorX += width + componentGap
    rowHeight = Math.max(rowHeight, height)
  })
}

function resolveEdgePorts(
  source: Node,
  target: Node,
  flow: HandleSide
): { sourceSide: HandleSide; targetSide: HandleSide } {
  const sourceSize = getNodeSize(source)
  const targetSize = getNodeSize(target)
  const dx = target.position.x + targetSize.width / 2 - (source.position.x + sourceSize.width / 2)
  const dy = target.position.y + targetSize.height / 2 - (source.position.y + sourceSize.height / 2)

  if (dx === 0 && dy === 0) return { sourceSide: flow, targetSide: oppositeSide(flow) }

  const rankDelta = flow === 'right' ? dx : flow === 'left' ? -dx : flow === 'bottom' ? dy : -dy
  if (rankDelta !== 0) {
    const sourceSide = rankDelta > 0 ? flow : oppositeSide(flow)
    return { sourceSide, targetSide: oppositeSide(sourceSide) }
  }

  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  const sourceSide: HandleSide = absX >= absY
    ? dx >= 0
      ? 'right'
      : 'left'
    : dy >= 0
      ? 'bottom'
      : 'top'

  return { sourceSide, targetSide: oppositeSide(sourceSide) }
}

function syncEdgePorts(edges: Edge[], byId: Map<string, Node>, flow: HandleSide): Edge[] {
  return edges.map((edge) => {
    const sourceNode = byId.get(edge.source)
    const targetNode = byId.get(edge.target)
    if (!sourceNode || !targetNode) return edge
    const { sourceSide, targetSide } = resolveEdgePorts(sourceNode, targetNode, flow)
    return {
      ...edge,
      sourceHandle: portHandleId(edge.source, sourceSide),
      targetHandle: portHandleId(edge.target, targetSide),
    }
  })
}

export function useAutoLayout() {
  function applyNetworkLayout(
    nodes: Node[],
    edges: Edge[],
    direction: LayoutDirection = 'LR',
    options: LayoutOptions = {}
  ): NetworkLayoutResult {
    if (nodes.length === 0) return { nodes: [], edges }

    const snapGrid = options.snapGrid || 4
    const nodeSep = options.nodeSep || 40
    const edgeGap = options.edgeGap || options.rankSep || 96
    const componentGap = options.componentGap || 48
    const marginX = options.marginX ?? 16
    const marginY = options.marginY ?? 16
    const preserveNodes = options.preserveNodes || new Set()
    const flow = flowFromDirection(direction)
    const mirrorAxis = mirrorAxisOf(direction)

    const layoutedNodes = nodes.map((node) => ({
      ...node,
      position: { ...node.position },
    }))
    const byId = new Map(layoutedNodes.map((node) => [node.id, node]))
    const validEdges = edges.filter(
      (edge) => edge.source !== edge.target && byId.has(edge.source) && byId.has(edge.target)
    )

    const preservedPositions = new Map<string, { x: number; y: number }>()
    preserveNodes.forEach((id) => {
      const node = byId.get(id)
      if (node) preservedPositions.set(id, { ...node.position })
    })

    const networks = collectBranchNetworks(layoutedNodes, validEdges)

    networks.forEach((network) => {
      layoutSingleNetwork(network, byId, { edgeGap, nodeSep, snapGrid }, flow)
      if (mirrorAxis) mirrorComponent(network.nodeIds, byId, mirrorAxis, snapGrid)
    })

    packNetworks(
      networks,
      byId,
      marginX,
      marginY,
      componentGap,
      snapGrid,
      options.packMode,
      options.boardWidth
    )

    preservedPositions.forEach((pos, id) => {
      const node = byId.get(id)
      if (node) node.position = pos
    })

    const syncedEdges = syncEdgePorts(validEdges, byId, flow).map((edge) => ({
      ...edge,
      type: 'board-bezier',
    }))

    return { nodes: layoutedNodes, edges: syncedEdges }
  }

  function applyLayout(
    nodes: Node[],
    edges: Edge[],
    direction: LayoutDirection = 'LR',
    options: LayoutOptions = {}
  ) {
    return applyNetworkLayout(nodes, edges, direction, options).nodes
  }

  function syncEdgeHandles(
    edges: Edge[],
    byId: Map<string, Node>,
    flow: HandleSide = 'right'
  ): Edge[] {
    return syncEdgePorts(edges, byId, flow)
  }

  return { applyLayout, applyNetworkLayout, syncEdgeHandles }
}
