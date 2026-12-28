import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
test('mobile content reserves the actual navbar height, hardware inset and one panel gap', async () => {
  const layout = await readFile(new URL('../layouts/default.vue', import.meta.url), 'utf8')
  const navbar = await readFile(new URL('../components/base/TheNavbar.vue', import.meta.url), 'utf8')
  assert.match(layout, /--app-main-pad-bottom: calc\(\s*var\(--board-tabbar-height\) \+ env\(safe-area-inset-bottom, 0px\) \+ var\(--panel-gap\)/)
  assert.match(navbar, /block-size: calc\(var\(--board-tabbar-height\) \+ env\(safe-area-inset-bottom, 0px\)\)/)
})
