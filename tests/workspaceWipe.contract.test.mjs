import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('workspace wipe clears branches in memory before persist', async () => {
  const emptyWorkspace = await read('utils/emptyWorkspace.ts')
  const accessStore = await read('stores/access.store.ts')

  assert.match(
    emptyWorkspace,
    /branchesStore\.\$patch\(\{\s*boards:\s*\[\],\s*activeBoardId:\s*'',\s*branches:\s*\[\],\s*lastTouchedBranchId:/
  )
  assert.match(emptyWorkspace, /branchesStore\.resetBoards\(\)/)
  assert.match(emptyWorkspace, /branchesStore\.replaceEdges\(\[\]\)/)
  assert.doesNotMatch(emptyWorkspace, /userStore\.resetProfile\(\)/)
  assert.match(accessStore, /emptyWorkspaceStores/)
  assert.match(accessStore, /persistWorkspaceStores/)
  assert.match(accessStore, /discardDemoWorkspace/)
})

test('settings reset wipes demo storage instead of sessionStorage', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  const demoSeed = await read('utils/demoSeed.ts')
  const oauthPlugin = await read('plugins/00-discard-demo-on-oauth.client.ts')

  assert.match(settings, /wipeLocalWorkspace\(\{/)
  assert.match(settings, /markFresh:\s*false/)
  assert.match(settings, /includePrefs:\s*true/)
  assert.match(settings, /discardDemo:\s*false/)
  assert.match(settings, /markDemoWorkspaceCleared/)
  assert.match(settings, /cof-workspace-reset/)
  assert.doesNotMatch(settings, /sessionStorage\.clear\(\)/)
  assert.match(demoSeed, /DEMO_CLEARED_KEY/)
  // Пустую доску демо сид теперь восстанавливает, а не пропускает: потерянный при
  // перезагрузке граф иначе так и остаётся пустым. Значит контракт «осознанный
  // сброс не возвращает дерево» держится не на раннем return по пустым веткам, а
  // на порядке проверок — и `isDemo`, и отметка «очистил» обязаны выйти до
  // `ensureDemoProgressArcs()`.
  assert.match(
    demoSeed,
    /if \(!accessStore\.isDemo\) return false[\s\S]*?getItem\(DEMO_CLEARED_KEY\) === '1'\) return false[\s\S]*?ensureDemoProgressArcs\(\)/,
  )
  assert.match(oauthPlugin, /oauthOk \|\| exitPending \|\| workspaceFresh/)
  assert.doesNotMatch(oauthPlugin, /workspaceReset/)
})

test('fresh accounts do not hydrate a default COF demo tree', async () => {
  const branches = await read('stores/branches.store.ts')
  const app = await read('app.vue')
  assert.match(branches, /const branches = ref<Branch\[\]>\(\[\]\)/)
  assert.match(branches, /const edges = shallowRef<Edge\[\]>\(\[\]\)/)
  assert.match(branches, /const boards = ref<BoardDoc\[\]>\(\[\]\)/)
  assert.match(branches, /MAX_BOARDS/)
  assert.doesNotMatch(branches, /id: 'COF'/)
  assert.match(app, /stripDemoWorkspaceIfPresent/)
})

test('board tabs are capped at five with a right-corner switcher', async () => {
  const types = await read('types/branch.types.ts')
  const tabs = await read('components/branch/BoardTabs.vue')
  const flow = await read('components/branch/BranchFlow.vue')
  const store = await read('stores/branches.store.ts')

  assert.match(types, /export const MAX_BOARDS = 5/)
  assert.match(store, /boards\.value\.length < MAX_BOARDS/)
  assert.match(tabs, /position="top-right"/)
  assert.match(tabs, /board-tabs__icon/)
  assert.match(tabs, /boardIconComponent/)
  assert.match(tabs, /AppIconPicker/)
  assert.match(flow, /<BoardTabs/)
})
