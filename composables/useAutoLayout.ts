import type { Edge, FitViewParams, Node, ViewportTransform, XYPosition } from '@vue-flow/core'
import dagre from 'dagre'

type LayoutDirection = 'TB' | 'LR'
type LayoutMode = NonNullable<LayoutOptions['packMode']>

export type HandleSide = 'top' | 'right' | 'bottom' | 'left'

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
  availableWidth?: number
}

export type NetworkLayoutResult = {
  nodes: Node[]
  edges: Edge[]
}

export type BoardInsets = { top: number; right: number; bottom: number; left: number }
export type BoardZoomLimits = { minZoom: number; maxZoom: number }

const defaultBoardZoomLimits: BoardZoomLimits = { minZoom: 0.005, maxZoom: 1.8 }

export function getAdaptiveBoardZoomLimits(
  nodes: Node[],
  width: number,
  height: number,
  insets: Partial<BoardInsets> = {}
): BoardZoomLimits {
  const margin = Math.max(12, Math.min(24, Math.round(Math.min(width, height) * 0.02)))
  const availableWidth = Math.max(1, width - (insets.left || 0) - (insets.right || 0) - margin * 2)
  const availableHeight = Math.max(1, height - (insets.top || 0) - (insets.bottom || 0) - margin * 2)

  if (nodes.length === 0 || width <= 0 || height <= 0) {
    return defaultBoardZoomLimits
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let maxNodeWidth = 0
  let maxNodeHeight = 0

  nodes.forEach((node) => {
    const size = getNodeSize(node)
    minX = Math.min(minX, node.position.x)
    minY = Math.min(minY, node.position.y)
    maxX = Math.max(maxX, node.position.x + size.width)
    maxY = Math.max(maxY, node.position.y + size.height)
    maxNodeWidth = Math.max(maxNodeWidth, size.width)
    maxNodeHeight = Math.max(maxNodeHeight, size.height)
  })

  const fitZoom = Math.min(
    availableWidth / Math.max(1, maxX - minX),
    availableHeight / Math.max(1, maxY - minY)
  )
  const maxZoom = Math.max(
    0.005,
    Math.min(1.8, availableWidth / maxNodeWidth, availableHeight / maxNodeHeight)
  )
  const minZoom = Math.min(maxZoom, Math.max(0.005, Math.min(1.1, fitZoom * 0.9)))

  return { minZoom, maxZoom }
}

export function getAutoLayoutFitOptions(
  nodeIds: string[],
  width: number,
  height: number,
  insets: Partial<BoardInsets> = {},
  zoomLimits: BoardZoomLimits = { minZoom: 0.005, maxZoom: 1.1 }
): FitViewParams {
  const shortestSide = Math.max(0, Math.min(width, height))
  const margin = Math.max(12, Math.min(24, Math.round(shortestSide * 0.02)))
  const leftPadding = Math.max(0, insets.left || 0) + margin
  const rightPadding = Math.max(0, insets.right || 0) + margin
  const topPadding = Math.max(0, insets.top || 0) + margin
  const bottomPadding = Math.max(0, insets.bottom || 0) + margin

  return {
    nodes: nodeIds,
    padding: {
      top: topPadding,
      right: rightPadding,
      bottom: bottomPadding,
      left: leftPadding,
    },
    minZoom: zoomLimits.minZoom,
    maxZoom: zoomLimits.maxZoom,
    duration: 420,
  }
}

export function getWheelZoomTarget(
  viewport: ViewportTransform,
  pointer: XYPosition,
  deltaY: number,
  zoomLimits: BoardZoomLimits = defaultBoardZoomLimits
): ViewportTransform {
  const zoom = Math.max(
    zoomLimits.minZoom,
    Math.min(zoomLimits.maxZoom, viewport.zoom * Math.exp(-deltaY * 0.001))
  )
  const flowX = (pointer.x - viewport.x) / viewport.zoom
  const flowY = (pointer.y - viewport.y) / viewport.zoom

  return {
    x: pointer.x - flowX * zoom,
    y: pointer.y - flowY * zoom,
    zoom,
  }
}

function snap(value: number, grid: number) {
  return Math.round(value / grid) * grid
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

function sourcePortId(nodeId: string, side: HandleSide) {
  return `source-${side}-${nodeId}`
}

function targetPortId(nodeId: string, side: HandleSide) {
  return `source-${side}-${nodeId}`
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

type Network = {
  branchId: string
  nodeIds: string[]
  edges: Edge[]
}

function getLinearNetworkOrder(network: Network): string[] | null {
  if (network.nodeIds.length < 24 || network.edges.length !== network.nodeIds.length - 1) {
    return null
  }

  const outgoing = new Map<string, string>()
  const incoming = new Set<string>()
  for (const edge of network.edges) {
    if (outgoing.has(edge.source) || incoming.has(edge.target)) return null
    outgoing.set(edge.source, edge.target)
    incoming.add(edge.target)
  }

  const roots = network.nodeIds.filter((id) => !incoming.has(id))
  if (roots.length !== 1) return null

  const order: string[] = []
  const visited = new Set<string>()
  let current: string | undefined = roots[0]
  while (current && !visited.has(current)) {
    order.push(current)
    visited.add(current)
    current = outgoing.get(current)
  }

  return order.length === network.nodeIds.length ? order : null
}

function layoutLinearNetwork(
  nodeIds: string[],
  byId: Map<string, Node>,
  rankGap: number,
  crossGap: number,
  snapGrid: number
) {
  const columnCount = Math.max(3, Math.ceil(Math.sqrt(nodeIds.length * 0.65)))
  const rowCount = Math.ceil(nodeIds.length / columnCount)
  const columnWidths = Array.from({ length: columnCount }, () => 0)
  const rowHeights = Array.from({ length: rowCount }, () => 0)
  const positions = nodeIds.map((id, index) => {
    const row = Math.floor(index / columnCount)
    const offset = index % columnCount
    const column = row % 2 === 0 ? offset : columnCount - offset - 1
    const node = byId.get(id)
    const size = node ? getNodeSize(node) : { width: 0, height: 0 }
    columnWidths[column] = Math.max(columnWidths[column], size.width)
    rowHeights[row] = Math.max(rowHeights[row], size.height)
    return { id, row, column }
  })
  const columnX: number[] = []
  const rowY: number[] = []

  columnWidths.forEach((width, index) => {
    columnX[index] = index === 0 ? 0 : columnX[index - 1] + columnWidths[index - 1] + rankGap
  })
  rowHeights.forEach((height, index) => {
    rowY[index] = index === 0 ? 0 : rowY[index - 1] + rowHeights[index - 1] + crossGap
  })

  positions.forEach(({ id, row, column }) => {
    const node = byId.get(id)
    if (!node) return
    node.position = {
      x: snap(columnX[column], snapGrid),
      y: snap(rowY[row], snapGrid),
    }
  })
}

function getEdgeHandleSides(source: Node, target: Node): { sourceSide: HandleSide; targetSide: HandleSide } {
  const sourceSize = getNodeSize(source)
  const targetSize = getNodeSize(target)
  const deltaX = target.position.x + targetSize.width / 2 - source.position.x - sourceSize.width / 2
  const deltaY = target.position.y + targetSize.height / 2 - source.position.y - sourceSize.height / 2
  const sourceSide: HandleSide = Math.abs(deltaX) >= Math.abs(deltaY)
    ? deltaX >= 0 ? 'right' : 'left'
    : deltaY >= 0 ? 'bottom' : 'top'

  return { sourceSide, targetSide: oppositeSide(sourceSide) }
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

type LayoutBox = { id: string; x: number; y: number; w: number; h: number }

function boxesOverlap(a: LayoutBox, b: LayoutBox, gapX: number, gapY: number) {
  return (
    a.x < b.x + b.w + gapX &&
    a.x + a.w + gapX > b.x &&
    a.y < b.y + b.h + gapY &&
    a.y + a.h + gapY > b.y
  )
}

function overlapAmount(aStart: number, aSize: number, bStart: number, bSize: number, gap: number) {
  return Math.min(aStart + aSize + gap, bStart + bSize + gap) - Math.max(aStart, bStart)
}

/**
 * Separate gaps per axis keep a calm cross-axis rhythm (nodeSep) while the rank
 * axis owns the larger edge gap (rankGap). A single shared gap inflates the
 * within-column spacing to the rank distance and breaks the timeline rhythm.
 */
function resolveNodeOverlaps(
  nodeIds: string[],
  byId: Map<string, Node>,
  rankGap: number,
  crossGap: number,
  snapGrid: number,
  rankAxis: 'x' | 'y' = 'x'
) {
  const gapX = rankAxis === 'x' ? rankGap : crossGap
  const gapY = rankAxis === 'x' ? crossGap : rankGap
  const boxes: LayoutBox[] = nodeIds
    .map((id) => {
      const node = byId.get(id)
      if (!node) return null
      const size = getNodeSize(node)
      return {
        id,
        x: node.position.x,
        y: node.position.y,
        w: size.width,
        h: size.height,
      }
    })
    .filter((box): box is LayoutBox => !!box)

  boxes.sort((a, b) =>
    rankAxis === 'x'
      ? a.x - b.x || a.y - b.y || a.id.localeCompare(b.id)
      : a.y - b.y || a.x - b.x || a.id.localeCompare(b.id)
  )

  for (let pass = 0; pass < 24; pass++) {
    let moved = false
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        if (!boxesOverlap(a, b, gapX, gapY)) continue

        const overlapX = overlapAmount(a.x, a.w, b.x, b.w, gapX)
        const overlapY = overlapAmount(a.y, a.h, b.y, b.h, gapY)
        const pushAlongRank = rankAxis === 'x' ? overlapY >= overlapX : overlapX >= overlapY

        if (pushAlongRank) {
          if (rankAxis === 'x') b.x = a.x + a.w + rankGap
          else b.y = a.y + a.h + rankGap
        } else if (rankAxis === 'x') {
          b.y = a.y + a.h + crossGap
        } else {
          b.x = a.x + a.w + crossGap
        }
        moved = true
      }
    }
    if (!moved) break
  }

  boxes.forEach((box) => {
    const node = byId.get(box.id)
    if (!node) return
    node.position = {
      x: snap(box.x, snapGrid),
      y: snap(box.y, snapGrid),
    }
  })
}

function resolvePreservedNodeOverlaps(
  nodes: Node[],
  byId: Map<string, Node>,
  fixedIds: Set<string>,
  snapGrid: number
) {
  const gap = 8
  const boxes = nodes.map((node) => {
    const size = getNodeSize(node)
    return {
      id: node.id,
      x: node.position.x,
      y: node.position.y,
      w: size.width,
      h: size.height,
    }
  })

  for (let pass = 0; pass < boxes.length * boxes.length; pass++) {
    let moved = false
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        if (!boxesOverlap(a, b, gap, gap)) continue
        const aFixed = fixedIds.has(a.id)
        const bFixed = fixedIds.has(b.id)
        if (aFixed && bFixed) continue

        const overlapX = overlapAmount(a.x, a.w, b.x, b.w, gap)
        const overlapY = overlapAmount(a.y, a.h, b.y, b.h, gap)
        const moveA = bFixed
        const moveHorizontally = overlapX <= overlapY

        if (moveA) {
          if (moveHorizontally) a.x = b.x - a.w - gap
          else a.y = b.y - a.h - gap
        } else if (moveHorizontally) {
          b.x = a.x + a.w + gap
        } else {
          b.y = a.y + a.h + gap
        }
        moved = true
      }
    }
    if (!moved) break
  }

  boxes.forEach((box) => {
    const node = byId.get(box.id)
    if (!node || fixedIds.has(box.id)) return
    node.position = {
      x: snap(box.x, snapGrid),
      y: snap(box.y, snapGrid),
    }
  })
}

