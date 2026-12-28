import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { ref, computed } from 'vue'

const source = readFileSync(new URL('../components/branch/BranchFlow.vue', import.meta.url), 'utf8')
const extract = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
function fixture() {
  const current = ref({ id: 'one', role: 'editor', shared: true, revision: 1 })
  const auth = { currentUser: { id: 'owner' } }
  const stage = { id: 'm1', name: 'Этап' }
  const other = { id: 'm2', name: 'Другой' }
  const branch = { id: 'branch', displayName: 'Ветка', milestones: [stage, other] }
  const calls = []
  const branchesStore = { getActiveBoard: () => current.value, branches: [branch],
    deleteMilestone(id) { calls.push(id) }, deleteBranch(id) { calls.push(id) }, edges: [] }
  const selectedNodeId = ref(stage.id), selectedNodeIds = ref([stage.id]), selectedEdgeId = ref(null)
  const nodes = ref([{ id: stage.id, type: 'milestone-node', data: { milestone: stage } }])
  const canEditSharedBoard = computed(() => !current.value.shared || current.value.role === 'editor' || current.value.role === 'owner')
  let finish
  const confirm = () => new Promise(resolve => { finish = resolve })
  const context = { branchesStore, auth, canEditSharedBoard, selectedNodeId, selectedNodeIds, selectedEdgeId, nodes, confirm,
    saveToHistory() {}, flushActiveSharedBoard() {}, setNodesSelected() {}, settingsStore: {} }
  const raw = extract('function captureBoardMutation(', 'let boardEditorContext:') + extract('async function deleteSelected()', 'function alignLayoutSmart(')
  const { outputText } = ts.transpileModule(raw, { compilerOptions: { target: ts.ScriptTarget.ESNext } })
  const fn = new Function(...Object.keys(context), outputText + '\nreturn { deleteSelected, deleteSelectedMilestone }')(...Object.values(context))
  return { ...fn, current, auth, selectedNodeId, selectedNodeIds, calls, finish: value => finish(value) }
}

test('stage confirmation cannot delete after a role, owner, board revision or target change', async () => {
  for (const change of [f => { f.current.value.role = 'viewer' }, f => { f.current.value.id = 'two' }, f => { f.current.value.revision = 2 }, f => { f.auth.currentUser.id = 'another' }, f => { f.selectedNodeId.value = 'm2' }]) {
    const f = fixture(), pending = f.deleteSelectedMilestone()
    change(f); f.finish(true); await pending
    assert.deepEqual(f.calls, [])
  }
  const f = fixture(), pending = f.deleteSelectedMilestone()
  f.finish(true); await pending
  assert.deepEqual(f.calls, ['m1'])
})

test('multi-selection confirmation uses the original targets and rejects selection drift', async () => {
  const f = fixture(); f.selectedNodeIds.value = ['m1', 'm2']
  const pending = f.deleteSelected(); f.selectedNodeIds.value = ['m2', 'branch']; f.finish(true); await pending
  assert.deepEqual(f.calls, [])
  const g = fixture(); g.selectedNodeIds.value = ['m1', 'm2']
  const accepted = g.deleteSelected(); g.finish(true); await accepted
  assert.deepEqual(g.calls, ['m1', 'm2'])
})

test('stage editor emits delete only; parent owns the one confirmation and successful close', () => {
  const modal = readFileSync(new URL('../components/branch/NodeEditorModal.vue', import.meta.url), 'utf8')
  const handler = modal.slice(modal.indexOf('function handleDelete()'), modal.indexOf('function handleQuickTask('))
  assert.match(handler, /emit\('delete'\)/)
  assert.doesNotMatch(handler, /confirm\(|emit\('close'\)/)
  const parent = extract('async function handleDeleteMilestone()', 'function openBranchEditor(')
  assert.match(parent, /boardMutationStillCurrent\(context\)/)
  assert.match(parent, /await confirm\(/)
  assert.ok(parent.indexOf('deleteMilestone(milestone.id)') < parent.indexOf('editingMilestone.value = null'))
})
