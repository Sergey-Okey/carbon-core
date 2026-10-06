import { PhQuestion } from '@phosphor-icons/vue'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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

test('map icon does not shadow the global Map constructor', async () => {
  const icons = await readFile(new URL('../utils/icons.ts', import.meta.url), 'utf8')

  assert.match(icons, /IconMap as MapIcon/)
  assert.doesNotMatch(icons, /IconMap as Map(?:\s|,)/)
})
