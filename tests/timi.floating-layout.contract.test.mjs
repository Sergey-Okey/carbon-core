import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8')

test('desktop profile Timi does not teleport the composer away from floating chat', async () => {
  const panel = await read('components/ai/TimiPanel.vue')
  const hub = await read('components/ai/TimiHub.vue')
  assert.match(panel, /isHeaderAnchored = computed\(\(\) => isMobile.value && route.path !== '\/app'\)/)
  assert.match(panel, /<Teleport to="body" :disabled="!isHeaderAnchored && !isMobile"/)
  assert.match(hub, /<TimiPanel/)
})

test('floating chat uses common close control and remains below modal dialogs', async () => {
  const hub = await read('components/ai/TimiHub.vue')
  assert.match(hub, /<AppButton[\s\S]*?class="timi-hub__bar-close"/)
  assert.match(hub, /z-index: calc\(var\(--z-modal\) - 1\)/)
  assert.match(hub, /if \(onBoard.value\) closeDock\(\)\s*else uiStore.closeAiAgent\(\)/)
})