function flowFromDirection(direction: LayoutDirection): HandleSide {
  return direction === 'TB' ? 'bottom' : 'right'
}

/**
 * Dagre layered layout (library default for Vue Flow graphs).
 * Per-branch graphs keep boards tidy; edges stay bezier via handle sync.
 */
function layoutSingleNetwork(
  network: Network,
  byId: Map<string, Node>,
  options: Required<Pick<LayoutOptions, 'edgeGap' | 'nodeSep' | 'snapGrid'>>,
  direction: LayoutDirection,
  mode: LayoutMode
): HandleSide {
  const { edgeGap, nodeSep, snapGrid } = options
  const flow = flowFromDirection(direction)
  const horizontal = flow === 'left' || flow === 'right'
  const rankAxis: 'x' | 'y' = horizontal ? 'x' : 'y'

  const branchNode =
    byId.get(network.branchId) ||
    network.nodeIds.map((id) => byId.get(id)!).find((node) => node?.type === 'branch-node')

  if (!branchNode) return flow

  const sample = getNodeSize(branchNode)
  const isCompact = mode === 'row'
  const isAiry = mode === 'staggered'
  const nodeCount = network.nodeIds.length
  const densityScale = nodeCount >= 80 ? 0.68 : nodeCount >= 40 ? 0.82 : 1
  const crossGap = Math.max(
    isCompact ? 20 : 24,
    Math.round(nodeSep * densityScale * (isCompact ? 0.72 : isAiry ? 1.4 : 1))
  )
  const rankGap = Math.max(
    isCompact ? 40 : 48,
    Math.round(edgeGap * densityScale * (isCompact ? 0.75 : isAiry ? 1.15 : 1)),
    Math.round(sample.width * (isAiry ? 0.32 : 0.28)),
    crossGap + 20
  )
  const ranker = mode === 'tree'
    ? 'tight-tree'
    : mode === 'row' || mode === 'staggered'
      ? 'longest-path'
      : 'network-simplex'

  const linearOrder = getLinearNetworkOrder(network)
  if (linearOrder) {
    const stageGap = Math.max(16, Math.min(40, crossGap, rankGap))
    layoutLinearNetwork(linearOrder, byId, stageGap, stageGap, snapGrid)
    return flow
  }

  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    align: mode === 'staggered' ? 'UR' : 'UL',
    ranker,
    nodesep: crossGap,
    ranksep: rankGap,
    edgesep: Math.max(8, Math.round(crossGap * 0.5)),
    marginx: 0,
    marginy: 0,
  })

  network.nodeIds.forEach((id) => {
    const node = byId.get(id)
    if (!node) return
    const size = getNodeSize(node)
    graph.setNode(id, { width: size.width, height: size.height })
  })

  network.edges.forEach((edge) => {
    if (!byId.has(edge.source) || !byId.has(edge.target)) return
    graph.setEdge(edge.source, edge.target)
  })

  dagre.layout(graph)

  network.nodeIds.forEach((id) => {
    const node = byId.get(id)
    const laid = graph.node(id)
    if (!node || !laid) return
    const size = getNodeSize(node)
    node.position = {
      x: snap(laid.x - size.width / 2, snapGrid),
      y: snap(laid.y - size.height / 2, snapGrid),
    }
  })

  if (mode === 'staggered') {
    const rankCoordinates = [...new Set(network.nodeIds.map((id) => {
      const node = byId.get(id)
      if (!node) return 0
      return Math.round(rankAxis === 'x' ? node.position.x : node.position.y)
    }))].sort((a, b) => a - b)
    const rankIndex = new Map(rankCoordinates.map((coordinate, index) => [coordinate, index]))
    const offset = snap(crossGap / 2, snapGrid)

    network.nodeIds.forEach((id) => {
      const node = byId.get(id)
      if (!node) return
      const rank = rankAxis === 'x' ? node.position.x : node.position.y
      if ((rankIndex.get(Math.round(rank)) || 0) % 2 !== 1) return
      if (rankAxis === 'x') node.position.y += offset
      else node.position.x += offset
    })
  }

  resolveNodeOverlaps(network.nodeIds, byId, rankGap, crossGap, snapGrid, rankAxis)

  const bounds = getComponentBounds(network.nodeIds, byId)
  if (Number.isFinite(bounds.minX)) {
    moveComponent(network.nodeIds, byId, -bounds.minX, -bounds.minY)
  }

  return flow
}

