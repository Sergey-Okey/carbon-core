import test from 'node:test'
import assert from 'node:assert/strict'
import { timiDockOrigin } from '../utils/timiDockMotion.ts'

test('the drawer morph aligns all four edges with the original button', () => {
  const panel = { left: 460.5, top: 638.2, width: 416, height: 75.5 }
  const button = { left: 733.2, top: 720.8, width: 36, height: 36 }
  const origin = timiDockOrigin(button, panel)
  assert.ok(origin)
  assert.ok(Math.abs(panel.left + origin.x - button.left) < 0.01)
  assert.ok(Math.abs(panel.top + origin.y - button.top) < 0.01)
  assert.ok(Math.abs(panel.width * origin.scaleX - button.width) < 0.01)
  assert.ok(Math.abs(panel.height * origin.scaleY - button.height) < 0.01)
})

test('the drawer opens without a morph if either element has not been measured', () => {
  const box = { left: 0, top: 0, width: 36, height: 36 }
  assert.equal(timiDockOrigin(box, { ...box, height: 0 }), null)
  assert.equal(timiDockOrigin({ ...box, left: NaN }, box), null)
})
