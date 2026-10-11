import assert from 'node:assert/strict'
import test from 'node:test'
import { useAutoLayout } from '../composables/useAutoLayout.ts'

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
    const width = node.type === 'branch-node' ? 240 : 220
    const height = node.type === 'branch-node' ? 96 : 92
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
