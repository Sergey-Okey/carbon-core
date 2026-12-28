import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

async function wheelFixture({ left = 0, reduced = false, mobile = false, width = 300, scrollWidth = 1000, quantum = 0 } = {}) {
  const source = await read('pages/roadmap.vue')
  const block = source.slice(source.indexOf('let scrollTarget = 0'), source.indexOf('onMounted(() =>'))
  const { outputText } = ts.transpileModule(block, { compilerOptions: { target: ts.ScriptTarget.ES2022 } })
  let position = left
  const element = { clientWidth: width, scrollWidth,
    get scrollLeft() { return position },
    set scrollLeft(value) { position = quantum ? Math.round(value / quantum) * quantum : value },
  }
  let frame = 0
  const frames = new Map()
  const run = new Function('mapRef', 'window', 'requestAnimationFrame', 'cancelAnimationFrame', outputText + '\nreturn { onMapWheel }')
  const { onMapWheel } = run({ value: element }, { matchMedia: q => ({ matches: q.includes('max-width') ? mobile : reduced }) },
    callback => { frames.set(++frame, callback); return frame }, id => frames.delete(id))
  function wheel(deltaY, deltaX = 0) {
    let prevented = false
    onMapWheel({ deltaY, deltaX, preventDefault: () => { prevented = true } })
    return prevented
  }
  function finish() {
    let count = 0
    while (frames.size && count++ < 200) for (const [id, cb] of [...frames]) { frames.delete(id); cb() }
    assert.equal(frames.size, 0)
  }
  return { element, wheel, finish, frames }
}

test('roadmap maps vertical wheel only while horizontal movement remains', async () => {
  const fixture = await wheelFixture()
  assert.equal(fixture.wheel(-100), false)
  assert.equal(fixture.wheel(100), true)
  fixture.finish()
  assert.equal(fixture.element.scrollLeft, 100)
  assert.equal(fixture.wheel(1000), true)
  assert.equal(fixture.wheel(100), false)
  fixture.finish()
  assert.equal(fixture.element.scrollLeft, 700)
  assert.equal(fixture.wheel(100), false)
  assert.equal(fixture.wheel(-100), true)
  fixture.finish()
  assert.equal(fixture.element.scrollLeft, 600)
  assert.equal(fixture.wheel(-100), true)
  assert.equal(fixture.frames.size, 1)
  assert.equal(fixture.wheel(0, 40), false)
  assert.equal(fixture.frames.size, 0)
})

test('quantized scrolling stops the easing loop near a boundary', async () => {
  const fixture = await wheelFixture({ width: 1080, scrollWidth: 3056, left: 1974.4, quantum: 1.6 })
  assert.equal(fixture.wheel(100), false)
  assert.equal(fixture.frames.size, 0)
  const running = await wheelFixture({ width: 1080, scrollWidth: 3056, left: 1900, quantum: 1.6 })
  assert.equal(running.wheel(100), true)
  running.finish()
  assert.ok(Math.abs(running.element.scrollLeft - 1976) <= 2)
  assert.equal(running.wheel(100), false)
})

test('reduced motion moves directly; mobile and nonoverflow maps keep native scrolling', async () => {
  const reduced = await wheelFixture({ reduced: true })
  assert.equal(reduced.wheel(100), true)
  assert.equal(reduced.element.scrollLeft, 100)
  assert.equal(reduced.frames.size, 0)
  assert.equal(reduced.wheel(0, 40), false)
  assert.equal((await wheelFixture({ mobile: true })).wheel(100), false)
  assert.equal((await wheelFixture({ width: 1000, scrollWidth: 1000 })).wheel(100), false)
})

test('roadmap scroll region is keyboard reachable and conveys status without relying on dots', async () => {
  const page = await read('pages/roadmap.vue')
  assert.match(page, /aria-label="Путь развития COF Board"\s+tabindex="0"/)
  assert.match(page, /\.roadmap-map:focus-visible/)
  assert.match(page, /scrollbar-width: none/)
  assert.match(page, /:aria-label="\x60\$\{item.title\}: \$\{statusLabel\(item\)\}\x60"/)
  const source = await read('composables/useRoadmap.ts')
  const exports = {}
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } })
  new Function('require', 'exports', outputText)(() => ({ computed: f => ({ get value() { return f() } }) }), exports)
  const { items, statusLabel } = exports.useRoadmap()
  assert.equal(statusLabel(items.find(item => item.status === 'done')), 'готово')
  assert.equal(statusLabel(items.find(item => item.status === 'progress')), 'в работе')
  assert.equal(statusLabel(items.find(item => item.status === 'planned')), 'запланировано')
  assert.equal(statusLabel(items.find(item => item.goal)), 'цель')
})
