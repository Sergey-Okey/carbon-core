import assert from 'node:assert/strict'
import test from 'node:test'
import {
    getAdaptiveBoardZoomLimits,
    getAutoLayoutFitOptions,
    getWheelZoomTarget,
    useAutoLayout,
} from '../composables/useAutoLayout.ts'

const { applyNetworkLayout } = useAutoLayout()

function branchNode(id, y = 0) {
  return {
    id,
    type: 'branch-node',
    position: { x: 0, y },
    data: { branchId: id },
  }
}

function milestoneNode(id, branchId, y = 0) {
  return {
    id,
    type: 'milestone-node',
    position: { x: 0, y },
    data: { branchId },
  }
}

function edge(source, target) {
  return { id: `${source}->${target}`, source, target }
}

function boxes(nodes, gap = 0) {
  return nodes.map((node) => {
    const fallbackWidth = node.type === 'branch-node' ? 240 : 220
    const fallbackHeight = node.type === 'branch-node' ? 96 : 92
    const width = Math.max(fallbackWidth, Number(node.measured?.width) || 0)
    const height = Math.max(fallbackHeight, Number(node.measured?.height) || 0)
    return {
      id: node.id,
      x: node.position.x,
      y: node.position.y,
      w: width,
      h: height,
    }
  }).filter((box) => {
    void gap
    return true
  })
}

function hasOverlap(nodes, gap = 24) {
  const list = boxes(nodes)
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]
      const b = list[j]
      const overlap =
        a.x < b.x + b.w + gap &&
        a.x + a.w + gap > b.x &&
        a.y < b.y + b.h + gap &&
        a.y + a.h + gap > b.y
      if (overlap) return `${a.id} overlaps ${b.id}`
    }
  }
  return null
}

function boundsOf(nodes) {
  return nodes.reduce(
    (bounds, node) => {
      const width = node.type === 'branch-node' ? 240 : 220
      const height = node.type === 'branch-node' ? 96 : 92
      return {
        minX: Math.min(bounds.minX, node.position.x),
        minY: Math.min(bounds.minY, node.position.y),
        maxX: Math.max(bounds.maxX, node.position.x + width),
        maxY: Math.max(bounds.maxY, node.position.y + height),
      }
    },
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  )
}

test('diamond DAG does not double-count the shared sink', () => {
  const nodes = [
    branchNode('B', 200),
    milestoneNode('left', 'B', 80),
    milestoneNode('right', 'B', 320),
    milestoneNode('sink', 'B', 200),
  ]
  const edges = [
    edge('B', 'left'),
    edge('B', 'right'),
    edge('left', 'sink'),
    edge('right', 'sink'),
  ]

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  assert.ok(byId.sink.position.x > byId.left.position.x)
  assert.ok(byId.sink.position.x > byId.right.position.x)
  assert.equal(hasOverlap(layouted, 8), null)

  const height = boundsOf(layouted).maxY - boundsOf(layouted).minY
  assert.ok(height < 520, `diamond layout too tall: ${height}`)

  const gapLeft =
    byId.sink.position.x - (byId.left.position.x + 220)
  assert.ok(gapLeft >= 64, `rank gap too tight: ${gapLeft}`)
})

test('dense cross-linked branch stays in columns without overlaps', () => {
  const streamY = { product: 40, body: 200, mind: 360, money: 520 }
  const nodes = [
    branchNode('COF', 280),
    milestoneNode('vision', 'COF', 280),
    milestoneNode('product', 'COF', streamY.product),
    milestoneNode('body', 'COF', streamY.body),
    milestoneNode('mind', 'COF', streamY.mind),
    milestoneNode('money', 'COF', streamY.money),
    milestoneNode('plan', 'COF', streamY.product),
    milestoneNode('sleep', 'COF', streamY.body),
    milestoneNode('focus', 'COF', streamY.mind),
    milestoneNode('budget', 'COF', streamY.money),
    milestoneNode('fe', 'COF', streamY.product),
    milestoneNode('deep', 'COF', streamY.mind),
    milestoneNode('release', 'COF', 280),
  ]
  const edges = [
    edge('COF', 'vision'),
    edge('vision', 'product'),
    edge('vision', 'body'),
    edge('vision', 'mind'),
    edge('vision', 'money'),
    edge('product', 'plan'),
    edge('body', 'sleep'),
    edge('mind', 'focus'),
    edge('money', 'budget'),
    edge('plan', 'fe'),
    edge('sleep', 'deep'),
    edge('focus', 'deep'),
    edge('deep', 'fe'),
    edge('fe', 'release'),
    edge('budget', 'release'),
    edge('deep', 'release'),
  ]

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  assert.equal(layouted.length, nodes.length)
  assert.equal(hasOverlap(layouted, 6), null)

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  assert.ok(byId.product.position.y < byId.body.position.y)
  assert.ok(byId.body.position.y < byId.mind.position.y)
  assert.ok(byId.mind.position.y < byId.money.position.y)
  assert.ok(byId.fe.position.x > byId.plan.position.x)
  assert.ok(byId.release.position.x >= byId.fe.position.x)
  assert.ok(byId.release.position.x >= byId.deep.position.x)

  const height = boundsOf(layouted).maxY - boundsOf(layouted).minY
  assert.ok(height < 900, `dense layout too tall: ${height}`)
  const width = boundsOf(layouted).maxX - boundsOf(layouted).minX
  assert.ok(width < 2800, `dense layout too wide: ${width}`)
})

