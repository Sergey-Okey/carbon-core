import test from 'node:test'
import assert from 'node:assert/strict'
import { placeFieldPopover } from '../components/ui/forms/pickerPopover.ts'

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
