import { PhQuestion } from '@phosphor-icons/vue'
import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD_ICON_NAMES, boardIconComponent } from '../utils/boardIcons.ts'

test('every board icon resolves and unknown keys use the fallback', () => {
  for (const name of BOARD_ICON_NAMES) {
    const icon = boardIconComponent(name)
    assert.ok(icon, `${name} should resolve`)
    if (name !== 'help-circle') {
      assert.notStrictEqual(icon, PhQuestion, `${name} should not use the fallback`)
    }
  }

  assert.strictEqual(boardIconComponent('unknown-icon'), PhQuestion)
})
