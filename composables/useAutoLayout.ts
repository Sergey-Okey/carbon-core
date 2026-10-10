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
}

export type NetworkLayoutResult = {
  nodes: Node[]
  edges: Edge[]
}

export type BoardInsets = { top: number; right: number; bottom: number; left: number }

export function getAutoLayoutFitOptions(
  nodeIds: string[],
  width: number,
  height: number,
  insets: Partial<BoardInsets> = {}
): FitViewParams {
  const shortestSide = Math.max(0, Math.min(width, height))
  const margin = Math.max(12, Math.min(24, Math.round(shortestSide * 0.02)))
  const horizontalPadding = Math.max(insets.left || 0, insets.right || 0) + margin
  const verticalPadding = Math.max(insets.top || 0, insets.bottom || 0) + margin

  return {
    nodes: nodeIds,
    padding: {
      top: verticalPadding,
      right: horizontalPadding,
      bottom: verticalPadding,
      left: horizontalPadding,
    },
    minZoom: 0.005,
    maxZoom: 1.1,
    duration: 420,
  }
}

export function getWheelZoomTarget(
  viewport: ViewportTransform,
  pointer: XYPosition,
  deltaY: number
): ViewportTransform {
  const zoom = Math.max(0.005, Math.min(1.8, viewport.zoom * Math.exp(-deltaY * 0.001)))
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
  const crossGap = Math.max(
    isCompact ? 20 : 24,
    Math.round(nodeSep * (isCompact ? 0.72 : isAiry ? 1.4 : 1))
  )
  const rankGap = Math.max(
    isCompact ? 48 : 64,
    Math.round(edgeGap * (isCompact ? 0.75 : isAiry ? 1.15 : 1)),
    Math.round(sample.width * (isAiry ? 0.32 : 0.28)),
    crossGap + 24
  )
  const ranker = mode === 'tree'
    ? 'tight-tree'
    : mode === 'row' || mode === 'staggered'
      ? 'longest-path'
      : 'network-simplex'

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
  packMode: NonNullable<LayoutOptions['packMode']> = 'grid'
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
  const targetWidth = packMode === 'grid'
    ? Math.max(widest, Math.sqrt(totalArea) * 1.45)
    : packMode === 'staggered'
      ? Math.max(widest, Math.sqrt(totalArea) * 1.6)
      : packMode === 'tree'
        ? Math.max(widest, Math.sqrt(totalArea) * 1.1)
        : Number.POSITIVE_INFINITY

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

function forcedFlowPorts(flow: HandleSide): { sourceSide: HandleSide; targetSide: HandleSide } {
  return { sourceSide: flow, targetSide: oppositeSide(flow) }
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
      options.packMode
    )

    // Restore preserved node positions
    preservedPositions.forEach((pos, id) => {
      const node = byId.get(id)
      if (node) node.position = pos
    })
    if (preservedPositions.size > 0) {
      resolvePreservedNodeOverlaps(layoutedNodes, byId, preserveNodes, snapGrid)
    }

    const { sourceSide, targetSide } = forcedFlowPorts(flow)
    const syncedEdges = validEdges.map((edge) => ({
      ...edge,
      sourceHandle: sourcePortId(edge.source, sourceSide),
      targetHandle: targetPortId(edge.target, targetSide),
      type: 'default',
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
    const { sourceSide, targetSide } = forcedFlowPorts(flow)
    return edges.map((edge) => {
      if (!byId.has(edge.source) || !byId.has(edge.target)) return edge
      return {
        ...edge,
        sourceHandle: sourcePortId(edge.source, sourceSide),
        targetHandle: targetPortId(edge.target, targetSide),
      }
    })
  }

  return { applyLayout, applyNetworkLayout, syncEdgeHandles }
}
