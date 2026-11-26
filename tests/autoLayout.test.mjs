import assert from 'node:assert/strict'
import test from 'node:test'
import {
  centralizePortHandle,
  parsePortHandle,
  portHandleId,
} from '../utils/boardPorts.ts'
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

function sizeOf(node) {
  const dimensions = node.dimensions
  const width = Number(dimensions?.width) || 0
  const height = Number(dimensions?.height) || 0
  if (width > 0 && height > 0) return { width, height }
  return node.type === 'branch-node' ? { width: 240, height: 96 } : { width: 220, height: 92 }
}

function boxes(nodes, gap = 0) {
  return nodes.map((node) => {
    const { width, height } = sizeOf(node)
    return {
      id: node.id,
      x: node.position.x,
      y: node.position.y,
      w: width,
      h: height,
    }
  }).filter((_box) => {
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
      const { width, height } = sizeOf(node)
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

test('longest path keeps an uneven diamond sink below both branches', () => {
  const nodes = [
    branchNode('root', 200),
    milestoneNode('short', 'root', 80),
    milestoneNode('long', 'root', 320),
    milestoneNode('deeper', 'root', 320),
    milestoneNode('sink', 'root', 200),
  ]
  const edges = [
    edge('root', 'short'),
    edge('root', 'long'),
    edge('long', 'deeper'),
    edge('short', 'sink'),
    edge('deeper', 'sink'),
  ]

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  assert.ok(byId.sink.position.x > byId.short.position.x)
  assert.ok(byId.sink.position.x > byId.deeper.position.x)
  assert.ok(byId.deeper.position.x > byId.long.position.x)
  assert.equal(hasOverlap(layouted, 8), null)
})

test('cyclic edges keep finite positions', () => {
  const nodes = [
    milestoneNode('a', 'branch', 80),
    milestoneNode('b', 'branch', 200),
    milestoneNode('c', 'branch', 320),
  ]
  const edges = [
    edge('a', 'b'),
    edge('b', 'a'),
    edge('b', 'c'),
  ]

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  layouted.forEach((node) => {
    assert.equal(Number.isFinite(node.position.x), true)
    assert.equal(Number.isFinite(node.position.y), true)
  })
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

test('real node sizes bigger than fallback do not overlap', () => {
  const big = (node) => ({ ...node, dimensions: { width: 400, height: 200 } })
  const nodes = [
    branchNode('COF', 200),
    milestoneNode('vision', 'COF', 0),
    milestoneNode('product', 'COF', 200),
    milestoneNode('body', 'COF', 400),
    milestoneNode('release', 'COF', 200),
  ].map(big)
  const edges = [
    edge('COF', 'vision'),
    edge('vision', 'product'),
    edge('vision', 'body'),
    edge('product', 'release'),
    edge('body', 'release'),
  ]

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
  })

  assert.equal(hasOverlap(layouted, 8), null)

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  assert.ok(
    byId.vision.position.x >= byId.COF.position.x + 400,
    'rank step игнорирует реальную ширину карточки'
  )
})

test('edge ports follow real rectangles, not one uniform flow side', () => {
  const nodes = [
    { ...branchNode('root', 0), position: { x: 600, y: 0 } },
    milestoneNode('a', 'root', 0),
    milestoneNode('b', 'root', 200),
  ]
  const edges = [edge('root', 'a'), edge('a', 'b')]

  const { nodes: layouted, edges: synced } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
    preserveNodes: new Set(['root']),
  })

  const byId = Object.fromEntries(layouted.map((node) => [node.id, node]))
  assert.ok(
    byId.root.position.x > byId.a.position.x,
    'root должен остаться правее потомка — иначе кейс не проверяет ломаное направление'
  )

  const back = synced.find((e) => e.source === 'root' && e.target === 'a')
  assert.equal(back.sourceHandle, 'source-left-root')
  assert.equal(back.targetHandle, 'source-right-a')

  const forward = synced.find((e) => e.source === 'a' && e.target === 'b')
  assert.equal(parsePortHandle(forward.sourceHandle).side, 'right')
  assert.equal(parsePortHandle(forward.targetHandle).side, 'left')
  assert.equal(parsePortHandle(back.targetHandle).side, 'right')
  assert.equal(forward.sourceHandle, back.targetHandle)
  assert.doesNotMatch(forward.sourceHandle, /-s\d+-/)
})

function staggeredRows(boardWidth) {
  const nodes = []
  const edges = []
  for (const branchId of ['a', 'b', 'c', 'd', 'e', 'f']) {
    nodes.push(branchNode(branchId))
    nodes.push(milestoneNode(`${branchId}-1`, branchId))
    nodes.push(milestoneNode(`${branchId}-2`, branchId))
    edges.push(edge(branchId, `${branchId}-1`))
    edges.push(edge(branchId, `${branchId}-2`))
  }

  const { nodes: layouted } = applyNetworkLayout(nodes, edges, 'LR', {
    nodeSep: 28,
    edgeGap: 72,
    marginX: 16,
    marginY: 16,
    snapGrid: 4,
    componentGap: 48,
    packMode: 'staggered',
    ...(boardWidth === undefined ? {} : { boardWidth }),
  })

  const branches = layouted
    .filter((node) => node.type === 'branch-node')
    .sort(
      (first, second) =>
        first.position.y - second.position.y || first.position.x - second.position.x
    )

  const rows = new Map()
  branches.forEach((node) => {
    const row = rows.get(node.position.y) || []
    row.push(node.position.x)
    rows.set(node.position.y, row)
  })

  const orderedRows = [...rows.entries()].sort((first, second) => first[0] - second[0])

  return {
    branches,
    rowStarts: orderedRows.map(([, rowXs]) => Math.min(...rowXs)),
    perRow: orderedRows.map(([, rowXs]) => rowXs.length),
    columnXs: [...new Set(branches.map((node) => node.position.x))].sort(
      (first, second) => first - second
    ),
  }
}

test('staggered start columns differ between a 360 board and a 1920 board', () => {
  const narrow = staggeredRows(360)
  const wide = staggeredRows(1920)

  assert.deepEqual(narrow.columnXs, [16, 176])
  assert.deepEqual(narrow.perRow, [1, 1, 1, 1, 1, 1])
  assert.deepEqual(narrow.rowStarts, [16, 16, 176, 176, 16, 16])

  assert.deepEqual(wide.columnXs, [16, 176, 620, 780])
  assert.deepEqual(wide.perRow, [2, 2, 2])
  assert.deepEqual(wide.rowStarts, [16, 176, 16])

  assert.notDeepEqual(narrow.rowStarts, wide.rowStarts)
  assert.notDeepEqual(narrow.columnXs, wide.columnXs)
  assert.ok(
    wide.rowStarts.length < narrow.rowStarts.length,
    `wide board wrapped later than narrow: ${narrow.rowStarts.length} vs ${wide.rowStarts.length}`
  )
})

test('staggered row limit follows board width instead of a hardcoded constant', () => {
  const ladder = [360, 768, 1180, 1500, 1600, 1920].map((boardWidth) => {
    const { perRow, rowStarts } = staggeredRows(boardWidth)
    return { boardWidth, firstRow: perRow[0], rowCount: rowStarts.length }
  })

  assert.deepEqual(
    ladder.filter((row) => row.boardWidth <= 1500).map((row) => row.firstRow),
    [1, 1, 1, 1]
  )
  assert.deepEqual(
    ladder.filter((row) => row.boardWidth >= 1600).map((row) => row.firstRow),
    [1, 2]
  )

  const counts = ladder.map((row) => row.rowCount)
  counts.forEach((value, index) => {
    if (index === 0) return
    assert.ok(
      value <= counts[index - 1],
      `rows multiplied while the board was widened: ${counts.join(',')}`
    )
  })
  assert.ok(
    counts[0] > counts[counts.length - 1],
    `narrow board did not wrap earlier than wide: ${counts.join(',')}`
  )
})

test('staggered layout without boardWidth keeps the pre-fix baseline row limit', () => {
  const legacy = staggeredRows(undefined)
  const baseline = staggeredRows(1180)

  assert.deepEqual(
    legacy.branches.map((node) => node.position),
    baseline.branches.map((node) => node.position)
  )
  assert.deepEqual(legacy.perRow, [1, 1, 1, 1, 1, 1])
  assert.deepEqual(legacy.columnXs, [16, 176])
})

const layoutOpts = {
  nodeSep: 28,
  edgeGap: 72,
  marginX: 16,
  marginY: 16,
  snapGrid: 4,
}

function treeFixture() {
  return {
    nodes: [
      branchNode('root', 0),
      milestoneNode('a', 'root', 0),
      milestoneNode('b', 'root', 0),
      milestoneNode('c', 'root', 0),
    ],
    edges: [edge('root', 'a'), edge('a', 'b'), edge('root', 'c')],
  }
}

function placeById(nodes) {
  return Object.fromEntries(nodes.map((node) => [node.id, node.position]))
}

test('V1 справа налево: корень правее потомков, порты смотрят влево', () => {
  const fixture = treeFixture()
  const { nodes: laid, edges: synced } = applyNetworkLayout(
    fixture.nodes,
    fixture.edges,
    'RL',
    layoutOpts
  )
  const place = placeById(laid)

  assert.ok(place.root.x > place.a.x, `root левее потомка: ${place.root.x} vs ${place.a.x}`)
  assert.ok(place.a.x > place.b.x, `a левее своего потомка: ${place.a.x} vs ${place.b.x}`)
  assert.ok(place.root.x > place.c.x, 'root левее второго ребёнка')
  assert.equal(hasOverlap(laid, 8), null)

  const first = synced.find((item) => item.source === 'root' && item.target === 'a')
  assert.equal(parsePortHandle(first.sourceHandle).side, 'left')
  assert.equal(parsePortHandle(first.targetHandle).side, 'right')
})

test('V3 снизу вверх: родитель ниже детей, порты смотрят вверх', () => {
  const fixture = treeFixture()
  const { nodes: laid, edges: synced } = applyNetworkLayout(
    fixture.nodes,
    fixture.edges,
    'BT',
    layoutOpts
  )
  const place = placeById(laid)

  assert.ok(place.root.y > place.a.y, `root не ниже потомка: ${place.root.y} vs ${place.a.y}`)
  assert.ok(place.a.y > place.b.y, 'a не ниже своего потомка')
  assert.equal(hasOverlap(laid, 8), null)

  const first = synced.find((item) => item.source === 'root' && item.target === 'a')
  assert.equal(parsePortHandle(first.sourceHandle).side, 'top')
  assert.equal(parsePortHandle(first.targetHandle).side, 'bottom')
})

test('V2 дерево сверху вниз: ранги монотонны по y, сиблинги на одной горизонтали', () => {
  const fixture = treeFixture()
  const { nodes: laid } = applyNetworkLayout(fixture.nodes, fixture.edges, 'TB', layoutOpts)
  const place = placeById(laid)

  assert.ok(place.root.y < place.a.y, 'rank 0 не выше rank 1')
  assert.ok(place.a.y < place.b.y, 'rank 1 не выше rank 2')
  assert.ok(place.root.y < place.c.y, 'дочерний ранг не выше родителя')
  assert.equal(place.a.y, place.c.y)

  const rows = new Set(laid.map((node) => node.position.y))
  assert.equal(rows.size, 3, `ранги слились в ${rows.size} горизонтал(ей)`)
})

test('одна сторона = одна точка: кратные рёбра входят в центральный хендл', () => {
  const nodes = [
    branchNode('hub', 0),
    milestoneNode('t1', 'hub', 0),
    milestoneNode('t2', 'hub', 0),
    milestoneNode('t3', 'hub', 0),
  ]
  const edges = [edge('hub', 't1'), edge('hub', 't2'), edge('hub', 't3')]

  const { edges: synced } = applyNetworkLayout(nodes, edges, 'LR', layoutOpts)

  const handles = new Set(synced.map((item) => item.sourceHandle))
  assert.equal(handles.size, 1, `веер вернулся: ${[...handles].join(', ')}`)
  const [hubHandle] = handles
  assert.equal(portHandleId('hub', parsePortHandle(hubHandle).side), hubHandle)

  for (const item of synced) {
    assert.doesNotMatch(item.sourceHandle, /-s\d+-/)
    assert.doesNotMatch(item.targetHandle, /-s\d+-/)
    assert.equal(
      item.sourceHandle,
      portHandleId(item.source, parsePortHandle(item.sourceHandle).side)
    )
    assert.equal(
      item.targetHandle,
      portHandleId(item.target, parsePortHandle(item.targetHandle).side)
    )
  }
})

test('legacy id хенддлов резолвятся по стороне и централизуются', () => {
  assert.deepEqual(parsePortHandle('source-right-8f3a12-1'), { side: 'right' })
  assert.deepEqual(parsePortHandle('source-right-s2-8f3a12-1'), { side: 'right' })
  assert.deepEqual(parsePortHandle('source-left-s0-root'), { side: 'left' })
  assert.equal(parsePortHandle('target'), null)
  assert.equal(parsePortHandle(''), null)
  assert.equal(parsePortHandle(null), null)

  assert.equal(centralizePortHandle('source-top-s3-8f3a12-1'), 'source-top-8f3a12-1')
  assert.equal(centralizePortHandle('source-left-s0-root'), 'source-left-root')
  assert.equal(centralizePortHandle('source-top-s99-root'), 'source-top-root')
  assert.equal(centralizePortHandle('source-bottom-root'), 'source-bottom-root')
  assert.equal(centralizePortHandle('target-left-root'), 'target-left-root')
  assert.equal(centralizePortHandle(null), null)
  assert.equal(centralizePortHandle(undefined), undefined)
})

test('регрессия: доска с сохранённым веером после нормализации без слот-id', () => {
  const nodes = [
    branchNode('root', 0),
    milestoneNode('m1', 'root', 0),
    milestoneNode('m2', 'root', 100),
  ]
  const legacyEdges = [
    {
      id: 'e1',
      source: 'root',
      target: 'm1',
      sourceHandle: 'source-right-s1-root',
      targetHandle: 'source-left-s2-m1',
    },
    {
      id: 'e2',
      source: 'root',
      target: 'm2',
      sourceHandle: 'source-right-s3-root',
      targetHandle: 'source-left-s0-m2',
    },
  ]

  const { edges: synced } = applyNetworkLayout(nodes, legacyEdges, 'LR', layoutOpts)
  for (const item of synced) {
    assert.doesNotMatch(item.sourceHandle, /-s\d+-/)
    assert.doesNotMatch(item.targetHandle, /-s\d+-/)
  }

  for (const item of legacyEdges) {
    assert.equal(centralizePortHandle(item.sourceHandle), portHandleId(item.source, 'right'))
    assert.equal(centralizePortHandle(item.targetHandle), portHandleId(item.target, 'left'))
  }
})