test('simple tree still stacks children under the parent', () => {
  const nodes = [
    branchNode('root', 0),
    milestoneNode('a', 'root', 0),
    milestoneNode('b', 'root', 200),
    milestoneNode('c', 'root', 400),
  ]
  const edges = [edge('root', 'a'), edge('root', 'b'), edge('root', 'c')]
  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 12,
    marginY: 12,
    snapGrid: 4,
  })

  const xs = new Set(layouted.filter((node) => node.type === 'milestone-node').map((node) => node.position.x))
  assert.equal(xs.size, 1)
  assert.equal(hasOverlap(layouted, 6), null)
})

test('layout reserves the measured height of habit and expanded milestone cards', () => {
  const nodes = [
    branchNode('root'),
    milestoneNode('habits', 'root'),
    milestoneNode('plain', 'root'),
  ]
  nodes[1].measured = { width: 240, height: 176 }
  nodes[2].measured = { width: 220, height: 92 }
  const edges = [edge('root', 'habits'), edge('root', 'plain')]
  const layouted = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    snapGrid: 4,
  }).nodes
  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))

  assert.equal(hasOverlap(layouted, 4), null)
  assert.ok(byId.plain.position.y >= byId.habits.position.y + 176 + 24)
})

test('siblings share a calm vertical step, not the rank gap', () => {
  const nodeSep = 32
  const rankSep = 96
  const nodes = [
    branchNode('root', 0),
    milestoneNode('a', 'root', 0),
    milestoneNode('b', 'root', 200),
    milestoneNode('c', 'root', 400),
  ]
  const edges = [edge('root', 'a'), edge('root', 'b'), edge('root', 'c')]
  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep,
    edgeGap: rankSep,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  const kids = layouted
    .filter((node) => node.type === 'milestone-node')
    .sort((first, second) => first.position.y - second.position.y)
  const milestoneHeight = 92
  const gaps = kids
    .slice(1)
    .map((node, index) => node.position.y - (kids[index].position.y + milestoneHeight))

  // Each within-column gap follows nodeSep, never inflating to the rank gap.
  gaps.forEach((gap) => {
    assert.ok(gap >= 0, `siblings overlap vertically: ${gap}`)
    assert.ok(gap < rankSep, `vertical step inflated to rank gap: ${gap}`)
  })
})

test('pack modes change whole-branch placement', () => {
  const nodes = []
  const edges = []
  for (const branchId of ['a', 'b', 'c']) {
    nodes.push(branchNode(branchId))
    nodes.push(milestoneNode(`${branchId}-1`, branchId))
    edges.push(edge(branchId, `${branchId}-1`))
  }

  const column = applyNetworkLayout(nodes, edges, 'TB', {
    marginX: 16,
    marginY: 16,
    componentGap: 48,
    packMode: 'column',
  }).nodes.filter((node) => node.type === 'branch-node')
  const row = applyNetworkLayout(nodes, edges, 'LR', {
    marginX: 16,
    marginY: 16,
    componentGap: 48,
    packMode: 'row',
  }).nodes.filter((node) => node.type === 'branch-node')

  assert.equal(new Set(column.map((node) => node.position.x)).size, 1)
  assert.equal(new Set(row.map((node) => node.position.y)).size, 1)
  assert.notDeepEqual(
    column.map((node) => node.position),
    row.map((node) => node.position)
  )
})

