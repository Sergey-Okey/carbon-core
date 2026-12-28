import { v4 as uuidv4 } from 'uuid'
import type { Edge } from '@vue-flow/core'
import type { Branch, Milestone } from '~/types/branch.types'
import { shallowRef, watch } from 'vue'
import { useBranchesStore } from '~/stores/branches.store'
import { useAuthStore } from '~/stores/auth.store'
import { useAccessStore } from '~/stores/access.store'
import { useNotification } from '~/composables/useNotification'
import { browserWorkspaceOwner } from '~/shared/personalSyncPolicy'

export type BoardClipboardPayload =
  | {
      kind: 'branch'
      branch: Branch
      edges: Edge[]
    }
  | {
      kind: 'milestones'
      milestones: Milestone[]
      edges: Edge[]
    }

const CLIP_OFFSET = 48

type ClipboardEnvelope = { scope: string; sourceBoardId: string; payload: BoardClipboardPayload }
const clipboard = shallowRef<ClipboardEnvelope | null>(null)

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function remapIds(
  payload: BoardClipboardPayload
): { payload: BoardClipboardPayload; idMap: Map<string, string> } {
  const idMap = new Map<string, string>()
  const nextId = (id: string) => {
    if (!idMap.has(id)) idMap.set(id, uuidv4())
    return idMap.get(id)!
  }

  if (payload.kind === 'branch') {
    const branch = cloneJson(payload.branch)
    branch.id = nextId(branch.id)
    branch.milestones = (branch.milestones || []).map((milestone) => ({
      ...milestone,
      id: nextId(milestone.id),
      position: {
        x: (milestone.position?.x ?? 0) + CLIP_OFFSET,
        y: (milestone.position?.y ?? 0) + CLIP_OFFSET,
      },
    }))
    branch.position = {
      x: (branch.position?.x ?? 0) + CLIP_OFFSET,
      y: (branch.position?.y ?? 0) + CLIP_OFFSET,
    }
    const edges = cloneJson(payload.edges).map((edge) => ({
      ...edge,
      id: uuidv4(),
      source: idMap.get(edge.source) || edge.source,
      target: idMap.get(edge.target) || edge.target,
    }))
    return { payload: { kind: 'branch', branch, edges }, idMap }
  }

  const milestones = cloneJson(payload.milestones).map((milestone) => {
    const next = {
      ...milestone,
      id: nextId(milestone.id),
      position: {
        x: (milestone.position?.x ?? 0) + CLIP_OFFSET,
        y: (milestone.position?.y ?? 0) + CLIP_OFFSET,
      },
    }
    return next
  })
  const edges = cloneJson(payload.edges)
    .filter((edge) => idMap.has(edge.source) && idMap.has(edge.target))
    .map((edge) => ({
      ...edge,
      id: uuidv4(),
      source: idMap.get(edge.source)!,
      target: idMap.get(edge.target)!,
    }))

  return { payload: { kind: 'milestones', milestones, edges }, idMap }
}

function removeCopiedTaskLinks(payload: BoardClipboardPayload) {
  const stages = payload.kind === 'branch' ? payload.branch.milestones : payload.milestones
  for (const stage of stages) {
    stage.taskIds = []
    delete stage.sourceTaskIds
    delete stage.achieved
    stage.status = 'pending'
  }
  if (payload.kind === 'branch') {
    payload.branch.taskIds = []
    payload.branch.directTaskIds = []
  }
}

