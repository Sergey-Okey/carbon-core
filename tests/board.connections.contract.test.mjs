import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('milestones connect only inside the same parent branch', async () => {
  const store = await read('stores/branches.store.ts')
  const flow = await read('components/branch/BranchFlow.vue')

  assert.match(store, /function canConnectNodes/)
  assert.match(store, /Этапы разных веток нельзя связать/)
  assert.match(store, /Связи только внутри одной ветки/)
  assert.doesNotMatch(store, /moveMilestoneToBranch\(sourceId, targetBranch\.id/)
  assert.match(flow, /:is-valid-connection="isValidConnection"/)
  assert.match(flow, /canConnectNodes\(normalized\.source, normalized\.target\)/)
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

test('moving a milestone to another branch uses a dropdown, not a handle drop', async () => {
  const controls = await read('components/branch/BoardControls.vue')
  const editor = await read('components/branch/NodeEditorModal.vue')
  const flow = await read('components/branch/BranchFlow.vue')

  assert.match(controls, /Переместить в ветку/)
  assert.match(controls, /move-milestone/)
  assert.match(flow, /@move-milestone="moveSelectedMilestone"/)
  assert.match(editor, /v-model="form.branchId"/)
  assert.match(editor, /moveMilestoneToBranch/)
})
