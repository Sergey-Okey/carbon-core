import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

// Контракт живёт в BranchFlow.vue, а unit-сьют useAutoLayout его не грузит:
// порядок «снять размеры -> засинкать узлы» и отказ от drag-флагов проверяются
// по исходнику, как и остальные *.contract.test.mjs проекта.

// Тело функции выдираем по балансу скобок. Проверки обязаны смотреть ТОЛЬКО на
// alignLayoutSmart: syncNodesAndEdges() вызывается в файле ещё десятком мест, и
// глобальный regex по файлу дал бы зелёный тест независимо от порядка внутри.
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

// Комментарий про isManualPosition — это объяснение отказа, а не код.
// Без зачистки комментарии ассертили бы против самого себя.
function stripComments(body) {
  return body.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ')
}

async function alignLayoutBody() {
  const flow = await read('components/branch/BranchFlow.vue')
  return stripComments(extractFunctionBody(flow, 'alignLayoutSmart'))
}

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

  // Снятый снапшот должен дойти до компосабла именно как `measured`.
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