test('all five layout modes produce distinct, collision-free graph layouts', () => {
  const nodes = [
    branchNode('root'),
    milestoneNode('a', 'root'),
    milestoneNode('b', 'root'),
    milestoneNode('c', 'root'),
    milestoneNode('d', 'root'),
    milestoneNode('e', 'root'),
  ]
  const edges = [
    edge('root', 'a'),
    edge('root', 'b'),
    edge('a', 'c'),
    edge('b', 'c'),
    edge('b', 'd'),
    edge('c', 'e'),
    edge('d', 'e'),
  ]
  const modes = [
    { packMode: 'grid', direction: 'LR' },
    { packMode: 'column', direction: 'TB' },
    { packMode: 'row', direction: 'LR' },
    { packMode: 'staggered', direction: 'LR' },
    { packMode: 'tree', direction: 'TB' },
  ]
  const layouts = modes.map(({ packMode, direction }) =>
    applyNetworkLayout(nodes, edges, direction, {
      nodeSep: 28,
      edgeGap: 72,
      componentGap: 48,
      snapGrid: 4,
      packMode,
    }).nodes
  )
  const signatures = layouts.map((layout) =>
    layout.map((node) => `${node.id}:${node.position.x},${node.position.y}`).join('|')
  )

  assert.equal(new Set(signatures).size, modes.length)
  layouts.forEach((layout) => assert.equal(hasOverlap(layout, 4), null))
})

test('grid packing wraps large independent branches without overlap', () => {
  const nodes = []
  const edges = []
  for (const branchId of ['a', 'b', 'c', 'd', 'e', 'f']) {
    nodes.push(branchNode(branchId))
    for (let index = 1; index <= 3; index++) {
      const id = `${branchId}-${index}`
      nodes.push(milestoneNode(id, branchId))
      edges.push(edge(index === 1 ? branchId : `${branchId}-${index - 1}`, id))
    }
  }

  const layouted = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    componentGap: 48,
    packMode: 'grid',
  }).nodes
  const bounds = boundsOf(layouted)

  assert.equal(hasOverlap(layouted, 4), null)
  assert.ok(bounds.maxX - bounds.minX < 2200)
  assert.ok(bounds.maxY - bounds.minY > 300, 'grid should wrap branches into multiple rows')
})

test('fit view includes 120 stages and adapts to desktop, tablet, and mobile', () => {
  const stages = Array.from({ length: 120 }, (_, index) =>
    milestoneNode(`stage-${index + 1}`, 'root')
  )
  const nodes = [branchNode('root'), ...stages]
  const edges = stages.map((stage, index) =>
    edge(index === 0 ? 'root' : stages[index - 1].id, stage.id)
  )
  const layouted = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 24,
    edgeGap: 48,
    componentGap: 32,
    packMode: 'row',
  }).nodes
  const bounds = boundsOf(layouted)
  const viewports = [
    { width: 1440, height: 900 },
    { width: 900, height: 768 },
    { width: 390, height: 700 },
  ]
  const fitOptionsByViewport = viewports.map((viewport) => {
    const fitOptions = getAutoLayoutFitOptions(
      layouted.map((node) => node.id),
      viewport.width,
      viewport.height
    )
    const padding = fitOptions.padding
    const horizontalPadding = typeof padding === 'number'
      ? padding * 2
      : (padding.left || 0) + (padding.right || 0)
    const verticalPadding = typeof padding === 'number'
      ? padding * 2
      : (padding.top || 0) + (padding.bottom || 0)
    const fitZoom = Math.min(
      (viewport.width - horizontalPadding) / (bounds.maxX - bounds.minX),
      (viewport.height - verticalPadding) / (bounds.maxY - bounds.minY)
    )

    assert.equal(fitOptions.nodes.length, 121)
    assert.ok(horizontalPadding > 0 && verticalPadding > 0)
    assert.ok(fitZoom > 0.08, `wrapped graph should remain readable: ${fitZoom}`)
    assert.ok(fitZoom > fitOptions.minZoom, `fit minimum should allow the graph: ${fitZoom}`)
    return fitOptions
  })

  assert.ok(fitOptionsByViewport[0].padding.top > fitOptionsByViewport[2].padding.top)
})

test('fit view keeps a small margin beyond header and floating panels', () => {
  const fitOptions = getAutoLayoutFitOptions(['root'], 1440, 900, {
    top: 64,
    right: 72,
    bottom: 88,
    left: 76,
  })

  assert.deepEqual(fitOptions.padding, {
    top: 82,
    right: 90,
    bottom: 106,
    left: 94,
  })
  assert.equal(fitOptions.duration, 420)
})

