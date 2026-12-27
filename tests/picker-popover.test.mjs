import test from 'node:test'
import assert from 'node:assert/strict'
import { placeFieldPopover, placeMobilePopover } from '../components/ui/forms/pickerPopover.ts'

test('picker uses the field width and opens below when there is room', () => {
  assert.deepEqual(placeFieldPopover(
    { left: 52, top: 100, bottom: 140, width: 215 },
    { width: 900, height: 600 }, 210,
  ), { left: '52px', top: '148px', width: '215px', maxHeight: '210px' })
})

test('picker opens above near the bottom and stays within the sides of the viewport', () => {
  assert.deepEqual(placeFieldPopover(
    { left: 720, top: 450, bottom: 490, width: 220 },
    { width: 900, height: 540 }, 230,
  ), { left: '668px', top: '212px', width: '220px', maxHeight: '230px' })
})

test('picker scrolls when neither side has room for all controls', () => {
  assert.deepEqual(placeFieldPopover(
    { left: 25, top: 110, bottom: 150, width: 200 },
    { width: 640, height: 280 }, 300,
  ), { left: '25px', top: '158px', width: '200px', maxHeight: '110px' })
})

test('date picker overlaps its anchor when neither side has room, keeping footer and full grid visible', () => {
  const pos = placeFieldPopover(
    { left: 250, top: 320, bottom: 360, width: 447 },
    { width: 900, height: 729 }, 410, true,
  )
  assert.equal(pos.maxHeight, '410px')
  assert.ok(parseInt(pos.top) >= 12)
  assert.ok(parseInt(pos.top) + parseInt(pos.maxHeight) <= 717)
})
test('date picker constrains content to tiny viewport and keeps it within edges', () => {
  const pos = placeFieldPopover(
    { left: 52, top: 100, bottom: 140, width: 220 },
    { width: 320, height: 280 }, 410, true,
  )
  assert.equal(pos.maxHeight, '256px')
  assert.equal(pos.top, '12px')
})

test('mobile picker uses both hardware insets and visible keyboard viewport', () => {
  const style = placeMobilePopover(844, { height: 490, offsetTop: 10 })
  assert.equal(style.left, 'var(--popover-safe-left)')
  assert.equal(style.right, 'var(--popover-safe-right)')
  assert.match(style.bottom, /344px/)
  assert.match(style.maxHeight, /490px/)
  assert.match(style.maxHeight, /popover-safe-top.*popover-safe-bottom/)
  const time = placeMobilePopover(844, null, 'min(72dvh, 420px)')
  assert.match(time.maxHeight, /72dvh, 420px/)
  assert.match(time.bottom, /0px/)
})

test('narrow time picker does not override the shared safe-area and keyboard offsets', async () => {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../components/ui/forms/AppTimePicker.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /@include narrow\s*\{\s*\.time-popover\.sheet\s*\{[\s\S]*?(?:left|right|bottom):[^;]+!important/)
  assert.match(source, /placeMobilePopover\(window\.innerHeight, window\.visualViewport/)
})
