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

type DagEdge = { source: string; target: string }

type AxisSizes = {
  horizontal: boolean
  rankSize: (node: Node) => number
  crossSize: (node: Node) => number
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

function assignRanks(network: Network): Map<string, number> {
  const incoming = new Map<string, DagEdge[]>()
  const outgoing = new Map<string, DagEdge[]>()
  network.nodeIds.forEach((id) => {
    incoming.set(id, [])
    outgoing.set(id, [])
  })

  network.edges.forEach((edge) => {
    outgoing.get(edge.source)?.push(edge)
    incoming.get(edge.target)?.push(edge)
  })

  // Ранг — длина самого длинного пути от корня: алмазы (узел с двумя
  // родителями) попадают в общий нижний ранг, а не в ветку первого родителя.
  const rankById = new Map<string, number>()
  const remainingParents = new Map<string, number>()
  const queue: string[] = []
  network.nodeIds.forEach((id) => {
    const parentCount = (incoming.get(id) || []).length
    remainingParents.set(id, parentCount)
    if (parentCount === 0) rankById.set(id, 0)
  })
  network.nodeIds.forEach((id) => {
    if ((remainingParents.get(id) || 0) === 0) queue.push(id)
  })

  while (queue.length) {
    const id = queue.shift()!
    const rank = rankById.get(id) || 0
    for (const edge of outgoing.get(id) || []) {
      if (edge.target === id) continue
      const known = rankById.get(edge.target)
      if (known === undefined || rank + 1 > known) {
        rankById.set(edge.target, rank + 1)
      }
      const left = (remainingParents.get(edge.target) || 0) - 1
      remainingParents.set(edge.target, left)
      if (left === 0) queue.push(edge.target)
    }
  }

  network.nodeIds.forEach((id) => {
    if (!rankById.has(id)) rankById.set(id, 0)
  })

  return rankById
}

function orderRanks(
  ranks: Map<string, number>,
  byId: Map<string, Node>,
  edges: DagEdge[]
): Map<number, string[]> {
  const maxRank = Math.max(...[...ranks.values()], 0)
  const layers: string[][] = Array.from({ length: maxRank + 1 }, () => [])
  ranks.forEach((rank, id) => layers[rank]!.push(id))

  const nodeIds = [...ranks.keys()]
  const order = new Map<string, number>()
  nodeIds.forEach((id, index) => order.set(id, index))

  const barycenter = (id: string) => {
    let sum = 0
    let count = 0
    edges.forEach((edge) => {
      const other = edge.source === id ? edge.target : edge.target === id ? edge.source : null
      if (!other || !ranks.has(other)) return
      sum += order.get(other) ?? 0
      count += 1
    })
    return count ? sum / count : (order.get(id) ?? 0)
  }

  for (let pass = 0; pass < 4; pass += 1) {
    const sweepDown = pass % 2 === 0
    const layerRange = sweepDown
      ? layers.map((_, index) => index)
      : layers.map((_, index) => layers.length - 1 - index)

    layerRange.forEach((layerIndex) => {
      const layer = layers[layerIndex]
      layer.sort((first, second) => {
        const delta = barycenter(first) - barycenter(second)
        if (delta !== 0) return delta
        const firstNode = byId.get(first)
        const secondNode = byId.get(second)
        if (firstNode && secondNode && firstNode.type !== secondNode.type) {
          return firstNode.type === 'branch-node' ? -1 : 1
        }
        return order.get(first)! - order.get(second)!
      })
      layer.forEach((id, index) => order.set(id, index))
    })
  }

  const ordered: Map<number, string[]> = new Map()
  layers.forEach((layer, index) => ordered.set(index, layer))
  return ordered
}

function assignPositions(
  layers: Map<number, string[]>,
  rankById: Map<string, number>,
  byId: Map<string, Node>,
  edges: DagEdge[],
  axis: AxisSizes,
  nodeSep: number,
  edgeGap: number,
  snapGrid: number
): void {
  const rankSizeMax = Math.max(
    ...[...byId.values()].map((node) => axis.rankSize(node)),
    0
  )
  const rankStep = Math.round(Math.max(rankSizeMax + Math.max(64, edgeGap), rankSizeMax * 1.4))

  // Первичный проход: узел центрируется над своими детьми.
  const crossById = new Map<string, number>()
  const maxRank = Math.max(...[...rankById.values()], 0)
  for (let rank = maxRank; rank >= 0; rank -= 1) {
    const layer = layers.get(rank) || []
    layer.forEach((id) => {
      const node = byId.get(id)
      if (!node) return
      const childEdges = edges.filter((edge) => edge.source === id && rankById.has(edge.target))
      if (!childEdges.length) {
        crossById.set(id, 0)
        return
      }
      const childCross = childEdges
        .map((edge) => crossById.get(edge.target))
        .filter((value): value is number => value !== undefined)
      if (!childCross.length) {
        crossById.set(id, 0)
        return
      }
      const avg = childCross.reduce((sum, value) => sum + value, 0) / childCross.length
      crossById.set(id, avg)
    })
  }

  // Раскладка по слоям: в каждом слое узлы идут по порядку, без наложений.
  let crossCursor = 0
  for (let rank = 0; rank <= maxRank; rank += 1) {
    const layer = layers.get(rank) || []
    const positions: Array<{ id: string; cross: number }> = []

    layer.forEach((id, index) => {
      const node = byId.get(id)
      if (!node) return
      let cross = crossById.get(id) ?? 0
      if (index > 0) {
        const prev = positions[index - 1]
        if (prev) {
          const prevNode = byId.get(prev.id)
          if (prevNode) {
            const prevExtent = axis.crossSize(prevNode)
            const minCross = prev.cross + prevExtent / 2 + nodeSep + axis.crossSize(node) / 2
            if (cross < minCross) cross = minCross
          }
        }
      }
      positions.push({ id, cross })
    })

    positions.forEach(({ id, cross }) => {
      const node = byId.get(id)
      if (!node) return
      crossById.set(id, cross)
      const rankPos = rank * rankStep
      if (axis.horizontal) {
        node.position = { x: snap(rankPos, snapGrid), y: snap(cross - axis.crossSize(node) / 2, snapGrid) }
      } else {
        node.position = { x: snap(cross - axis.crossSize(node) / 2, snapGrid), y: snap(rankPos, snapGrid) }
      }
    })

    if (positions.length) {
      const last = positions[positions.length - 1]!
      const lastNode = byId.get(last.id)
      const layerExtent = lastNode ? last.cross + axis.crossSize(lastNode) / 2 : crossCursor
      crossCursor = Math.max(crossCursor, layerExtent + nodeSep)
    }
  }

  // Второй проход: родитель подтягивается к центру детей, если не задевает соседей.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let rank = maxRank; rank >= 0; rank -= 1) {
      const layer = layers.get(rank) || []
      const sorted = [...layer].sort((first, second) => (crossById.get(first) ?? 0) - (crossById.get(second) ?? 0))
      const desired = new Map<string, number>()
      sorted.forEach((id) => {
        const childEdges = edges.filter((edge) => edge.source === id && rankById.has(edge.target))
        if (!childEdges.length) return
        const childCross = childEdges
          .map((edge) => crossById.get(edge.target))
          .filter((value): value is number => value !== undefined)
        if (!childCross.length) return
        desired.set(id, childCross.reduce((sum, value) => sum + value, 0) / childCross.length)
      })
      if (!desired.size) continue

      let prevCross: number | null = null
      let prevExtent = 0
      sorted.forEach((id) => {
        const node = byId.get(id)
        if (!node) return
        const extent = axis.crossSize(node)
        let cross = desired.get(id) ?? crossById.get(id) ?? 0
        if (prevCross !== null) {
          const minCross = prevCross + prevExtent / 2 + nodeSep + extent / 2
          if (cross < minCross) cross = minCross
        }
        crossById.set(id, cross)
        prevCross = cross
        prevExtent = extent
        if (axis.horizontal) {
          node.position = { x: snap(rank * rankStep, snapGrid), y: snap(cross - extent / 2, snapGrid) }
        } else {
          node.position = { x: snap(cross - extent / 2, snapGrid), y: snap(rank * rankStep, snapGrid) }
        }
      })
    }
  }
}

function layoutSingleNetwork(
  network: Network,
  byId: Map<string, Node>,
  options: Required<Pick<LayoutOptions, 'edgeGap' | 'nodeSep' | 'snapGrid'>>,
  flow: HandleSide
): void {
  if (!network.nodeIds.length) return
  const { edgeGap, nodeSep, snapGrid } = options

  const rankById = assignRanks(network)
  const axis = treeAxis(flow)
  const layers = orderRanks(rankById, byId, network.edges)
  assignPositions(layers, rankById, byId, network.edges, axis, nodeSep, edgeGap, snapGrid)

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
