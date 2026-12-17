import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { frameMotionShot } from '../utils/boardMotionCamera.ts'

test('board motion frames real graph extents and offsets for the Timi panel', () => {
  const box = [{ x: 100, y: 120, width: 240, height: 110 }, { x: 500, y: 330, width: 240, height: 110 }]
  const frame = frameMotionShot(box, 1000, 700, { padding: 100, maxZoom: 1.15 })
  assert.equal(frame.zoom, 1.15)
  assert.ok(Math.abs((420 * frame.zoom + frame.x) - 500) < .001)
  assert.ok(Math.abs((280 * frame.zoom + frame.y) - 350) < .001)
  const agent = frameMotionShot(box, 1000, 700, { padding: 100, maxZoom: .94, centerX: .32 })
  assert.ok(Math.abs((420 * agent.zoom + agent.x) - 320) < .001)
  assert.deepEqual(frameMotionShot([], 1000, 700, { padding: 100, maxZoom: 1 }), { x: 0, y: 0, zoom: 1 })
})

test('camera runs only in an explicit anonymous demo and does not send anything to Timi', async () => {
  const source = await readFile(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
  assert.match(source, /access\.isDemo && !auth\.isAuthenticated && !isMobile\.value/)
  assert.match(source, /props\.motionBoardId === branchesStore\.activeBoardId/)
  assert.match(source, /await import\('gsap'\)/)
  assert.match(source, /repeat: origin \? 0 : -1/)
  assert.match(source, /onUpdate: \(\) => \{ void setViewport\(\{ \.\.\.frame \}\) \}/)
  assert.match(source, /:force-expanded="cameraTaskId === nodeProps.id"/)
  const camera = source.split('async function toggleCamera()')[1].split('watch(cameraAvailable')[0]
  assert.match(camera, /uiStore\.openAiAgent\(\)/)
  assert.doesNotMatch(camera, /backendFetch|\bfetch\(|sendMessage|updateMilestone|\.\$patch/)
})
