import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8')
test('settings is a secondary destination reached through profile instead of a sixth navbar item',async()=>{
  const navbar=await read('components/base/TheNavbar.vue'),header=await read('components/base/TheHeader.vue'),profile=await read('components/base/header/HeaderUserMenu.vue'),app=await read('pages/app.vue')
  assert.doesNotMatch(navbar,/id: 'settings'/)
  assert.match(navbar,/route.path === '\/app' && uiStore.activeNav === item.id/)
  assert.match(header,/uiStore.setActiveNav\('settings'\)/)
  assert.match(app,/LazySettingsPanel v-if="uiStore.activeNav === 'settings'"/)
  for(const hook of ['header-profile','profile-account','profile-settings','header-timi']) assert.ok(profile.includes('data-tour="'+hook+'"'),hook)
  assert.match(header,/settingsSection.value = 'notifications'/)
})
test('header sheets share safe positioning, material, motion and centralized scroll lock',async()=>{
  const profile=await read('components/base/header/HeaderUserMenu.vue'),panel=await read('components/base/header/NotificationCenter.vue'),global=await read('assets/styles/global.scss')
  for(const source of [profile,panel]){
    assert.match(source,/@include ui-overlay-surface/)
    assert.match(source,/inset-block-start: var\(--header-sheet-offset\)/)
    assert.match(source,/--ui-matte-filter: var\(--header-sheet-filter\)/)
    assert.match(source,/background: var\(--header-sheet-scrim\)/)
    assert.doesNotMatch(source,/document.body.style.overflow/)
  }
  assert.match(global,/html.has-header-sheet body \{ overflow: hidden; \}/)
  assert.match(panel,/<PhTrash :size="18" weight="fill"/)
  assert.match(panel,/function closeDetail\(\) \{[\s\S]*?restoreTriggerFocus\(\)/)
})