function packNetworks(
  networks: Network[],
  byId: Map<string, Node>,
  marginX: number,
  marginY: number,
  componentGap: number,
  snapGrid: number,
  packMode: NonNullable<LayoutOptions['packMode']> = 'grid',
  availableWidth?: number
) {
  const ordered = [...networks]
    .map((network) => ({ network, bounds: getComponentBounds(network.nodeIds, byId) }))
    .filter(({ bounds }) => Number.isFinite(bounds.minX))
    .sort((a, b) => a.network.branchId.localeCompare(b.network.branchId))
  if (ordered.length === 0) return

  const sizes = ordered.map(({ bounds }) => ({
    width: bounds.maxX - bounds.minX,
    height: bounds.maxY - bounds.minY,
  }))
  const totalArea = sizes.reduce((area, size) => area + size.width * size.height, 0)
  const widest = Math.max(...sizes.map((size) => size.width))
  const heuristicWidth = packMode === 'grid'
    ? Math.sqrt(totalArea) * 1.45
    : packMode === 'staggered'
      ? Math.sqrt(totalArea) * 1.6
      : packMode === 'tree'
        ? Math.sqrt(totalArea) * 1.1
        : Number.POSITIVE_INFINITY
  // Keep independent branches within the usable viewport width where possible.
  // A single branch may still exceed the viewport; fitView will scale it down.
  const viewportWidth = Number.isFinite(availableWidth) && (availableWidth || 0) > 0
    ? Math.max(widest, (availableWidth as number) - marginX * 2)
    : Number.POSITIVE_INFINITY
  const targetWidth = Math.max(widest, Math.min(heuristicWidth, viewportWidth))

  let cursorX = marginX
  let cursorY = marginY
  let rowHeight = 0
  let rowIndex = 0
  let rowHasItems = false

  ordered.forEach(({ network, bounds }) => {
    const width = bounds.maxX - bounds.minX
    const height = bounds.maxY - bounds.minY

    const startsNewRow = packMode === 'column' ||
      (rowHasItems && cursorX - marginX + width > targetWidth)
    if (startsNewRow) {
      cursorY += rowHeight + componentGap
      rowIndex++
      rowHeight = 0
      rowHasItems = false
    }

    const stagger = packMode === 'staggered' && rowIndex % 2 === 1
      ? snap(componentGap / 2, snapGrid)
      : 0
    if (!rowHasItems) cursorX = marginX + stagger

    moveComponent(
      network.nodeIds,
      byId,
      snap(cursorX - bounds.minX, snapGrid),
      snap(cursorY - bounds.minY, snapGrid)
    )

    cursorX += width + componentGap
    rowHeight = Math.max(rowHeight, height)
    rowHasItems = true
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
    const marginX = options.marginX || 16
    const marginY = options.marginY || 16
    const preserveNodes = options.preserveNodes || new Set()
    const flow = flowFromDirection(direction)

    const layoutedNodes = nodes.map((node) => ({
      ...node,
      position: { ...node.position },
    }))
    const byId = new Map(layoutedNodes.map((node) => [node.id, node]))
    const validEdges = edges.filter(
      (edge) => edge.source !== edge.target && byId.has(edge.source) && byId.has(edge.target)
    )

    // Store original positions of preserved nodes
    const preservedPositions = new Map<string, { x: number; y: number }>()
    preserveNodes.forEach((id) => {
      const node = byId.get(id)
      if (node) preservedPositions.set(id, { ...node.position })
    })

    const networks = collectBranchNetworks(layoutedNodes, validEdges)

    networks.forEach((network) => {
      layoutSingleNetwork(
        network,
        byId,
        { edgeGap, nodeSep, snapGrid },
        direction,
        options.packMode || 'grid'
      )
    })

    packNetworks(
      networks,
      byId,
      marginX,
      marginY,
      componentGap,
      snapGrid,
      options.packMode,
      options.availableWidth
    )

    // Restore preserved node positions
    preservedPositions.forEach((pos, id) => {
      const node = byId.get(id)
      if (node) node.position = pos
    })
    if (preservedPositions.size > 0) {
      resolvePreservedNodeOverlaps(layoutedNodes, byId, preserveNodes, snapGrid)
    }

    const syncedEdges = validEdges.map((edge) => {
      const sides = getEdgeHandleSides(byId.get(edge.source)!, byId.get(edge.target)!)
      return {
        ...edge,
        sourceHandle: sourcePortId(edge.source, sides.sourceSide),
        targetHandle: targetPortId(edge.target, sides.targetSide),
        type: 'default',
      }
    })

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
    return edges.map((edge) => {
      const source = byId.get(edge.source)
      const target = byId.get(edge.target)
      if (!source || !target) return edge
      const sides = getEdgeHandleSides(source, target)
      return {
        ...edge,
        sourceHandle: sourcePortId(edge.source, sides.sourceSide),
        targetHandle: targetPortId(edge.target, sides.targetSide),
      }
    })
  }

  return { applyLayout, applyNetworkLayout, syncEdgeHandles }
}