export function useBoardClipboard() {
  const branchesStore = useBranchesStore()
  const auth = useAuthStore()
  const access = useAccessStore()
  const { success, warning } = useNotification()

  function identityScope(): string | null {
    if (access.isDemo) return access.activatedAt ? 'demo:' + access.activatedAt : null
    const owner = auth.currentUser?.id
    if (!auth.isAuthenticated || !owner) return null
    if (auth.authMode === 'cloud') {
      try { if (browserWorkspaceOwner() !== owner) return null } catch { return null }
    }
    return auth.authMode + ':' + owner
  }

  function activeClipboard() {
    const saved = clipboard.value
    const scope = identityScope()
    return saved && scope && saved.scope === scope &&
      branchesStore.boards.some(board => board.id === saved.sourceBoardId) ? saved : null
  }

  watch(() => [auth.isAuthenticated, auth.currentUser?.id, auth.authMode, access.isDemo, access.activatedAt], () => {
    if (clipboard.value && clipboard.value.scope !== identityScope()) clipboard.value = null
  }, { flush: 'sync' })

  function hasClipboard() {
    return Boolean(activeClipboard())
  }

  function copySelection(selectedIds: string[]) {
    const scope = identityScope()
    const source = branchesStore.getActiveBoard()
    if (!scope || !source) { warning('Буфер обмена недоступен до сверки аккаунта'); return false }
    const ids = new Set(selectedIds.filter(Boolean))
    if (!ids.size) {
      warning('Выберите этап или ветку')
      return false
    }

    const selectedBranches = branchesStore.branches.filter(
      (branch) => !branch.detached && ids.has(branch.id)
    )
    if (selectedBranches.length === 1 && selectedBranches[0]) {
      const branch = cloneJson(selectedBranches[0])
      const memberIds = new Set([branch.id, ...branch.milestones.map((item) => item.id)])
      const edges = (branchesStore.edges as Edge[]).filter(
        (edge) => memberIds.has(edge.source) && memberIds.has(edge.target)
      )
      clipboard.value = { scope, sourceBoardId: source.id, payload: { kind: 'branch', branch, edges: cloneJson(edges) } }
      success(`Скопирована ветка «${branch.displayName}»`)
      return true
    }

    const milestones: Milestone[] = []
    for (const branch of branchesStore.branches) {
      for (const milestone of branch.milestones || []) {
        if (ids.has(milestone.id)) milestones.push(cloneJson(milestone))
      }
    }
    if (!milestones.length) {
      warning('Можно копировать ветку или этапы')
      return false
    }

    const milestoneIds = new Set(milestones.map((item) => item.id))
    const edges = (branchesStore.edges as Edge[]).filter(
      (edge) => milestoneIds.has(edge.source) && milestoneIds.has(edge.target)
    )
    clipboard.value = { scope, sourceBoardId: source.id, payload: { kind: 'milestones', milestones, edges: cloneJson(edges) } }
    success(
      milestones.length === 1
        ? `Скопирован этап «${milestones[0].name}»`
        : `Скопировано этапов: ${milestones.length}`
    )
    return true
  }

  function pasteClipboard(targetBranchId?: string | null) {
    const target = branchesStore.getActiveBoard()
    if (!target || target.shared && target.role !== 'owner' && target.role !== 'editor') {
      warning('Доска доступна только для просмотра')
      return false
    }
    const saved = activeClipboard()
    if (!saved) {
      warning('Буфер пуст — скопируйте ветку или этап в текущем аккаунте')
      return false
    }

    const { payload } = remapIds(saved.payload)
    const graphOnly = target.id !== saved.sourceBoardId
    // Cross-board paste is structural. Task membership and completion state must not follow it.
    if (graphOnly) removeCopiedTaskLinks(payload)
    const suffix = graphOnly ? ' без задач' : ''

    if (payload.kind === 'branch') {
      const name = payload.branch.displayName || 'Ветка'
      const exists = branchesStore.branches.some(
        (branch) => branch.displayName === name && !branch.detached
      )
      if (exists) payload.branch.displayName = `${name} (копия)`
      branchesStore.branches.push(payload.branch)
      for (const edge of payload.edges) {
        branchesStore.addEdge(edge)
      }
      branchesStore.touchActiveBoard()
      success(`Вставлена ветка «${payload.branch.displayName}»${suffix}`)
      return true
    }

    const host =
      (targetBranchId &&
        branchesStore.branches.find((branch) => branch.id === targetBranchId && !branch.detached)) ||
      branchesStore.branches.find((branch) => !branch.detached)

    if (!host) {
      warning('Нет ветки для вставки этапов')
      return false
    }

    host.milestones.push(...payload.milestones)
    for (const edge of payload.edges) {
      branchesStore.addEdge(edge)
    }
    branchesStore.touchActiveBoard()
    success(
      payload.milestones.length === 1
        ? `Вставлен этап «${payload.milestones[0].name}»${suffix}`
        : `Вставлено этапов: ${payload.milestones.length}${suffix}`
    )
    return true
  }

  return {
    hasClipboard,
    copySelection,
    pasteClipboard,
  }
}
