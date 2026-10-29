import type { Node, Edge } from '@vue-flow/core'
import dagre from 'dagre'
import {
  MAX_PORT_SLOTS,
  PORT_SLOT_OFFSETS,
  portHandleId,
  type HandleSide,
} from '../utils/boardPorts.ts'

/** dagre умеет только TB/LR — RL и BT это те же LR/TB с зеркалом по оси рангов. */
export type LayoutDirection = 'TB' | 'LR' | 'RL' | 'BT'
type DagreDirection = 'TB' | 'LR'

// Контракт id портов живёт в utils/boardPorts.ts (его же читают стор и ветви
// узлов). Здесь он только импортирован — реэкспорта нет, иначе Nuxt ругается на
// дублирующиеся auto-import имена composables/ и utils/.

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
  /** Ширина области доски в px — пределы строк pack-режимов считаются от неё. */
  boardWidth?: number
}

export type NetworkLayoutResult = {
  nodes: Node[]
  edges: Edge[]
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

function sourcePortId(nodeId: string, side: HandleSide, slot = 0) {
  return portHandleId(nodeId, side, slot)
}

function targetPortId(nodeId: string, side: HandleSide, slot = 0) {
  return portHandleId(nodeId, side, slot)
}

/** Ось, вдоль которой dagre раскладывает ранги, для выбранного направления потока. */
function dagreDirectionOf(direction: LayoutDirection): DagreDirection {
  return direction === 'TB' || direction === 'BT' ? 'TB' : 'LR'
}

/** RL зеркалит x, BT зеркалит y; TB/LR остаются как есть. */
function mirrorAxisOf(direction: LayoutDirection): 'x' | 'y' | null {
  if (direction === 'RL') return 'x'
  if (direction === 'BT') return 'y'
  return null
}

/** Сторона, в которую «смотрит» поток — фолбэк для коллизий и диагоналей впритык. */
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

/**
 * Зеркало сети вокруг её же bounds: ранги разворачиваются, поперечный порядок
 * внутри ранга остаётся тем же. Пересечения после отражения не появляются —
 * это жёсткое перемещение уже непересекающейся раскладки.
 */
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

function layoutSingleNetwork(
  network: Network,
  byId: Map<string, Node>,
  options: Required<Pick<LayoutOptions, 'edgeGap' | 'nodeSep' | 'snapGrid'>>,
  direction: DagreDirection,
  mirrorAxis: 'x' | 'y' | null = null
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
  const crossGap = Math.max(28, nodeSep + 16)
  
  
  
  const rankGap = Math.max(64, edgeGap + 16, Math.round(sample.width * 0.32), crossGap * 2)

  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    align: 'UL',
    nodesep: Math.max(16, nodeSep),
    ranksep: rankGap,
    edgesep: Math.max(8, Math.round(nodeSep * 0.5)),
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

  resolveNodeOverlaps(network.nodeIds, byId, rankGap, crossGap, snapGrid, rankAxis)

  const bounds = getComponentBounds(network.nodeIds, byId)
  if (Number.isFinite(bounds.minX)) {
    moveComponent(network.nodeIds, byId, -bounds.minX, -bounds.minY)
  }

  if (mirrorAxis) mirrorComponent(network.nodeIds, byId, mirrorAxis, snapGrid)

  return flow
}

// Базовая ширина доски, из которой сняты прежние зашитые пределы строк (860 / 680 / 1180).
// Без boardWidth ratios дают ровно те же числа — дефолтное поведение не меняется.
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
      moveComponent(
        network.nodeIds,
        byId,
        snap(marginX - branchNode.position.x, snapGrid),
        0
      )
    } else if (branchNode && packMode === 'row') {
      moveComponent(
        network.nodeIds,
        byId,
        0,
        snap(marginY - branchNode.position.y, snapGrid)
      )
    }
    cursorX += width + componentGap
    rowHeight = Math.max(rowHeight, height)
  })
}

function forcedFlowPorts(flow: HandleSide): { sourceSide: HandleSide; targetSide: HandleSide } {
  return { sourceSide: flow, targetSide: oppositeSide(flow) }
}

/**
 * Стороны портов ребра — по фактическому взаимному положению прямоугольников.
 * Единый "поток на всех" ломается на ломаном раскладе: после resolveNodeOverlaps,
 * pack-а и preserveNodes узлы могут стоять левее/выше источника, и ребро уезжает не туда.
 */
function resolveEdgePorts(
  source: Node,
  target: Node,
  flow: HandleSide
): { sourceSide: HandleSide; targetSide: HandleSide } {
  const sourceSize = getNodeSize(source)
  const targetSize = getNodeSize(target)
  const dx = target.position.x + targetSize.width / 2 - (source.position.x + sourceSize.width / 2)
  const dy = target.position.y + targetSize.height / 2 - (source.position.y + sourceSize.height / 2)

  if (dx === 0 && dy === 0) return forcedFlowPorts(flow)

  const absX = Math.abs(dx)
  const absY = Math.abs(dy)
  // Диагональ впритык — держимся направления потока, как раньше.
  if (absX === absY) return forcedFlowPorts(flow)

  const sourceSide: HandleSide = absX > absY
    ? dx > 0
      ? 'right'
      : 'left'
    : dy > 0
      ? 'bottom'
      : 'top'

  return { sourceSide, targetSide: oppositeSide(sourceSide) }
}

