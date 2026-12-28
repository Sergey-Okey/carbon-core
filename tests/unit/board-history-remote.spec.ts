import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { computed, ref, watch } from 'vue'
import { expect, it } from 'vitest'
import ts from 'typescript'
import { useBranchesStore } from '~/stores/branches.store'

const source = readFileSync(resolve(process.cwd(), 'components/branch/BranchFlow.vue'), 'utf8')
const raw = source.slice(source.indexOf('function cloneState()'), source.indexOf('function syncNodesAndEdges()'))
const { outputText } = ts.transpileModule(raw, { compilerOptions: { target: ts.ScriptTarget.ESNext } })

function fixture() {
  setActivePinia(createPinia())
  const branchesStore = useBranchesStore()
  const active = branchesStore.addBoard({ name: 'Team' }, { claimUnlinked: false })!
  branchesStore.setActiveBoard(active.id)
  active.shared = true; active.role = 'editor'; active.revision = 1
  const branch = branchesStore.addBranch('Initial', 'target')
  const history = ref<unknown[]>([]), historyIndex = ref(-1), isRestoring = ref(false)
  const context = { branchesStore, history, historyIndex, isRestoring,
    stageProposals: ref(null), dismissStageProposals() {}, syncNodesAndEdges() {},
    canUndo: computed(() => historyIndex.value > 0), canRedo: computed(() => historyIndex.value < history.value.length - 1),
    canEditSharedBoard: ref(true), warning() {}, changedPlan: 'changed', sharedSync: { flushPush() {} } }
  const actions = new Function(...Object.keys(context), outputText + '\nlet isNodeDragging=false, dragBoardId=""; return { saveToHistory, undo, redo, invalidateRemoteGraphHistory, startDrag(){isNodeDragging=true;dragBoardId=branchesStore.activeBoardId}, dragging(){return isNodeDragging} }')(...Object.values(context))
  actions.saveToHistory()
  const stop = watch(() => branchesStore.remoteGraphUpdate, actions.invalidateRemoteGraphHistory, { flush: 'sync' })
  function local(name: string) { branchesStore.updateBranch(branch.id, { displayName: name }); actions.saveToHistory() }
  function peer(name: string) {
    branchesStore.flushActiveBoard()
    const remote = JSON.parse(JSON.stringify(branchesStore.getActiveBoard()))
    remote.revision += 1; remote.branches[0].displayName = name
    branchesStore.applyRemoteBoard(remote, { force: true })
  }
  return { ...actions, peer, local, branchesStore, branch, historyIndex, stop }
}

it('preserves normal local undo and redo when history head is unchanged', () => {
  const f = fixture()
  try {
    f.local('Mine'); f.undo(); expect(f.branchesStore.branches[0].displayName).toBe('Initial')
    f.redo(); expect(f.branchesStore.branches[0].displayName).toBe('Mine')
  } finally { f.stop() }
})

it('cannot revert a peer graph using ordinary undo or redo, even after another local action in the same tick', () => {
  const f = fixture()
  try {
    f.local('Mine'); f.peer('Peer')
    expect(f.historyIndex.value).toBe(0)
    f.undo(); f.redo(); expect(f.branchesStore.branches[0].displayName).toBe('Peer')
    f.branchesStore.updateBranch(f.branch.id, { description: 'Second local edit' }); f.saveToHistory()
    f.undo(); expect(f.branchesStore.branches[0].displayName).toBe('Peer')
    expect(f.branchesStore.branches[0].description).not.toBe('Second local edit')
    expect(f.branchesStore.getActiveBoard()?.revision).toBe(2)
    expect(f.branchesStore.$state).not.toHaveProperty('remoteGraphUpdate')
    expect(f.branchesStore.$state).not.toHaveProperty('remoteGraphUpdateCounter')
  } finally { f.stop() }
})

it('cancels a stale drag and blocks direct history restore on unexpected live graph drift', () => {
  const f = fixture()
  try {
    f.local('Mine'); f.startDrag(); f.peer('Peer')
    expect(f.dragging()).toBe(false)
    f.local('Mine again'); f.branchesStore.updateBranch(f.branch.id, { displayName: 'External edit' })
    f.undo(); expect(f.branchesStore.branches[0].displayName).toBe('External edit')
    expect(f.historyIndex.value).toBe(0)
  } finally { f.stop() }
})