test('zoom limits adapt to main width, height, and full board bounds', () => {
  const nodes = [branchNode('root'), milestoneNode('far', 'root')]
  nodes[1].position = { x: 1800, y: 900 }
  const desktop = getAdaptiveBoardZoomLimits(nodes, 1440, 900, {
    top: 64,
    right: 72,
    bottom: 88,
    left: 76,
  })
  const tablet = getAdaptiveBoardZoomLimits(nodes, 900, 768, {
    top: 56,
    right: 48,
    bottom: 88,
    left: 48,
  })
  const mobile = getAdaptiveBoardZoomLimits(nodes, 390, 700, {
    top: 40,
    right: 36,
    bottom: 96,
    left: 40,
  })
  const mobileFit = getAutoLayoutFitOptions(
    nodes.map((node) => node.id),
    390,
    700,
    { top: 40, right: 36, bottom: 96, left: 40 },
    mobile
  )

  assert.ok(desktop.minZoom < desktop.maxZoom)
  assert.ok(tablet.minZoom < tablet.maxZoom)
  assert.ok(mobile.minZoom < mobile.maxZoom)
  assert.ok(tablet.minZoom < desktop.minZoom)
  assert.ok(tablet.minZoom > mobile.minZoom)
  assert.ok(mobile.minZoom < desktop.minZoom)
  assert.ok(mobile.maxZoom < desktop.maxZoom)
  assert.equal(mobileFit.minZoom, mobile.minZoom)
  assert.equal(mobileFit.maxZoom, mobile.maxZoom)
})

test('wheel zoom keeps the graph point under the pointer anchored', () => {
  const viewport = { x: -180, y: 64, zoom: 0.8 }
  const pointer = { x: 360, y: 240 }
  const target = getWheelZoomTarget(viewport, pointer, -80)
  const previousGraphPoint = {
    x: (pointer.x - viewport.x) / viewport.zoom,
    y: (pointer.y - viewport.y) / viewport.zoom,
  }

  assert.ok(target.zoom > viewport.zoom)
  assert.ok(Math.abs(pointer.x - (target.x + previousGraphPoint.x * target.zoom)) < 0.001)
  assert.ok(Math.abs(pointer.y - (target.y + previousGraphPoint.y * target.zoom)) < 0.001)

  const boundedZoomIn = getWheelZoomTarget(viewport, pointer, -80, {
    minZoom: 0.1,
    maxZoom: 0.85,
  })
  const boundedZoomOut = getWheelZoomTarget(viewport, pointer, 10_000, {
    minZoom: 0.1,
    maxZoom: 0.85,
  })
  assert.equal(boundedZoomIn.zoom, 0.85)
  assert.equal(boundedZoomOut.zoom, 0.1)

  const zoomedOut = getWheelZoomTarget({ x: 0, y: 0, zoom: 0.02 }, pointer, 40)
  assert.ok(zoomedOut.zoom < 0.02, 'wheel zoom-out must remain smooth below 0.06')
})

test('preserveNodes keeps manually positioned nodes in place', () => {
  const nodes = [
    branchNode('root', 0),
    milestoneNode('a', 'root', 0),
    milestoneNode('b', 'root', 200),
    milestoneNode('c', 'root', 400),
  ]
  const edges = [edge('root', 'a'), edge('root', 'b'), edge('root', 'c')]

  // Mark 'b' as manually positioned
  const preserved = new Set(['b'])

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
    preserveNodes: preserved,
  })

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  const originalB = nodes.find((n) => n.id === 'b')

  assert.equal(byId.b.position.x, originalB.position.x)
  assert.equal(byId.b.position.y, originalB.position.y)
  assert.notEqual(byId.a.position.y, originalB.position.y)
})

test('automatic nodes move around preserved positions without moving them', () => {
  const nodes = [
    branchNode('root'),
    milestoneNode('manual', 'root'),
    milestoneNode('a', 'root'),
    milestoneNode('b', 'root'),
  ]
  const edges = [edge('root', 'manual'), edge('root', 'a'), edge('root', 'b')]
  const manualPosition = { x: 0, y: 0 }
  nodes.find((node) => node.id === 'manual').position = manualPosition

  const layouted = applyNetworkLayout(nodes, edges, 'LR', {
    preserveNodes: new Set(['manual']),
  }).nodes
  const manual = layouted.find((node) => node.id === 'manual')

  assert.deepEqual(manual.position, manualPosition)
  assert.equal(hasOverlap(layouted, 0), null)
})
