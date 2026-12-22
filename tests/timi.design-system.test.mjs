import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
const read = async file => (await readFile(new URL('../' + file, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
test('Timi response cards use the project surface and icon primitives rather than colored decorative backing', async () => {
  for (const file of ['TimiResponseText.vue', 'TimiSources.vue', 'TimiChoices.vue', 'TimiWidget.vue', 'TimiLiveWidgets.vue', 'TimiPanel.vue']) {
    const source = await read('components/ai/' + file)
    assert.match(source, /@include card-surface-surface;/, file)
    assert.match(source, /border-radius: var\(--radius-lg\);/, file)
    assert.doesNotMatch(source, /text-decoration:\s*underline/, file)
  }
  const rich = await read('components/ai/TimiResponseText.vue')
  assert.match(rich, /&-icon \{\s*@include card-head-icon;/)
  assert.doesNotMatch(rich, /border-inline-start: 2px solid|background: color-mix\(in srgb, var\(--callout-tone\)/)
  const choices = await read('components/ai/TimiChoices.vue')
  const panel = await read('components/ai/TimiPanel.vue')
  assert.match(choices, /<button[\s\S]*?class="timi-panel__choice"/)
  assert.match(panel, /class="timi-panel__applied-item"[\s\S]*?role="listitem"/)
})
test('avatar and first response text align in one row and subsequent content stays in the text lane', async () => {
  const message = await read('components/ai/TimiMessage.vue')
  const dock = await read('components/ai/TimiDockStatus.vue')
  assert.match(message, /&--agent \{\s*align-self: flex-start;\s*display: grid;\s*grid-template-columns: max-content minmax\(0, 1fr\);/)
  assert.match(message, /> :not\(\.timi-message__sign\) \{\s*grid-column: 2;/)
  assert.match(message, /&__sign \{[\s\S]*?grid-column: 1;\s*grid-row: 1;/)
  assert.match(dock, /class="dock-status__avatar"[^>]*><TimiAvatar :size="20"/)
  assert.match(dock, /\.dock-status__result \{\s*display: grid;\s*grid-template-columns: var\(--space-6\) minmax\(0, 1fr\);/)
})
test('opening desktop Timi hides the empty-board starter without destroying its draft and header has only one name', async () => {
  const app = await read('pages/app.vue')
  const header = await read('components/base/header/HeaderBrand.vue')
  const shell = await read('components/base/TheHeader.vue')
  assert.match(app, /<BoardStart\s+v-if="[^"]+"\s+v-show="!uiStore.showAiAgent"/)
  assert.match(app, /:hide-starter-tips="showBoardStart \|\| uiStore\.showAiAgent \|\| declinedStarts/)
  assert.match(header, /<span class="header-brand__text">\{\{ compactLabel \? 'COF' : 'COF Board' \}\}<\/span>/)
  assert.doesNotMatch(header, /class="logo-text"|class="logo-icon"/)
  assert.match(header, /width="32" height="32"/)
  assert.match(shell, /<HeaderBrand class="header__brand" :compact="isMobile"/)
})