type PortPlanEntry = {
  index: number
  role: 'source' | 'target'
  sortKey: number
}

type PortPlanItem = {
  index: number
  source: string
  target: string
  sourceSide: HandleSide
  targetSide: HandleSide
}

/** Координата, вдоль которой надо расставлять точки: перпендикуляр к стороне. */
function portSortKey(node: Node, side: HandleSide): number {
  const size = getNodeSize(node)
  return side === 'left' || side === 'right'
    ? node.position.y + size.height / 2
    : node.position.x + size.width / 2
}

/**
 * Разводка точек входа/выхода по стороне узла.
 *
 * На одной стороне узла может сходиться несколько рёбер; если все они идут в
 * центр стороны, линии накладываются друг на друга у самой карточки. Здесь рёбра
 * одной стороны сортируются по положению противоположного конца и получают
 * смещения вдоль стороны в том же порядке — ранги и дерево не трогаются,
 * уходит только наложение у общей точки.
 */
function assignPortSlots(
  plan: PortPlanItem[],
  byId: Map<string, Node>
): Map<number, { source: number; target: number }> {
  const groups = new Map<string, PortPlanEntry[]>()

  const push = (nodeId: string, side: HandleSide, entry: PortPlanEntry) => {
    const key = `${nodeId}|${side}`
    const list = groups.get(key) || []
    list.push(entry)
    groups.set(key, list)
  }

  plan.forEach((item) => {
    const sourceNode = byId.get(item.source)
    const targetNode = byId.get(item.target)
    if (!sourceNode || !targetNode) return
    push(item.source, item.sourceSide, {
      index: item.index,
      role: 'source',
      sortKey: portSortKey(targetNode, item.sourceSide),
    })
    push(item.target, item.targetSide, {
      index: item.index,
      role: 'target',
      sortKey: portSortKey(sourceNode, item.targetSide),
    })
  })

  const slots = new Map<number, { source: number; target: number }>()

  groups.forEach((entries) => {
    entries.sort(
      (a, b) =>
        a.sortKey - b.sortKey ||
        a.index - b.index ||
        (a.role === b.role ? 0 : a.role === 'source' ? -1 : 1)
    )
    const used = Math.min(entries.length, MAX_PORT_SLOTS)
    // Смещения фиксированы за индексом, поэтому берём первые N индексов и
    // расставляем их по возрастанию координаты — порядок точек = порядок рёбер.
    const ordered = Array.from({ length: used }, (_, slot) => slot).sort(
      (a, b) => PORT_SLOT_OFFSETS[a] - PORT_SLOT_OFFSETS[b]
    )

    entries.forEach((entry, position) => {
      const current = slots.get(entry.index) || { source: 0, target: 0 }
      current[entry.role] = position < used ? ordered[position] : 0
      slots.set(entry.index, current)
    })
  })

  return slots
}

/**
 * Полный пересчёт портов: сторона по фактическим прямоугольникам + слот вдоль
 * стороны, чтобы кратные рёбра одного узла не входили в одну точку.
 */
function syncEdgePorts(edges: Edge[], byId: Map<string, Node>, flow: HandleSide): Edge[] {
  const plan: PortPlanItem[] = []
  const planByIndex = new Map<number, PortPlanItem>()

  edges.forEach((edge, index) => {
    const sourceNode = byId.get(edge.source)
    const targetNode = byId.get(edge.target)
    if (!sourceNode || !targetNode) return
    const { sourceSide, targetSide } = resolveEdgePorts(sourceNode, targetNode, flow)
    const item: PortPlanItem = {
      index,
      source: edge.source,
      target: edge.target,
      sourceSide,
      targetSide,
    }
    plan.push(item)
    planByIndex.set(index, item)
  })

  const slots = assignPortSlots(plan, byId)

  return edges.map((edge, index) => {
    const item = planByIndex.get(index)
    if (!item) return edge
    const edgeSlots = slots.get(index) || { source: 0, target: 0 }
    return {
      ...edge,
      sourceHandle: sourcePortId(item.source, item.sourceSide, edgeSlots.source),
      targetHandle: targetPortId(item.target, item.targetSide, edgeSlots.target),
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
    const marginX = options.marginX || 16
    const marginY = options.marginY || 16
    const preserveNodes = options.preserveNodes || new Set()
    const flow = flowFromDirection(direction)
    const dagreDir = dagreDirectionOf(direction)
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
      layoutSingleNetwork(network, byId, { edgeGap, nodeSep, snapGrid }, dagreDir, mirrorAxis)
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

    // Порты считаются уже по финальным позициям — после pack-а и возврата preserveNodes.
    const syncedEdges = syncEdgePorts(validEdges, byId, flow).map((edge) => ({
      ...edge,
      type: 'smoothstep',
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
