import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'

const jiti = createJiti(import.meta.url)
const { useAutoLayout } = await jiti.import('../composables/useAutoLayout.ts')

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')


function extractFunctionBody(source, name) {
  const start = source.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `function ${name} не найдена в исходнике`)
  const open = source.indexOf('{', start)
  let depth = 0
  for (let index = open; index < source.length; index++) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open + 1, index)
    }
  }
  throw new Error(`не нашла закрывающую скобку у ${name}`)
}

function stripComments(body) {
  return body.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
}

async function alignLayoutBody() {
  const flow = await read('components/branch/BranchFlow.vue')
  return stripComments(extractFunctionBody(flow, 'alignLayoutSmart'))
}

test('tree layout grows from the root in ranks without sibling overlap', () => {
  const node = (id, type, branchId, x = 0, y = 0) => ({
    id,
    type,
    position: { x, y },
    data: { type: type === 'branch-node' ? 'branch' : 'milestone', branchId },
    measured: { width: type === 'branch-node' ? 240 : 220, height: type === 'branch-node' ? 96 : 92 },
  })
  const nodes = [
    node('b1', 'branch-node', 'b1'),
    node('m1', 'milestone-node', 'b1'),
    node('m2', 'milestone-node', 'b1'),
    node('m3', 'milestone-node', 'b1'),
  ]
  const edges = [
    { id: 'e1', source: 'b1', target: 'm1' },
    { id: 'e2', source: 'b1', target: 'm2' },
    { id: 'e3', source: 'm1', target: 'm3' },
  ]
  const { applyNetworkLayout } = useAutoLayout()
  const result = applyNetworkLayout(nodes, edges, 'LR', { nodeSep: 40, edgeGap: 96 })
  const byId = new Map(result.nodes.map((item) => [item.id, item]))

  const b1 = byId.get('b1')
  const m1 = byId.get('m1')
  const m2 = byId.get('m2')
  const m3 = byId.get('m3')
  assert.ok(b1 && m1 && m2 && m3)
  assert.ok(m1.position.x > b1.position.x, 'этап стоит правее корня')
  assert.ok(m3.position.x > m1.position.x, 'вложенный этап идёт следующим рангом')
  assert.equal(m1.position.x, m2.position.x, 'соседи одного ранга на одной вертикали')
  assert.notEqual(m1.position.y, m2.position.y, 'соседи не накладываются по вертикали')

  const boxes = result.nodes.map((item) => ({
    id: item.id,
    x: item.position.x,
    y: item.position.y,
    w: item.measured.width,
    h: item.measured.height,
  }))
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      const overlaps =
        a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
      assert.equal(overlaps, false, `узлы ${a.id} и ${b.id} перекрываются`)
    }
  }
})

test('auto layout snapshots real node sizes before syncNodesAndEdges', async () => {
  const body = await alignLayoutBody()

  assert.match(body, /const measuredSizes = new Map/, 'measuredSizes не объявлен')
  assert.match(body, /measuredSizes\.set\(/, 'measuredSizes не заполняется размерами узлов')

  const declaredAt = body.indexOf('const measuredSizes = new Map')
  const lastFilledAt = body.lastIndexOf('measuredSizes.set(')
  const firstSyncAt = body.search(/syncNodesAndEdges\(\)/)

  assert.ok(firstSyncAt !== -1, 'в alignLayoutSmart нет syncNodesAndEdges')
  assert.ok(
    declaredAt < firstSyncAt,
    'measuredSizes объявлен ПОСЛЕ syncNodesAndEdges — раскладка снова сядет на fallback 240x96'
  )
  assert.ok(
    lastFilledAt < firstSyncAt,
    'measuredSizes добирается после syncNodesAndEdges — снимается уже обнулённый dimensions'
  )

  assert.match(
    body,
    /applyNetworkLayout\([\s\S]*?measuredSizes\.get\(/,
    'applyNetworkLayout не получает размеры из measuredSizes'
  )
  assert.match(
    body,
    /measuredSizes\.get\(node\.id\)\s*\?\?\s*[\s\S]{0,120}\.dimensions/,
    'у снапшота размеров не осталось fallback-ветки на node.dimensions'
  )
})

test('auto layout row limits are driven by the measured board width', async () => {
  const body = await alignLayoutBody()

  assert.match(
    body,
    /const boardWidth =[\s\S]{0,140}boardWrapper\.value\?\.getBoundingClientRect\(\)\.width/,
    'boardWidth не берётся из реальной ширины области доски'
  )
  assert.match(
    body,
    /applyNetworkLayout\([\s\S]*?\bboardWidth\b/,
    'boardWidth не передаётся в applyNetworkLayout — предел строки останется зашитым'
  )
})

test('alignLayoutSmart no longer pins dragged nodes out of the layout', async () => {
  const body = await alignLayoutBody()

  assert.doesNotMatch(
    body,
    /isManualPosition/,
    'drag-флаг снова исключает узлы из автолейаута'
  )
  assert.doesNotMatch(
    body,
    /preserveNodes/,
    'preserveNodes снова наполняется из alignLayoutSmart'
  )
})
