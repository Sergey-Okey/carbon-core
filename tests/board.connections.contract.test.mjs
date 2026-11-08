import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('milestones can connect across branches by re-parenting on connect', async () => {
  const store = await read('stores/branches.store.ts')
  const flow = await read('components/branch/BranchFlow.vue')

  assert.match(store, /function canConnectNodes/)
  assert.match(store, /Связи только внутри одной ветки/)
  assert.match(store, /attachEdge:\s*false/)
  assert.match(store, /moveMilestoneToBranch\(sourceId, targetBranchId/)
  assert.match(flow, /:is-valid-connection="isValidConnection"/)
  assert.match(flow, /canConnectNodes\(normalized\.source, normalized\.target/)
  assert.match(flow, /allowExisting:\s*true/)
  assert.match(store, /allowExisting\?: boolean/)
  assert.match(flow, /:nodes-connectable="canEditSharedBoard"/)
  assert.match(flow, /:nodes-draggable="canEditSharedBoard"/)
  assert.match(flow, /:connection-radius="72"/)
  assert.match(flow, /connectionStartHandle/)
  assert.match(flow, /@connect-start="onConnectStart"/)
  const branchNode = await read('components/branch/BranchNode.vue')
  const milestoneNode = await read('components/branch/MilestoneNode.vue')
  assert.match(branchNode, /:connectable-end="true"/)
  assert.match(milestoneNode, /:connectable-end="true"/)
  assert.doesNotMatch(branchNode, /kind: 'target'/)
  assert.doesNotMatch(milestoneNode, /kind: 'target'/)
  assert.doesNotMatch(store, /Нельзя создавать замыкающую связь/)
})

test('disconnected edges are removed from store data', async () => {
  const store = await read('stores/branches.store.ts')
  const flow = await read('components/branch/BranchFlow.vue')
  assert.match(store, /function disconnectEdge/)
  assert.match(store, /edges\.value = \(edges\.value as Edge\[\]\)\.filter/)
  assert.match(flow, /removedEdges\.forEach\(\(edge\) => branchesStore\.disconnectEdge\(edge\)\)/)
})

test('board edges use smoothstep elbows with rounded corners', async () => {
  const store = await read('stores/branches.store.ts')
  const flow = await read('components/branch/BranchFlow.vue')
  const demo = await read('utils/demoSeed.ts')
  const exportImage = await read('utils/exportBoardImage.ts')
  const layout = await read('composables/useAutoLayout.ts')

  assert.match(store, /type: 'smoothstep'/)
  assert.match(store, /borderRadius: 20, offset: 40/)
  assert.doesNotMatch(store, /curvature/)
  // Старый стиль не должен возвращаться в данные при привязке доски.
  assert.match(store, /\.map\(\(edge\) => normalizeEdgePorts\(edge\)\)/)
  assert.match(flow, /type: 'smoothstep'/)
  assert.match(flow, /:connection-line-type="ConnectionLineType\.Bezier"/)
  assert.match(flow, /borderRadius: 20, offset: 40/)
  assert.doesNotMatch(flow, /curvature/)
  assert.match(demo, /type: 'smoothstep'/)
  assert.match(demo, /borderRadius: 20/)
  assert.match(exportImage, /getSmoothStepPath/)
  assert.match(exportImage, /borderRadius: 20/)
  assert.doesNotMatch(exportImage, /getBezierPath/)
  assert.doesNotMatch(exportImage, /html-to-image/)
  assert.match(layout, /type: 'smoothstep'/)
  assert.doesNotMatch(layout, /'default'/)
})

test('board toolbar layout matches Oct 6 flat controls', async () => {
  const controls = await read('components/branch/BoardControls.vue')
  const contextMenu = await read('components/branch/BoardContextMenu.vue')
  const editor = await read('components/branch/NodeEditorModal.vue')
  const flow = await read('components/branch/BranchFlow.vue')

  assert.match(contextMenu, /Переместить в ветку/)
  assert.match(contextMenu, /handleMove/)
  assert.match(contextMenu, /Перенести на доску/)
  assert.match(contextMenu, /handleMoveBoard/)
  assert.match(contextMenu, /Копировать/)
  assert.match(contextMenu, /Вставить/)
  // «Переместить в ветку» из панели убрано — остаётся только в контекстном меню.
  assert.doesNotMatch(controls, /move-milestone/)
  assert.doesNotMatch(controls, /canMoveMilestone/)
  assert.doesNotMatch(controls, /FolderInput/)
  assert.match(controls, /move-branch-board/)
  assert.match(controls, /copy-selected/)
  assert.match(controls, /paste-selected/)
  assert.match(controls, /undo/)
  assert.match(controls, /redo/)
  assert.match(controls, /export-png/)
  assert.match(controls, /ImageDown/)
  assert.doesNotMatch(controls, /board-controls__overflow/)
  assert.doesNotMatch(controls, /overflow-toggle/)
  assert.match(contextMenu, /Удалить/)
  assert.match(controls, /hasSelection/)
  assert.match(controls, /delete-selected/)
  assert.match(flow, /boardClipboard\.copySelection/)
  assert.match(flow, /boardClipboard\.pasteClipboard/)
  assert.match(flow, /@move="moveNodeToBranch"/)
  assert.match(flow, /@move-board="moveNodeToBoard"/)
  assert.match(flow, /moveBranchToBoard/)
  assert.match(flow, /function flushActiveSharedBoard/)
  assert.match(flow, /sharedSync\.flushPush\(active\.id\)/)
  assert.match(flow, /handleCreateMilestone[\s\S]*flushActiveSharedBoard/)
  assert.match(flow, /handleSaveMilestone[\s\S]*flushActiveSharedBoard/)
  assert.match(flow, /handleSaveBranch[\s\S]*flushActiveSharedBoard/)
  assert.match(flow, /layoutVariant/)
  assert.match(flow, /Автолейаут \$\{variant \+ 1\}\/5/)
  assert.match(flow, /direction: 'TB'/)
  // Адаптив панели: внизу по центру экрана, лишние инструменты скрыты за
  // единственной кнопкой «⋯» (панель целиком не сворачивается).
  assert.match(controls, /position="bottom-center"/)
  assert.match(controls, /const extraOpen = ref\(false\)/)
  assert.match(controls, /board-controls-more/)
  assert.doesNotMatch(controls, /board-controls-toggle/)
  assert.doesNotMatch(controls, /boardControlsCollapsed/)
  // Кнопка «⋯» заменена на стрелки, кнопка AI вынесена в отдельную пилюлю справа.
  assert.match(controls, /ChevronsRight/)
  assert.doesNotMatch(controls, /Ellipsis/)
  assert.match(controls, /board-controls-agent/)
  assert.match(controls, /HeaderAgentButton/)
  assert.doesNotMatch(controls, /transition:\s*all/)
  assert.doesNotMatch(editor, /v-model="form.branchId"/)
  assert.doesNotMatch(editor, /moveMilestoneToBranch/)
  const store = await read('stores/branches.store.ts')
  assert.match(store, /function moveBranchToBoard/)
})

test('repeat connections do not create parallel edges', async () => {
  const store = await read('stores/branches.store.ts')

  // addEdge пропускает пару, которая уже связана.
  assert.match(
    store,
    /function addEdge\(edge: Edge\)[\s\S]*?edges\.value\.some\([\s\S]*?item\.source === edge\.source && item\.target === edge\.target/,
  )
  // Все создания ребра идут через addEdge: прямых push с createEdge быть не должно.
  assert.doesNotMatch(store, /edges\.value = \[\.\.\.edges\.value, createEdge/)
  // Перенос этапа в другую ветку тоже не плодит рёбра.
  assert.match(store, /addEdge\(createEdge\(source, milestoneId\)\)/)
})
