import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8')

test('unpinned graph nodes do not attach per-node document click listeners', async () => {
  for (const f of ['BranchNode.vue','MilestoneNode.vue']) {
    const s = await read('components/branch/' + f)
    assert.match(s, /function handleClickOutside\(event: MouseEvent\) \{\s*if \(!isPinned.value\) return/)
    assert.match(s, /watch\(isPinned,[\s\S]*?if \(!pinned \|\| !import.meta.client\) return[\s\S]*?document.addEventListener\('click', handleClickOutside\)[\s\S]*?onCleanup\(\(\) => document.removeEventListener\('click', handleClickOutside\)\)/)
    assert.doesNotMatch(s, /onMounted\(\(\) => document.addEventListener\('click', handleClickOutside\)\)/)
  }
})

test('note formatting exposes active states and icon categories use keyboard tabs', async () => {
  const note = await read('components/ui/forms/AppNoteEditor.vue')
  for (const state of ['bold','italic','ul','ol','check']) assert.ok(note.includes(':aria-pressed="states.'+state+'"'))
  const icons = await read('components/ui/forms/AppIconPicker.vue')
  assert.match(icons, /:tabindex="activeGroupId === group.id \? 0 : -1"/)
  assert.match(icons, /@keydown="handleTabKeydown"/)
  assert.match(icons, /ArrowLeft.*ArrowRight.*Home.*End/)
  assert.match(icons, /:aria-labelledby="panelId \+ '-tab-' \+ activeGroup.id"/)
})
