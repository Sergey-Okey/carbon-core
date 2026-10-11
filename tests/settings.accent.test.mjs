import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeAccentColor } from '../utils/accentColors.ts'

test('custom saved white and grey accents remain unchanged', () => {
  assert.equal(normalizeAccentColor('#ffffff'), '#ffffff')
  assert.equal(normalizeAccentColor('#d6d6d6'), '#d6d6d6')
  assert.equal(normalizeAccentColor('#2b2b2b'), '#2b2b2b')
})

test('legacy accent aliases still map to the current preset values', () => {
  assert.equal(normalizeAccentColor('#7aa2ff'), '#2563EB')
  assert.equal(normalizeAccentColor('#b49cff'), '#7C3AED')
})
