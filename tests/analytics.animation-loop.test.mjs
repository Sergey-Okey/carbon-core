import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { createAnimationFrameLoop } from '../utils/animationFrameLoop.ts'

function fixture() {
  let id = 0
  const pending = new Map()
  const draws = []
  let continuous = true
  const loop = createAnimationFrameLoop(
    (callback) => { pending.set(++id, callback); return id },
    (key) => pending.delete(key),
    (timestamp) => draws.push(timestamp),
    () => continuous,
  )
  function tick(timestamp) {
    const [key, frame] = pending.entries().next().value
    pending.delete(key)
    frame(timestamp)
  }
  return { loop, tick, pending, draws, setContinuous(value) { continuous = value } }
}

test('loop runs one frame at a time; stop and restart are safe', () => {
  const f = fixture()
  f.loop.redraw()
  f.loop.redraw()
  assert.equal(f.pending.size, 1)
  f.tick(1)
  assert.deepEqual(f.draws, [1])
  assert.equal(f.pending.size, 1)
  f.loop.stop()
  assert.equal(f.pending.size, 0)
  f.loop.redraw()
  f.tick(2)
  assert.deepEqual(f.draws, [1, 2])
})

test('reduced motion or disabled animation renders only dirty frames', () => {
  const f = fixture()
  f.setContinuous(false)
  f.loop.redraw()
  f.tick(1)
  assert.equal(f.pending.size, 0)
  f.loop.redraw() // resize or changing chart data
  f.loop.redraw()
  f.tick(2)
  assert.deepEqual(f.draws, [1, 2])
  assert.equal(f.pending.size, 0)
  f.setContinuous(true)
  f.loop.redraw()
  f.tick(3)
  assert.equal(f.pending.size, 1)
})

test('analytics pulse connects DOM recreation, resize, visibility and motion changes to its frame lifecycle', async () => {
  const source = await readFile(new URL('../components/analytics/widgets/AnalyticsActivityPulse.vue', import.meta.url), 'utf8')
  assert.match(source, /watch\(\[stageRef, canvasRef\], observeStage, \{ flush: 'post' \}\)/)
  assert.match(source, /new ResizeObserver\([\s\S]*?syncFrame\(\)/)
  assert.match(source, /new IntersectionObserver\([\s\S]*?visible = current.isIntersecting[\s\S]*?syncFrame\(\)/)
  assert.match(source, /canDraw\(\) && !reducedMotion && settings.animationsEnabled/)
  assert.match(source, /document.removeEventListener\('visibilitychange', syncFrame\)/)
  assert.match(source, /onUnmounted\(\(\) => \{[\s\S]*?frameLoop\?\.stop\(\)/)
})
