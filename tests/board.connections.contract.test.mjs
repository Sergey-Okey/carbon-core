import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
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
  assert.match(flow, /:nodes-connectable="true"/)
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

test('board edges use bezier curves instead of sharp smoothstep elbows', async () => {
  const store = await read('stores/branches.store.ts')
  const flow = await read('components/branch/BranchFlow.vue')
  const demo = await read('utils/demoSeed.ts')
  const exportImage = await read('utils/exportBoardImage.ts')
  const layout = await read('composables/useAutoLayout.ts')

  assert.match(store, /type: 'default'/)
  assert.match(store, /curvature: 0/)
  assert.doesNotMatch(store, /smoothstep/)
  assert.match(flow, /type: 'default'/)
  assert.match(flow, /connection-line-type="default"/)
  assert.match(flow, /curvature: 0/)
  assert.doesNotMatch(flow, /smoothstep/)
  assert.match(demo, /type: 'default'/)
  assert.doesNotMatch(demo, /smoothstep/)
  assert.match(exportImage, /getBezierPath/)
  assert.doesNotMatch(exportImage, /getSmoothStepPath/)
  assert.doesNotMatch(exportImage, /html-to-image/)
  assert.match(layout, /type: 'default'/)
  assert.doesNotMatch(layout, /smoothstep/)
})

test('moving a milestone to another branch uses a dropdown, not a handle drop', async () => {
  const controls = await read('components/branch/BoardControls.vue')
  const editor = await read('components/branch/NodeEditorModal.vue')
  const flow = await read('components/branch/BranchFlow.vue')

  assert.match(controls, /Переместить в ветку/)
  assert.match(controls, /move-milestone/)
  assert.match(controls, /Перенести на другую доску/)
  assert.match(controls, /move-branch-board/)
  assert.match(controls, /copy-selected/)
  assert.match(controls, /paste-selected/)
  assert.match(flow, /boardClipboard\.copySelection/)
  assert.match(flow, /boardClipboard\.pasteClipboard/)
  assert.match(flow, /@move-milestone="moveSelectedMilestone"/)
  assert.match(flow, /@move-branch-board="moveSelectedBranchToBoard"/)
  assert.match(flow, /moveBranchToBoard/)
  assert.match(flow, /layoutVariant/)
  assert.match(flow, /Автолейаут \$\{variant \+ 1\}\/5/)
  assert.match(flow, /direction: 'TB'/)
  assert.doesNotMatch(editor, /v-model="form.branchId"/)
  assert.doesNotMatch(editor, /moveMilestoneToBranch/)
  const store = await read('stores/branches.store.ts')
  assert.match(store, /function moveBranchToBoard/)
})
