import type { BoardDoc } from '~/types/branch.types'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'
import { browserLog } from '~/utils/browserLog'
import { browserSyncContextId, browserWorkspaceOwner, PERSONAL_WORKSPACE_OWNER_KEY } from '~/shared/personalSyncPolicy'
import { isSharedAccountMismatch, SHARED_ACCOUNT_MISMATCH, SHARED_EXPECTED_ACCOUNT_HEADER, SHARED_EXPECTED_ACCOUNT_QUERY } from '~/shared/sharedAccountBinding'
import { sharedBoardContentFingerprint, sharedBoardDraftKey, isSharedBoardDraftKey, isStaleSharedBoardRevision, sharedBoardWriteConflict, sharedBoardSyncTiming } from '~/shared/sharedBoardSyncPolicy'

export type SharedBoardSummary = {
  id: string
  name: string
  icon: string
  markerColor: string
  inviteCode?: string
  updatedAt: string
  revision: number
  role: 'owner' | 'editor' | 'viewer' | 'copy'
  ownerId: string
  ownerName: string
}

export type SharedBoardMember = {
  userId: string
  role: 'owner' | 'editor' | 'viewer' | 'copy'
  name: string
  avatar: string
  joinedAt: string
}

export type BoardPresenceUser = {
  userId: string
  name: string
  avatar: string
  lastSeen: string
  cursorX: number | null
  cursorY: number | null
  accentColor?: string
}

type BoardResponse = { board: BoardDoc }
type BoardsListResponse = { boards: SharedBoardSummary[] }
type BoardInvitesResponse = { invites: SharedBoardSummary[] }
type PresenceResponse = { presence: BoardPresenceUser[] }
type MembersResponse = { members: SharedBoardMember[] }

const LIST_POLL_MS = sharedBoardSyncTiming.listPoll
const LIVE_POLL_MS = sharedBoardSyncTiming.livePoll
const LIVE_POLL_FALLBACK_MS = sharedBoardSyncTiming.fallbackPoll
const CURSOR_SEND_MS = sharedBoardSyncTiming.cursorSend
const PUSH_DEBOUNCE_MS = sharedBoardSyncTiming.pushDebounce
const SSE_RECONNECT_MS = sharedBoardSyncTiming.reconnect

type SharedBoardPacket = Pick<BoardDoc, 'id' | 'name' | 'icon' | 'markerColor' | 'branches' | 'edges' | 'tasks' | 'updatedAt' | 'revision'>

type BoardSyncState = {
  dirty: boolean
  generation: number
  inFlight: boolean
  queued: boolean
  conflicted: boolean
  observedFingerprint: string
  pendingPacket: SharedBoardPacket | null
  appliedRevision: number | undefined
  pushTimer: ReturnType<typeof setTimeout> | null
  failureRetries: number
  failureNotified: boolean
  retryTimer: ReturnType<typeof setTimeout> | null
  nextRetryAt: number
}

const sharedSummaries = ref<SharedBoardSummary[]>([])
const presenceUsers = ref<BoardPresenceUser[]>([])

let listPollTimer: ReturnType<typeof setInterval> | null = null
let livePollTimer: ReturnType<typeof setInterval> | null = null
let pulling = false
let pullActiveBusy = false
let cursorTimer: ReturnType<typeof setTimeout> | null = null
let latestCursor: { x: number; y: number } | null = null
const unsubscribers: Array<() => void> = []
let started = false
let syncOwner = ''
let syncEpoch = 0
let summariesRequest = 0
let reconnectBoardId = ''
const seenMemberBoardIds = new Set<string>()
const boardSyncStates = new Map<string, BoardSyncState>()
let liveSource: EventSource | null = null
let liveBoardId = ''
let sseActive = false
let ignorePush = false
let sseReconnectTimer: ReturnType<typeof setTimeout> | null = null
let livePollMode: 'live' | 'fallback' | null = null
let fallbackDraftContext = ''
let replacementPauses = 0
let resumeAfterReplacement = false
let identityBlockedOwner = ''

export function useSharedBoardSync() {
  const branchesStore = useBranchesStore()
  const tasksStore = useTasksStore()
  const accessStore = useAccessStore()
  const authStore = useAuthStore()
  const uiStore = useUIStore()
  const { warning, success, error: notifyError, push, notificationHistory, removeHistoryItem } =
    useNotification()

  const rawBackendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

  async function backendFetch<T = unknown>(owner: string, url: string, opts: Record<string, unknown> = {}): Promise<T> {
    if (!owner || owner !== currentOwner() || identityBlockedOwner === owner || !localWorkspaceMatches(owner)) {
      if (owner && owner === currentOwner()) pauseIdentityMismatch(owner)
      throw { statusCode: 409, data: { reason: SHARED_ACCOUNT_MISMATCH } }
    }
    try {
      const result = await rawBackendFetch<T>(url, {
        ...opts,
        headers: { ...(opts.headers as Record<string, string> | undefined), [SHARED_EXPECTED_ACCOUNT_HEADER]: owner },
      })
      // A correctly bound response may still arrive after the local tab
      // changed its owner. Never apply that result to the next workspace.
      if (owner !== currentOwner() || identityBlockedOwner === owner || !localWorkspaceMatches(owner)) {
        throw { statusCode: 409, data: { reason: SHARED_ACCOUNT_MISMATCH } }
      }
      return result
    } catch (error) {
      // Distinguish account mismatch from a board revision conflict before
      // any caller can interpret B's response as a newer board version of A.
      if (isSharedAccountMismatch(error) && owner === currentOwner()) pauseIdentityMismatch(owner)
      throw error
    }
  }

  function collectBoardTaskSnapshots(board: BoardDoc) {
    const ids = new Set<string>()
    for (const branch of board.branches || []) {
      for (const id of branch.directTaskIds || []) ids.add(id)
      for (const id of branch.taskIds || []) ids.add(id)
      for (const milestone of branch.milestones || []) {
        for (const id of milestone.taskIds || []) ids.add(id)
      }
    }
    const habitIds = new Set(
      tasksStore.tasks.filter((task) => task.type === 'HABIT').map((task) => task.id)
    )
    return [...ids]
      .filter((id) => !habitIds.has(id))
      .map((id) => tasksStore.tasks.find((task) => task.id === id))
      .filter((task): task is NonNullable<typeof task> => Boolean(task))
      .filter((task) => task.type !== 'HABIT')
      .map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        type: task.type,
        tagIds: task.tagIds || [],
        done: Boolean(task.done),
        completedAt: task.completedAt,
        targetDate: task.targetDate,
        targetTime: task.targetTime,
        scheduleTimezone: task.scheduleTimezone,
        lastCompletedAt: task.lastCompletedAt,
        purchaseRewardId: task.purchaseRewardId,
        xpReward: task.xpReward,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        archivedAt: task.archivedAt,
      }))
  }

  function stripHabitIdsFromBranches(branches: BoardDoc['branches']) {
    const habitIds = new Set(
      tasksStore.tasks.filter((task) => task.type === 'HABIT').map((task) => task.id)
    )
    const keep = (ids: string[] | undefined) =>
      (ids || []).filter((id) => id && !habitIds.has(id))
    return (branches || []).map((branch) => ({
      ...branch,
      directTaskIds: keep(branch.directTaskIds),
      taskIds: keep(branch.taskIds),
      milestones: (branch.milestones || []).map((milestone) => ({
        ...milestone,
        taskIds: keep(milestone.taskIds),
      })),
    }))
  }

  function boardWirePayload(board: BoardDoc) {
    return {
      id: board.id,
      name: board.name,
      icon: board.icon,
      markerColor: board.markerColor,
      branches: stripHabitIdsFromBranches(board.branches),
      edges: board.edges,
      tasks: collectBoardTaskSnapshots(board),
      updatedAt: board.updatedAt || new Date().toISOString(),
      revision: board.revision,
    }
  }

  function localWorkspaceMatches(owner = currentOwner()) {
    if (!import.meta.client || !owner) return false
    try { return browserWorkspaceOwner() === owner } catch { return false }
  }

  function canTrackSharedBoards() {
    const owner = currentOwner()
    // A real account transition (including logout) can establish a fresh
    // workspace. A stale tab of the same account stays paused until reload.
    if (identityBlockedOwner && identityBlockedOwner !== owner) identityBlockedOwner = ''
    return import.meta.client && !accessStore.isDemo && authStore.isAuthenticated &&
      authStore.authMode !== 'local' && identityBlockedOwner !== owner && localWorkspaceMatches(owner)
  }

  function canUseSharedBoards() {
    return canTrackSharedBoards() && replacementPauses === 0 && navigator.onLine
  }

  function sharedBoards() {
    return branchesStore.boards.filter((board) => board.shared)
  }

  function currentOwner() {
    return String(authStore.currentUser?.id || '')
  }

  function stillCurrent(owner: string, epoch: number) {
    return owner === currentOwner() && epoch === syncEpoch && (!started || syncOwner === owner) && Boolean(owner) && identityBlockedOwner !== owner && localWorkspaceMatches(owner)
  }

  type SharedDraft = { conflicted: boolean; board: ReturnType<typeof boardWirePayload>; original?: ReturnType<typeof boardWirePayload>; pending?: SharedBoardPacket }
  type SharedDraftEntry = { key: string; raw: string; draft: SharedDraft }

  function draftContext() {
    try { return browserSyncContextId() } catch {
      // If sessionStorage is unavailable, the context is unique for this
      // page; its durable draft remains discoverable as foreign after reload.
      if (!fallbackDraftContext) fallbackDraftContext = globalThis.crypto?.randomUUID?.() || `page-${Date.now()}-${Math.random().toString(36).slice(2)}`
      return fallbackDraftContext
    }
  }

  function ownDraftKey(boardId: string, owner = currentOwner()) {
    return sharedBoardDraftKey(owner, boardId, draftContext())
  }

  function readDraftEntry(key: string, boardId: string): SharedDraftEntry | undefined {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return undefined
      const draft = JSON.parse(raw) as SharedDraft
      if (!draft?.board || draft.board.id !== boardId || !Array.isArray(draft.board.branches) ||
          !Array.isArray(draft.board.edges) || !Array.isArray(draft.board.tasks)) return undefined
      if (draft.pending && (draft.pending.id !== boardId || !Number.isSafeInteger(draft.pending.revision) ||
          draft.pending.revision! < 0 || !Array.isArray(draft.pending.branches) ||
          !Array.isArray(draft.pending.edges) || !Array.isArray(draft.pending.tasks))) delete draft.pending
      return { key, raw, draft }
    } catch { return undefined }
  }

  function draftEntries(boardId: string, owner = currentOwner()): SharedDraftEntry[] {
    if (!owner || !import.meta.client) return []
    const entries: SharedDraftEntry[] = []
    const base = sharedBoardDraftKey(owner, boardId)
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)
        if (!key || !isSharedBoardDraftKey(key, owner, boardId)) continue
        const entry = readDraftEntry(key, boardId)
        if (!entry) continue
        try {
          const recoveryKey = localStorage.getItem(key + ':reconciled')
          if (recoveryKey?.startsWith(base + ':tab:') && recoveryKey.includes(':recovery:')) {
            const recovery = JSON.parse(localStorage.getItem(recoveryKey) || 'null') as { drafts?: SharedDraft[] } | null
            // A foreign marker is never deleted. Ignore it only if the
            // *exact content* exists in its verified recovery backup.
            if (recovery?.drafts?.some(draft => JSON.stringify(draft) === entry.raw)) continue
          }
        } catch { /* missing/corrupt recovery is not proof */ }
        entries.push(entry)
      }
    } catch { /* storage unavailable, existing live graph is retained */ }
    return entries
  }

  function persistDraft(boardId: string, state: BoardSyncState, owner = currentOwner(), personalCollision = false) {
    if (!owner || !import.meta.client) return false
    const board = branchesStore.boards.find(item => item.id === boardId && (item.shared || personalCollision))
    if (!board) return false
    const key = ownDraftKey(boardId, owner)
    const previous = readDraftEntry(key, boardId)?.draft
    // Each tab retains its own original graph. Never adopt another tab's
    // pending copy as the baseline for this tab's write.
    const original = previous?.original || (state.conflicted ? previous?.board : undefined)
    const payload = JSON.stringify({ conflicted: state.conflicted, board: boardWirePayload(board), original, ...(state.pendingPacket ? { pending: state.pendingPacket } : {}) })
    try {
      localStorage.setItem(key, payload)
      return localStorage.getItem(key) === payload
    } catch {
      return false
    }
  }

  function clearDraft(boardId: string, owner = currentOwner()) {
    if (!owner || !import.meta.client) return
    try {
      const key = ownDraftKey(boardId, owner)
      localStorage.removeItem(key)
      localStorage.removeItem(key + ':reconciled')
    } catch { /* local level only */ }
  }

  function settleRecoveredDrafts(entries: SharedDraftEntry[], recoveryKey: string, boardId: string, owner: string) {
    const own = ownDraftKey(boardId, owner)
    for (const entry of entries) {
      // Only our own tab may remove its key. localStorage does not have an
      // atomic compare-and-delete; deleting another tab after checking its
      // bytes could race a newer write from that tab. A recovery pointer
      // proves the old content is backed up without touching the live key.
      if (entry.key === own) {
        if (localStorage.getItem(entry.key) === entry.raw) clearDraft(boardId, owner)
      } else {
        const pointer = entry.key + ':reconciled'
        localStorage.setItem(pointer, recoveryKey)
        if (localStorage.getItem(pointer) !== recoveryKey) throw new Error('Could not verify reconciled draft marker')
      }
    }
  }

  function clearRevokedDrafts(boardId: string, owner = currentOwner()) {
    if (!owner || !import.meta.client) return
    const base = sharedBoardDraftKey(owner, boardId)
    try {
      const keys: string[] = []
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)
        if (key && (key === base || key === base + ':recovery' || key === base + ':reconciled' || key.startsWith(base + ':tab:'))) keys.push(key)
      }
      // Membership has ended. Do not retain or export a revoked board's
      // cached graph, including pending copies from other tabs.
      keys.forEach(key => localStorage.removeItem(key))
    } catch { /* local level only */ }
  }

  function syncState(boardId: string) {
    let state = boardSyncStates.get(boardId)
    if (!state) {
      const board = branchesStore.boards.find(item => item.id === boardId && item.shared)
      const entries = draftEntries(boardId)
      const own = entries.find(entry => entry.key === ownDraftKey(boardId))
      const draft = own?.draft || entries[0]?.draft
      const fingerprint = board ? sharedBoardContentFingerprint(boardWirePayload(board)) : ''
      const matchingDraft = Boolean(own && draft && board &&
        draft.board.revision === board.revision &&
        sharedBoardContentFingerprint(draft.board) === fingerprint)
      state = {
        dirty: Boolean(draft),
        generation: 0,
        inFlight: false,
        queued: false,
        // A replay after reload is safe only when the exact original graph
        // and its server revision survived the personal workspace restore.
        conflicted: Boolean(draft && (draft.conflicted || !matchingDraft)),
        observedFingerprint: fingerprint,
        pendingPacket: matchingDraft && draft?.pending && draft.pending.revision === board?.revision ? draft.pending : null,
        appliedRevision: undefined,
        pushTimer: null,
        failureRetries: 0,
        failureNotified: false,
        retryTimer: null,
        nextRetryAt: 0,
      }
      boardSyncStates.set(boardId, state)
    }
    return state
  }

  function pauseIdentityMismatch(owner: string) {
    if (!owner || owner !== currentOwner() || identityBlockedOwner === owner) return
    let durable = true
    if (started && syncOwner === owner && localWorkspaceMatches(owner)) {
      // Cookie changed but this tab's local owner is still A. Preserve
      // any queued graph changes before stopping. If the local owner marker
      // is already B, do not relabel its contents under A.
      for (const board of sharedBoards()) {
        markBoardDirty(board.id)
        const state = syncState(board.id)
        if (state.dirty && !persistDraft(board.id, state, owner)) durable = false
      }
    } else if (started && syncOwner === owner) {
      // The marker changed in another tab. Do not copy a possibly foreign
      // workspace under the old account. If it differs from the last
      // observed graph, avoid implying that a reload is definitely safe.
      for (const board of sharedBoards()) {
        const state = boardSyncStates.get(board.id)
        const entry = readDraftEntry(ownDraftKey(board.id, owner), board.id)
        if (!state || sharedBoardContentFingerprint(boardWirePayload(board)) !== state.observedFingerprint ||
            state.dirty && (!entry || sharedBoardContentFingerprint(entry.draft.board) !== state.observedFingerprint ||
              state.pendingPacket && JSON.stringify(entry.draft.pending) !== JSON.stringify(state.pendingPacket))) durable = false
      }
    }
    identityBlockedOwner = owner
    stop()
    warning(
      durable
        ? 'Аккаунт изменился в другой вкладке. Синхронизация общих досок приостановлена; локальные изменения не будут отправлены с другим аккаунтом.'
        : 'Аккаунт изменился. Не закрывайте вкладку: не удалось сохранить все локальные копии общих досок.',
      {
        duration: 12_000,
        ...(durable ? { action: { label: 'Проверить вход', handler: () => window.location.reload() } } : {}),
      },
    )
  }

  function handleWorkspaceOwnerChange(event?: StorageEvent) {
    if (!started || event && event.key !== PERSONAL_WORKSPACE_OWNER_KEY && event.key !== null) return
    if (syncOwner !== currentOwner() || !localWorkspaceMatches(syncOwner)) {
      if (syncOwner === currentOwner()) pauseIdentityMismatch(syncOwner)
      else stop()
    }
  }

  function notifyConflict(boardId: string) {
    const state = syncState(boardId)
    if (state.failureNotified) return
    state.failureNotified = true
    const board = branchesStore.boards.find(item => item.id === boardId)
    warning(`Доска "${board?.name || 'Доска'}" требует сверки с сервером. Сохранение локальных изменений полностью не подтверждено.`, {
      duration: 12_000,
      action: { label: 'Скопировать изменения и обновить', handler: () => void recoverConflict(boardId) },
    })
  }

  async function recoverConflict(boardId: string) {
    const state = syncState(boardId)
    const owner = currentOwner()
    const epoch = syncEpoch
    const board = branchesStore.boards.find(item => item.id === boardId)
    if (!state.conflicted || !board || !owner || !canUseSharedBoards()) return
    const initialEntries = draftEntries(boardId, owner)
    const selected = initialEntries.find(entry => entry.key === ownDraftKey(boardId, owner)) || initialEntries[0]
    // Keep the original draft across reload; don't replace it with a
    // possibly cloud-restored local snapshot.
    const draft = selected?.draft.board || boardWirePayload(board)
    const original = selected?.draft.original
    const fingerprint = sharedBoardContentFingerprint(boardWirePayload(board))
    const generation = state.generation
    const { confirm } = useConfirm()
    if (!await confirm('Скачаем копию ваших изменений, затем загрузим актуальную общую доску. Продолжить?', {
      confirmLabel: 'Скачать копию и обновить',
    })) return
    if (!stillCurrent(owner, epoch) || state.generation !== generation) return
    try {
      const response = await backendFetch<BoardResponse>(owner, getBackendUrl(`/api/boards/${boardId}`), {
        ...getBackendFetchOptions(),
        retry: 0,
      })
      const liveBoard = branchesStore.boards.find(item => item.id === boardId)
      if (!stillCurrent(owner, epoch) || state.generation !== generation || !liveBoard ||
          sharedBoardContentFingerprint(boardWirePayload(liveBoard)) !== fingerprint) return
      // Preserve every observed tab's distinct draft before changing the
      // local graph. A portable download can fail silently, so verify a
      // separate durable recovery record first.
      const captured = draftEntries(boardId, owner)
      const distinct = new Map([...initialEntries, ...captured].map(entry => [entry.raw, entry.draft]))
      const backup = JSON.stringify({
        version: 1, board: draft, original, latestLocalBoard: boardWirePayload(liveBoard), drafts: [...distinct.values()],
      }, null, 2)
      const recoveryKey = ownDraftKey(boardId, owner) + ':recovery:' + (globalThis.crypto?.randomUUID?.() || Date.now())
      localStorage.setItem(recoveryKey, backup)
      if (localStorage.getItem(recoveryKey) !== backup) throw new Error('Could not verify local recovery')
      const url = URL.createObjectURL(new Blob([backup], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'cof-shared-board-conflict.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      state.conflicted = false
      state.dirty = false
      state.pendingPacket = null
      state.failureNotified = false
      state.observedFingerprint = sharedBoardContentFingerprint(boardWirePayload(liveBoard))
      state.appliedRevision = undefined
      if (applyRemoteQuietly(response.board, { force: true, confirmedReplacement: true })) settleRecoveredDrafts(captured, recoveryKey, boardId, owner)
      else {
        state.conflicted = true
        state.dirty = true
        notifyConflict(boardId)
      }
    } catch {
      state.conflicted = true
      state.dirty = true
      state.failureNotified = false
      notifyError('Не удалось обновить общую доску. Локальные изменения сохранены.')
      notifyConflict(boardId)
    }
  }

  function markBoardDirty(boardId: string) {
    const board = branchesStore.boards.find(item => item.id === boardId && item.shared)
    if (!board || !canTrackSharedBoards() || (board.role !== 'owner' && board.role !== 'editor' && board.role !== 'member')) return false
    const state = syncState(boardId)
    const fingerprint = sharedBoardContentFingerprint(boardWirePayload(board))
    if (fingerprint === state.observedFingerprint) return state.dirty && !state.conflicted
    state.observedFingerprint = fingerprint
    state.dirty = true
    state.generation += 1
    // A burst of new edits must not reset a server/network retry's backoff.
    // The existing timer sends the latest graph when the retry becomes due.
    // Snapshot the pending edits separately from ordinary workspace sync.
    const persisted = persistDraft(boardId, state)
    if (!persisted && !navigator.onLine && !state.failureNotified) {
      state.failureNotified = true
      warning('Локальное хранилище недоступно. Не закрывайте страницу до восстановления связи.')
    }
    if (state.conflicted) {
      notifyConflict(boardId)
      return false
    }
    return true
  }

  function applyRemoteQuietly(board: BoardDoc, opts?: { force?: boolean; confirmedReplacement?: boolean }) {
    const state = syncState(board.id)
    const local = branchesStore.boards.find(item => item.id === board.id)
    if (!local && state.dirty && !state.conflicted) {
      // A personal workspace restore can remove the live shared graph
      // while the per-board draft still exists. Do not send the newly
      // fetched remote graph as if it were the missing local edit.
      state.conflicted = true
      state.failureNotified = false
    }
    if (local && !local.shared && !opts?.confirmedReplacement) {
      // Import/restore or a lost share-creation response can leave a
      // personal document with an ID already present in the shared store.
      // Only identical content can adopt shared metadata automatically.
      const localFingerprint = sharedBoardContentFingerprint(boardWirePayload(local))
      if (localFingerprint !== sharedBoardContentFingerprint(board)) {
        const firstConflict = !state.conflicted || state.observedFingerprint !== localFingerprint
        state.observedFingerprint = localFingerprint
        state.dirty = true
        state.conflicted = true
        if (firstConflict) {
          state.generation += 1
          state.failureNotified = false
          persistDraft(board.id, state, currentOwner(), true)
          notifyConflict(board.id)
        }
        // Keep the personal graph and its write permissions unchanged.
        // Never publish it to the shared board on the remote revision.
        return false
      }
    }
    // Check actual content before a pull wins a race against Vue's
    // queued subscription callback for a just-completed local mutation.
    if (local && !state.dirty && sharedBoardContentFingerprint(boardWirePayload(local)) !== state.observedFingerprint) {
      schedulePush(board.id)
    }
    if (state.dirty && local) {
      // Role changes are authoritative even while a graph is held locally.
      if (board.role && board.role !== local.role) {
        branchesStore.updateBoard(board.id, { role: board.role, inviteCode: board.role === 'owner' ? board.inviteCode : '' })
      }
      const pending = state.pendingPacket
      const exactOwnCommit = pending && Number.isSafeInteger(pending.revision) &&
        board.revision === pending.revision! + 1 &&
        sharedBoardContentFingerprint(board) === sharedBoardContentFingerprint(pending)
      const readOnly = board.role === 'viewer' || board.role === 'copy'
      if (!state.conflicted && (readOnly || !state.inFlight && !exactOwnCommit &&
          Number.isSafeInteger(local.revision) && Number.isSafeInteger(board.revision) && board.revision! > local.revision!)) {
        state.conflicted = true
        state.failureNotified = false
        persistDraft(board.id, state)
        notifyConflict(board.id)
      }
      return false
    }
    if (local?.shared && isStaleSharedBoardRevision(local.revision, board.revision)) return false
    if (local && Number.isSafeInteger(board.revision) && state.appliedRevision === board.revision &&
        local.role === board.role && (local.inviteCode || '') === (board.inviteCode || '')) return true
    ignorePush = true
    try {
      const sharedTasks = (board.tasks || []).filter((task) => task && task.type !== 'HABIT')
      if (sharedTasks.length) tasksStore.upsertSharedTasks(sharedTasks, board.id)
      // Server revision, not the device's wall clock, determines freshness.
      branchesStore.applyRemoteBoard(board, Number.isSafeInteger(board.revision) ? { force: true } : opts)
      const applied = branchesStore.boards.find(item => item.id === board.id)
      if (applied) state.observedFingerprint = sharedBoardContentFingerprint(boardWirePayload(applied))
      state.appliedRevision = board.revision
      if (!local && state.conflicted) notifyConflict(board.id)
    } finally {
      queueMicrotask(() => { ignorePush = false })
    }
    return true
  }

  function schedulePush(boardId: string) {
    if (ignorePush || !markBoardDirty(boardId)) return
    const state = syncState(boardId)
    if (state.retryTimer) return
    if (state.pushTimer) clearTimeout(state.pushTimer)
    state.pushTimer = setTimeout(() => {
      state.pushTimer = null
      void pushSharedBoard(boardId)
    }, PUSH_DEBOUNCE_MS)
  }

  function flushPush(boardId: string) {
    // All mutations for the same board are serialized/coalesced, including
    // tasksStore notifications, so a drag or burst does not flood the API.
    schedulePush(boardId)
  }

  function drainDirtyBoards() {
    if (!canUseSharedBoards()) return
    for (const [boardId, state] of boardSyncStates) {
      if (state.dirty && !state.conflicted && !state.inFlight && !state.pushTimer && !state.retryTimer) {
        void pushSharedBoard(boardId)
      }
    }
  }

  function notifyAccessClosed(name: string) {
    push({
      type: 'warning',
      category: 'user',
      title: 'Доступ закрыт',
      message: `Вам закрыли доступ к доске "${name}"`,
      detail: 'Доска больше не показывается в панели общего доступа.',
      important: true,
      toast: true,
    })
  }

  function unshareLocalBoard(boardId: string) {
    branchesStore.updateBoard(boardId, {
      shared: false,
      inviteCode: '',
      role: null,
    })
  }

  function dropSharedMemberBoard(boardId: string, name: string, silent = false) {
    const local = branchesStore.boards.find((board) => board.id === boardId)
    if (!local || local.role === 'owner') return
    const state = boardSyncStates.get(boardId)
    if (state?.pushTimer) clearTimeout(state.pushTimer)
    if (state?.retryTimer) clearTimeout(state.retryTimer)
    boardSyncStates.delete(boardId)
    clearRevokedDrafts(boardId)
    const removed = branchesStore.deleteBoard(boardId)
    if (!removed && branchesStore.boards.some((board) => board.id === boardId)) {
      branchesStore.resetBoards()
    }
    seenMemberBoardIds.delete(boardId)
    sharedSummaries.value = sharedSummaries.value.filter((item) => item.id !== boardId)
    presenceUsers.value = []
    if (!silent) notifyAccessClosed(name || local.name || 'Доска')
  }

  function applyClosedShare(boardId: string) {
    const board = branchesStore.boards.find((item) => item.id === boardId)
    sharedSummaries.value = sharedSummaries.value.filter((item) => item.id !== boardId)
    seenMemberBoardIds.delete(boardId)
    presenceUsers.value = []
    if (!board) return
    if (board.role !== 'owner') {
      dropSharedMemberBoard(boardId, board.name, true)
      return
    }
    const state = boardSyncStates.get(boardId)
    if (state?.pushTimer) clearTimeout(state.pushTimer)
    if (state?.retryTimer) clearTimeout(state.retryTimer)
    boardSyncStates.delete(boardId)
    clearDraft(boardId)
    unshareLocalBoard(boardId)
  }

  function reconcileLocalSharedBoards(list: SharedBoardSummary[], knownBoardIds: ReadonlySet<string>) {
    const remoteIds = new Set(list.map((board) => board.id))
    for (const board of [...branchesStore.boards]) {
      if (!board.shared || !knownBoardIds.has(board.id)) continue
      if (remoteIds.has(board.id)) continue
      if (board.role !== 'owner') dropSharedMemberBoard(board.id, board.name)
      else applyClosedShare(board.id)
    }
  }

  function upsertPresenceCursor(user: {
    userId: string
    name?: string
    avatar?: string
    accentColor?: string
    x: number
    y: number
  }) {
    const selfId = String(authStore.currentUser?.id || '')
    if (!user.userId || user.userId === selfId) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared) {
      presenceUsers.value = []
      return
    }
    const next = presenceUsers.value.filter((item) => item.userId !== user.userId)
    next.push({
      userId: user.userId,
      name: user.name || 'Участник',
      avatar: user.avatar || '',
      accentColor: user.accentColor || '',
      lastSeen: new Date().toISOString(),
      cursorX: user.x,
      cursorY: user.y,
    })
    presenceUsers.value = next
  }

  function clearPresence() {
    presenceUsers.value = []
    latestCursor = null
  }

  function notifyPendingBoardInvites(list: SharedBoardSummary[]) {
    const pendingIds = new Set(list.map((board) => board.id))

    for (const notice of [...notificationHistory.value]) {
      if (notice.actionKind !== 'open-board' || !notice.actionId) continue
      if (!pendingIds.has(notice.actionId)) {
        removeHistoryItem(notice.id)
        seenMemberBoardIds.delete(notice.actionId)
      }
    }

    for (const board of list) {
      if (seenMemberBoardIds.has(board.id)) continue
      const alreadyInInbox = notificationHistory.value.some(
        (item) => item.actionKind === 'open-board' && item.actionId === board.id
      )
      const local = branchesStore.boards.find((item) => item.id === board.id)
      seenMemberBoardIds.add(board.id)
      if (alreadyInInbox || local) continue

      const owner = board.ownerName || 'Друг'
      const name = board.name || 'Доска'
      push({
        type: 'info',
        category: 'user',
        title: 'Приглашение на доску',
        message: `${owner} пригласил вас на доску "${name}"`,
        detail: 'Нажмите «Открыть», чтобы принять приглашение и добавить доску.',
        important: true,
        toast: true,
        actionKind: 'open-board',
        actionId: board.id,
        actionLabel: 'Принять и открыть',
        action: {
          label: 'Принять и открыть',
          handler: () => {
            void acceptBoardInvite(board.id).then((ok) => {
              if (ok) uiStore.setActiveNav('board')
            })
          },
        },
      })
    }
  }

  async function refreshSharedSummaries() {
    if (!canUseSharedBoards()) return sharedSummaries.value
    const owner = currentOwner()
    const epoch = syncEpoch
    const request = ++summariesRequest
    const knownBoardIds = new Set(sharedBoards().map(board => board.id))
    try {
      const list = await backendFetch<BoardsListResponse>(owner, getBackendUrl('/api/boards'), {
        ...getBackendFetchOptions(),
      })
      let invites: SharedBoardSummary[] = []
      try {
        const inviteData = await backendFetch<BoardInvitesResponse>(owner,
          getBackendUrl('/api/boards/invites'),
          { ...getBackendFetchOptions() }
        )
        invites = inviteData.invites || []
      } catch (error) {
        if (isSharedAccountMismatch(error) || !stillCurrent(owner, epoch)) return sharedSummaries.value
        invites = []
      }
      if (!stillCurrent(owner, epoch) || request !== summariesRequest) return sharedSummaries.value
      if (!Array.isArray(list.boards)) return sharedSummaries.value
      sharedSummaries.value = list.boards.map((board) => ({
        id: board.id,
        name: board.name || 'Доска',
        icon: board.icon || 'folder-kanban',
        markerColor: board.markerColor || '#d6d6d6',
        inviteCode: board.inviteCode,
        updatedAt: board.updatedAt || '',
        revision: Number.isInteger(board.revision) ? board.revision : 0,
        role:
          board.role === 'owner'
            ? 'owner'
            : board.role === 'viewer'
              ? 'viewer'
              : board.role === 'copy'
                ? 'copy'
                : board.role === 'editor'
                  ? 'editor'
                  : 'editor',
        ownerId: board.ownerId || '',
        ownerName: board.ownerName || '',
      }))
      reconcileLocalSharedBoards(sharedSummaries.value, knownBoardIds)
      notifyPendingBoardInvites(invites)
      return sharedSummaries.value
    } catch {
      return sharedSummaries.value
    }
  }

  async function acceptBoardInvite(boardId: string) {
    if (!canUseSharedBoards()) return false
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const data = await backendFetch<BoardResponse>(owner,
        getBackendUrl(`/api/boards/invites/${boardId}`),
        { method: 'POST', ...getBackendFetchOptions() }
      )
      if (!stillCurrent(owner, epoch)) return false
      const existing = branchesStore.boards.find((board) => board.id === boardId)
      if (existing) {
        const applied = applyRemoteQuietly(data.board)
        if (!applied && !existing.shared) {
          seenMemberBoardIds.delete(boardId)
          await refreshSharedSummaries()
          if (!stillCurrent(owner, epoch)) return false
          success('Приглашение принято. Локальный план сохранён до сверки общей доски.')
          return true
        }
      } else if (!branchesStore.upsertSharedBoard(data.board)) {
        warning('Не больше 5 досок - удалите одну, чтобы открыть общую')
        return false
      }
      branchesStore.setActiveBoard(boardId)
      seenMemberBoardIds.delete(boardId)
      await refreshSharedSummaries()
      if (!stillCurrent(owner, epoch)) return false
      success(`Вы присоединились к доске "${data.board.name}"`)
      return true
    } catch {
      notifyError('Не удалось принять приглашение')
      return false
    }
  }

  async function declineBoardInvite(boardId: string) {
    if (!canUseSharedBoards()) return false
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      await backendFetch(owner, getBackendUrl(`/api/boards/invites/${boardId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      if (!stillCurrent(owner, epoch)) return false
      seenMemberBoardIds.delete(boardId)
      await refreshSharedSummaries()
      return stillCurrent(owner, epoch)
    } catch {
      notifyError('Не удалось отклонить приглашение')
      return false
    }
  }

  async function openSharedBoard(boardId: string) {
    if (!canUseSharedBoards()) {
      notifyError('Войдите в аккаунт')
      return false
    }
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const data = await backendFetch<BoardResponse>(owner,
        getBackendUrl(`/api/boards/${boardId}`),
        { ...getBackendFetchOptions() }
      )
      if (!stillCurrent(owner, epoch)) return false
      const local = branchesStore.boards.find((board) => board.id === data.board.id)
      if (!local && !branchesStore.canAddBoard()) {
        warning('Не больше 5 досок - удалите одну, чтобы открыть общую')
        return false
      }
      const applied = applyRemoteQuietly(data.board)
      if (!applied && local && !local.shared) return false
      branchesStore.setActiveBoard(data.board.id)
      const state = syncState(boardId)
      if (state.conflicted) {
        state.failureNotified = false
        notifyConflict(boardId)
      }
      return true
    } catch (error) {
      if (!stillCurrent(owner, epoch)) return false
      const status = (error as { statusCode?: number }).statusCode
      const local = branchesStore.boards.find((board) => board.id === boardId)
      if (status === 403 || status === 404) {
        if (local?.role === 'editor' || local?.role === 'viewer' || local?.role === 'copy') {
          dropSharedMemberBoard(boardId, local.name)
          return false
        }
        if (local?.shared) applyClosedShare(boardId)
      }
      notifyError('Не удалось открыть доску')
      return false
    }
  }

  async function shareBoard(boardId: string, opts?: { silent?: boolean }) {
    if (!canUseSharedBoards()) {
      notifyError('Войдите в аккаунт, чтобы делиться доской')
      return null
    }
    branchesStore.flushActiveBoard()
    const board = branchesStore.boards.find((item) => item.id === boardId)
    if (!board) return null

    const owner = currentOwner()
    const epoch = syncEpoch
    const requested = JSON.parse(JSON.stringify(boardWirePayload(board))) as ReturnType<typeof boardWirePayload>
    try {
      const data = await backendFetch<BoardResponse>(owner, getBackendUrl('/api/boards'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: {
          board: requested,
        },
      })
      if (!stillCurrent(owner, epoch)) return null
      if (sharedBoardContentFingerprint(data.board) !== sharedBoardContentFingerprint(requested)) {
        // The server can have advanced since a create retry. Don't adopt a
        // new revision on top of a different local graph.
        warning('Общая доска уже изменилась. Откройте актуальную версию из общего доступа.')
        return null
      }
      branchesStore.updateBoard(boardId, {
        shared: true,
        inviteCode: data.board.inviteCode,
        role: 'owner',
        updatedAt: data.board.updatedAt,
        revision: data.board.revision,
      })
      const state = syncState(boardId)
      state.observedFingerprint = sharedBoardContentFingerprint(requested)
      state.appliedRevision = data.board.revision
      schedulePush(boardId)
      if (!opts?.silent) success('Доска на сервере. Скопируйте код приглашения')
      return data.board
    } catch {
      notifyError('Не удалось открыть доступ к доске')
      return null
    }
  }

  async function joinBoard(code: string) {
    if (!canUseSharedBoards()) {
      notifyError('Войдите в аккаунт, чтобы присоединиться')
      return null
    }
    if (!branchesStore.canAddBoard()) {
      warning('Не больше 5 досок')
      return null
    }
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const data = await backendFetch<BoardResponse>(owner, getBackendUrl('/api/boards/join'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: { code },
      })
      if (!stillCurrent(owner, epoch)) return null
      const existing = branchesStore.boards.find((board) => board.id === data.board.id)
      if (existing) {
        const applied = applyRemoteQuietly(data.board)
        if (!applied && !existing.shared) {
          success('Доступ получен. Локальный план сохранён до сверки общей доски.')
          return data.board
        }
        branchesStore.setActiveBoard(data.board.id)
      } else {
        const added = branchesStore.upsertSharedBoard(data.board)
        if (!added) {
          warning('Не больше 5 досок')
          return null
        }
        branchesStore.setActiveBoard(data.board.id)
      }
      success(`Вы на доске "${data.board.name}"`)
      return data.board
    } catch {
      notifyError('Код не найден или сервер недоступен')
      return null
    }
  }

  async function pushSharedBoard(boardId: string) {
    if (!canUseSharedBoards() || ignorePush || (started && syncOwner !== currentOwner())) return
    // Public callers can request a push before the store subscription runs.
    markBoardDirty(boardId)
    const state = syncState(boardId)
    if (!state.dirty || state.conflicted || state.nextRetryAt > Date.now()) return
    const owner = currentOwner()
    const epoch = syncEpoch
    if (state.inFlight) {
      state.queued = true
      return
    }
    const board = branchesStore.boards.find((item) => item.id === boardId && item.shared)
    if (!board) return
    
    if (board.role !== 'owner' && board.role !== 'editor' && board.role !== 'member') return

    state.inFlight = true
    state.queued = false
    const generation = state.generation
    try {
      if (!state.pendingPacket) {
        if (board.id === branchesStore.activeBoardId) {
          ignorePush = true
          try { branchesStore.flushActiveBoard({ touch: true }) }
          finally { ignorePush = false }
        }
        state.pendingPacket = JSON.parse(JSON.stringify(boardWirePayload(board))) as SharedBoardPacket
        state.observedFingerprint = sharedBoardContentFingerprint(state.pendingPacket)
        // Persist the immutable packet before networking. A lost reply can
        // then be retried exactly even after a reload; later edits remain in
        // the separate current board snapshot of this tab's journal.
        persistDraft(boardId, state, owner)
      }
      const sent = state.pendingPacket
      const sentFingerprint = sharedBoardContentFingerprint(sent)
      const response = await backendFetch<BoardResponse>(owner, getBackendUrl(`/api/boards/${board.id}`), {
        method: 'PUT',
        ...getBackendFetchOptions(),
        retry: 0,
        body: { board: sent },
      })
      if (!stillCurrent(owner, epoch) || boardSyncStates.get(boardId) !== state) return
      // Guard against unexpected server revision jumps (an older service
      // might SELECT another writer's result after this successful PUT).
      if (!Number.isSafeInteger(sent.revision) || response.board.revision !== sent.revision! + 1 ||
          sharedBoardContentFingerprint(response.board) !== sentFingerprint) {
        state.dirty = true
        state.conflicted = true
        state.failureNotified = false
        persistDraft(boardId, state, owner)
        notifyConflict(boardId)
        return
      }
      ignorePush = true
      try {
        branchesStore.updateBoard(boardId, {
          updatedAt: response.board.updatedAt,
          revision: response.board.revision,
        })
      } finally {
        ignorePush = false
      }
      state.failureRetries = 0
      state.failureNotified = false
      state.nextRetryAt = 0
      state.appliedRevision = response.board.revision
      state.pendingPacket = null
      // An edit may have occurred after the ambiguous original packet was
      // sent (before a retry), not just during this latest HTTP request.
      // Compare current content against the exact acknowledged body.
      markBoardDirty(boardId)
      const current = branchesStore.boards.find(item => item.id === boardId && item.shared)
      if (current && sharedBoardContentFingerprint(boardWirePayload(current)) === sentFingerprint) {
        state.dirty = false
        state.conflicted = false
        clearDraft(boardId, owner)
      } else {
        state.dirty = true
        state.queued = !state.conflicted
        persistDraft(boardId, state, owner)
      }
    } catch (error) {
      if (!stillCurrent(owner, epoch) || boardSyncStates.get(boardId) !== state) return
      const err = error as {
        statusCode?: number
        data?: { data?: { board?: BoardDoc }; board?: BoardDoc }
      }
      const status = Number(err.statusCode || (err as { status?: number }).status || 0)
      if (sharedBoardWriteConflict(status)) {
        // Do not advance to the other writer's revision while retaining
        // our stale full snapshot: the retry would erase their changes.
        state.conflicted = true
        state.dirty = true
        state.queued = false
        state.failureNotified = false
        persistDraft(boardId, state, owner)
        notifyConflict(boardId)
      } else {
        state.dirty = true
        const durable = persistDraft(boardId, state, owner)
        state.failureRetries += 1
        const status = Number(
          err.statusCode ||
            (err as { status?: number }).status ||
            (err.data as { statusCode?: number } | undefined)?.statusCode ||
            0
        )
        const retryDelay = Math.min(30_000, 1_000 * 2 ** Math.min(state.failureRetries - 1, 5))
        state.nextRetryAt = Date.now() + retryDelay
        browserLog.error('shared-sync', 'Shared board save failed', {
          boardId,
          status,
          retry: state.failureRetries,
          retryDelay,
        })
        if ([400, 401, 402, 403, 404, 413, 422].includes(status)) {
          notifyError(
            status === 401
              ? 'Сессия закончилась. Войдите снова, чтобы сохранить доску.'
              : status === 403 || status === 404
                ? 'У вас больше нет доступа к этой общей доске.'
                : durable ? 'Сервер отклонил изменения общей доски. Локальная копия сохранена.' : 'Сервер отклонил изменения. Не закрывайте страницу: локальное хранилище недоступно.'
          )
          state.failureNotified = true
          // Authentication/access failures are not transient.
          state.conflicted = true
          persistDraft(boardId, state, owner)
        } else if (state.failureRetries >= 3 && !state.failureNotified) {
          notifyError(
            durable ? 'Не удалось сохранить данные общей доски. Изменения сохранены локально и будут отправлены после восстановления связи.' : 'Не удалось сохранить общую доску. Не закрывайте страницу: локальное хранилище недоступно.'
          )
          state.failureNotified = true
        }
        if (!state.conflicted && !state.retryTimer) {
          state.retryTimer = setTimeout(() => {
            state.retryTimer = null
            state.nextRetryAt = 0
            if (stillCurrent(owner, epoch)) void pushSharedBoard(boardId)
          }, retryDelay)
        }
      }
    } finally {
      state.inFlight = false
      if (stillCurrent(owner, epoch) && !state.conflicted &&
          (state.queued || (state.dirty && state.generation !== generation))) {
        state.queued = false
        void pushSharedBoard(boardId)
      }
    }
  }

  async function pullSharedBoards() {
    if (!canUseSharedBoards() || pulling) return
    pulling = true
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const list = await refreshSharedSummaries()
      for (const summary of list) {
        if (!stillCurrent(owner, epoch)) return
        const local = branchesStore.boards.find((board) => board.id === summary.id)
        const localTime = Date.parse(local?.updatedAt || '')
        const remoteTime = Date.parse(summary.updatedAt || '')
        const graphLooksFresh =
          local && (Number.isSafeInteger(local.revision)
            ? local.revision! >= summary.revision && local.role === summary.role
            : Number.isFinite(localTime) && Number.isFinite(remoteTime) && localTime >= remoteTime)
        
        
        const isActiveShared =
          Boolean(local?.shared) && local?.id === branchesStore.activeBoardId
        if (graphLooksFresh && !isActiveShared) {
          continue
        }
        const data = await backendFetch<BoardResponse>(owner,
          getBackendUrl(`/api/boards/${summary.id}`),
          { ...getBackendFetchOptions() }
        )
        if (!stillCurrent(owner, epoch)) return
        if (!local && !branchesStore.canAddBoard()) continue
        applyRemoteQuietly(data.board, isActiveShared ? { force: false } : undefined)
      }
      drainDirtyBoards()
    } catch {
      // The next sync interval retries summaries after a transient network failure.
    } finally {
      if (stillCurrent(owner, epoch)) pulling = false
    }
  }

  async function pullActiveSharedBoard() {
    if (!canUseSharedBoards() || pullActiveBusy) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared) {
      presenceUsers.value = []
      disconnectLive()
      return
    }

    pullActiveBusy = true
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const data = await backendFetch<BoardResponse>(owner,
        getBackendUrl(`/api/boards/${active.id}`),
        { ...getBackendFetchOptions() }
      )
      
      
      if (!stillCurrent(owner, epoch) || branchesStore.activeBoardId !== active.id) return
      applyRemoteQuietly(data.board, { force: true })
      await heartbeatPresence(active.id)
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (stillCurrent(owner, epoch) && (status === 403 || status === 404)) {
        applyClosedShare(active.id)
      }
    } finally {
      if (stillCurrent(owner, epoch)) pullActiveBusy = false
    }
  }

  async function stopSharing(boardId: string) {
    if (!canUseSharedBoards()) return false
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      await backendFetch(owner, getBackendUrl(`/api/boards/${boardId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      if (!stillCurrent(owner, epoch)) return false
      applyClosedShare(boardId)
      return true
    } catch (error) {
      if (!stillCurrent(owner, epoch)) return false
      const status = (error as { statusCode?: number }).statusCode
      if (status === 403 || status === 404) {
        applyClosedShare(boardId)
        return true
      }
      notifyError('Не удалось закрыть общий доступ')
      return false
    }
  }

  async function inviteFriendToBoard(boardId: string, userId: string, owner: string) {
    const epoch = syncEpoch
    if (!canUseSharedBoards() || owner !== currentOwner()) throw new Error('Shared account unavailable')
    const result = await backendFetch<{ board?: { name?: string } }>(owner,
      getBackendUrl(`/api/boards/${boardId}/invite-friend`),
      { method: 'POST', ...getBackendFetchOptions(), body: { userId } })
    if (!stillCurrent(owner, epoch)) throw new Error('Shared account changed')
    return result
  }

  async function listMembers(boardId: string): Promise<SharedBoardMember[]> {
    if (!canUseSharedBoards()) return [] as SharedBoardMember[]
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const data = await backendFetch<MembersResponse>(owner,
        getBackendUrl(`/api/boards/${boardId}/members`),
        { ...getBackendFetchOptions() }
      )
      if (!stillCurrent(owner, epoch)) return []
      return (data.members || []).map((member) => ({
        userId: member.userId,
        role:
          member.role === 'owner'
            ? 'owner'
            : member.role === 'viewer'
              ? 'viewer'
              : member.role === 'copy'
                ? 'copy'
                : 'editor',
        name: member.name || 'Пользователь',
        avatar: member.avatar || '',
        joinedAt: member.joinedAt || '',
      }))
    } catch {
      notifyError('Не удалось загрузить участников')
      return []
    }
  }

  async function removeMember(boardId: string, userId: string) {
    if (!canUseSharedBoards()) return false
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      await backendFetch(owner, getBackendUrl(`/api/boards/${boardId}/members/${userId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      if (!stillCurrent(owner, epoch)) return false
      success('Доступ закрыт')
      return true
    } catch {
      notifyError('Не удалось закрыть доступ этому человеку')
      return false
    }
  }

  async function updateMemberRole(
    boardId: string,
    userId: string,
    role: 'editor' | 'viewer' | 'copy'
  ) {
    if (!canUseSharedBoards()) return false
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      await backendFetch(owner, getBackendUrl(`/api/boards/${boardId}/members/${userId}`), {
        method: 'PATCH',
        ...getBackendFetchOptions(),
        body: { role },
      })
      if (!stillCurrent(owner, epoch)) return false
      success('Права участника обновлены')
      return true
    } catch {
      notifyError('Не удалось изменить права участника')
      return false
    }
  }

  async function heartbeatPresence(boardId: string, cursor?: { x: number; y: number } | null) {
    if (!canUseSharedBoards()) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared || active.id !== boardId) {
      clearPresence()
      return
    }
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const settingsStore = useSettingsStore()
      const body: Record<string, unknown> = {
        accentColor: settingsStore.accentColor || '',
      }
      if (cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)) {
        body.cursorX = cursor.x
        body.cursorY = cursor.y
      } else if (latestCursor) {
        body.cursorX = latestCursor.x
        body.cursorY = latestCursor.y
      }
      const data = await backendFetch<PresenceResponse>(owner,
        getBackendUrl(`/api/boards/${boardId}/presence`),
        {
          method: 'POST',
          ...getBackendFetchOptions(),
          body,
        }
      )
      if (!stillCurrent(owner, epoch) || branchesStore.activeBoardId !== boardId) return
      const selfId = String(authStore.currentUser?.id || '')
      const cutoff = Date.now() - 12_000
      const fetched = (data.presence || [])
        .filter((user) => user.userId && user.userId !== selfId)
        .filter((user) => {
          const seen = Date.parse(user.lastSeen || '')
          return Number.isFinite(seen) && seen >= cutoff
        })
        .map((user) => ({
          userId: user.userId,
          name: user.name || 'Участник',
          avatar: user.avatar || '',
          accentColor: user.accentColor || '',
          lastSeen: user.lastSeen || '',
          cursorX: typeof user.cursorX === 'number' ? user.cursorX : null,
          cursorY: typeof user.cursorY === 'number' ? user.cursorY : null,
        }))
      if (sseActive) {
        // The heartbeat also expires disconnected SSE cursors; retain only
        // the newer positions for members who are still present.
        presenceUsers.value = fetched.map(user => {
          const live = presenceUsers.value.find(item => item.userId === user.userId)
          return live && Date.parse(live.lastSeen) > Date.parse(user.lastSeen) ? live : user
        })
      } else {
        presenceUsers.value = fetched
      }
    } catch {
      // The next presence heartbeat refreshes this list after a transient failure.
    }
  }

  async function leavePresence(boardId: string) {
    if (!boardId || !canUseSharedBoards()) return
    const owner = currentOwner()
    try {
      await backendFetch(owner, getBackendUrl(`/api/boards/${boardId}/presence`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
    } catch {
      // Presence expires on the server, so leaving must not block local navigation.
    }
  }

  async function sendCursor(owner: string, boardId: string, point: { x: number; y: number }) {
    try {
      const settingsStore = useSettingsStore()
      await backendFetch(owner, getBackendUrl(`/api/boards/${boardId}/cursor`), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: {
          x: point.x,
          y: point.y,
          accentColor: settingsStore.accentColor || '',
        },
      })
    } catch {
      // The scheduled heartbeat still republishes latestCursor, without
      // turning cursor failures into an unbounded presence request storm.
    }
  }

  function reportCursor(point: { x: number; y: number }) {
    if (!canUseSharedBoards()) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared) {
      clearPresence()
      return
    }
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return
    latestCursor = { x: point.x, y: point.y }
    if (cursorTimer) return
    const owner = currentOwner()
    const epoch = syncEpoch
    cursorTimer = setTimeout(() => {
      cursorTimer = null
      if (!canUseSharedBoards() || !stillCurrent(owner, epoch)) return
      const board = branchesStore.getActiveBoard()
      if (!board?.shared || board.id !== active.id || !latestCursor) return
      void sendCursor(owner, board.id, latestCursor)
    }, CURSOR_SEND_MS)
  }

  function handleLiveMessage(boardId: string, eventName: string, payload: unknown) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return
    const data = payload as Record<string, unknown>
    const active = branchesStore.getActiveBoard()
    if (!active?.shared || active.id !== boardId) return

    if (eventName === 'cursor') {
      const x = Number(data.x)
      const y = Number(data.y)
      if (!Number.isFinite(x) || !Number.isFinite(y)) return
      upsertPresenceCursor({
        userId: String(data.userId || ''),
        name: String(data.name || ''),
        avatar: String(data.avatar || ''),
        accentColor: String(data.accentColor || ''),
        x,
        y,
      })
      return
    }
    if (eventName === 'board') {
      const board = data.board as BoardDoc | undefined
      if (board?.id === boardId) applyRemoteQuietly(board, { force: true })
      return
    }
    if (eventName === 'revoked' || eventName === 'closed') {
      const targetUser = String(data.userId || '')
      const selfId = String(authStore.currentUser?.id || '')
      if (eventName === 'revoked' && targetUser && targetUser !== selfId) return
      if (active.role && active.role !== 'owner') dropSharedMemberBoard(boardId, String(data.boardName || active.name))
      else applyClosedShare(boardId)
      disconnectLive()
      return
    }
    if (eventName === 'role_changed') {
      const targetUser = String(data.userId || '')
      const selfId = String(authStore.currentUser?.id || '')
      if (targetUser !== selfId) return
      const role = data.role
      if (role !== 'editor' && role !== 'viewer' && role !== 'copy') return
      const local = branchesStore.boards.find((item) => item.id === boardId)
      if (local) branchesStore.updateBoard(boardId, { role, inviteCode: '' })
      sharedSummaries.value = sharedSummaries.value.map((item) =>
        item.id === boardId ? { ...item, role } : item
      )
      if (role !== 'editor') {
        warning('Ваши права на доске изменились: редактирование отключено')
      }
    }
  }

  function disconnectLive() {
    if (sseReconnectTimer) {
      clearTimeout(sseReconnectTimer)
      sseReconnectTimer = null
    }
    reconnectBoardId = ''
    if (liveSource) {
      liveSource.close()
      liveSource = null
    }
    liveBoardId = ''
    sseActive = false
  }

  function scheduleLiveReconnect(boardId: string) {
    if (sseReconnectTimer) return
    reconnectBoardId = boardId
    sseReconnectTimer = setTimeout(() => {
      sseReconnectTimer = null
      reconnectBoardId = ''
      if (!canUseSharedBoards()) return
      const active = branchesStore.getActiveBoard()
      if (!active?.shared || active.id !== boardId) return
      connectLive(boardId)
    }, SSE_RECONNECT_MS)
  }

  function connectLive(boardId: string) {
    if (!import.meta.client || !canUseSharedBoards()) return
    if ((liveBoardId === boardId && liveSource) || (sseReconnectTimer && reconnectBoardId === boardId)) return
    disconnectLive()
    liveBoardId = boardId
    const owner = currentOwner()
    const epoch = syncEpoch
    try {
      const source = new EventSource(getBackendUrl(`/api/boards/${boardId}/live?${SHARED_EXPECTED_ACCOUNT_QUERY}=${encodeURIComponent(owner)}`))
      liveSource = source
      const onEvent = (event: MessageEvent) => {
        if (liveSource !== source || !stillCurrent(owner, epoch)) { handleWorkspaceOwnerChange(); return }
        sseActive = true
        ensureLivePollMode('live')
        let payload: unknown
        try {
          payload = JSON.parse(String(event.data || '{}'))
        } catch {
          payload = {}
        }
        handleLiveMessage(boardId, event.type, payload)
      }
      source.addEventListener('hello', () => {
        if (liveSource !== source || !stillCurrent(owner, epoch)) { handleWorkspaceOwnerChange(); return }
        sseActive = true
        ensureLivePollMode('live')
      })
      source.addEventListener('cursor', onEvent)
      source.addEventListener('board', onEvent)
      source.addEventListener('revoked', onEvent)
      source.addEventListener('closed', onEvent)
      source.addEventListener('role_changed', onEvent)
      source.onerror = () => {
        if (liveSource !== source || !stillCurrent(owner, epoch)) { handleWorkspaceOwnerChange(); return }
        sseActive = false
        if (liveSource === source) {
          source.close()
          liveSource = null
          liveBoardId = ''
        }
        ensureLivePollMode('fallback')
        scheduleLiveReconnect(boardId)
      }
    } catch {
      sseActive = false
      ensureLivePollMode('fallback')
      scheduleLiveReconnect(boardId)
    }
  }

  function ensureLivePollMode(mode: 'live' | 'fallback') {
    if (livePollMode === mode && livePollTimer) return
    livePollMode = mode
    if (livePollTimer) {
      clearInterval(livePollTimer)
      livePollTimer = null
    }
    const interval = mode === 'fallback' ? LIVE_POLL_FALLBACK_MS : LIVE_POLL_MS
    livePollTimer = setInterval(() => {
      handleWorkspaceOwnerChange()
      if (!canUseSharedBoards()) return
      const active = branchesStore.getActiveBoard()
      if (!active?.shared) {
        disconnectLive()
        presenceUsers.value = []
        return
      }
      if (!liveSource && !sseReconnectTimer) connectLive(active.id)
      
      void pullActiveSharedBoard()
    }, interval)
  }

  function restartLiveLoop() {
    livePollMode = null
    if (livePollTimer) {
      clearInterval(livePollTimer)
      livePollTimer = null
    }
    ensureLivePollMode(sseActive ? 'live' : 'fallback')
    const active = branchesStore.getActiveBoard()
    if (active?.shared) connectLive(active.id)
  }

  function startLiveLoop() {
    if (livePollTimer) return
    restartLiveLoop()
  }

  function stopLiveLoop() {
    if (livePollTimer) {
      clearInterval(livePollTimer)
      livePollTimer = null
    }
    livePollMode = null
    disconnectLive()
  }

  function observeSharedEdits() {
    if (ignorePush || syncOwner !== currentOwner()) return
    for (const board of sharedBoards()) schedulePush(board.id)
  }

  function handleOnline() {
    handleWorkspaceOwnerChange()
    if (!started || syncOwner !== currentOwner() || !canUseSharedBoards()) return
    restartLiveLoop()
    void pullSharedBoards()
    drainDirtyBoards()
  }

  function handleOffline() {
    stopLiveLoop()
  }

  function start() {
    if (!canTrackSharedBoards() || !currentOwner()) return
    if (replacementPauses > 0) { resumeAfterReplacement = true; return }
    if (started && syncOwner === currentOwner()) return
    if (started) stop()
    started = true
    syncOwner = currentOwner()
    syncEpoch += 1
    for (const board of sharedBoards()) {
      const state = syncState(board.id)
      if (state.conflicted) notifyConflict(board.id)
    }
    void pullSharedBoards()
    if (navigator.onLine) startLiveLoop()
    listPollTimer = setInterval(() => {
      handleWorkspaceOwnerChange()
      if (!canTrackSharedBoards()) return
      void pullSharedBoards()
      drainDirtyBoards()
    }, LIST_POLL_MS)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener('storage', handleWorkspaceOwnerChange)

    unsubscribers.push(
      branchesStore.$subscribe(() => {
        if (syncOwner !== currentOwner()) return
        observeSharedEdits()
        const active = branchesStore.getActiveBoard()
        if (active?.shared && canUseSharedBoards()) {
          if (liveBoardId && liveBoardId !== active.id) {
            void leavePresence(liveBoardId)
            clearPresence()
          }
          connectLive(active.id)
        } else {
          if (liveBoardId) void leavePresence(liveBoardId)
          clearPresence()
          disconnectLive()
        }
      })
    )
    unsubscribers.push(tasksStore.$subscribe(observeSharedEdits))
    drainDirtyBoards()
  }

  function pauseForWorkspaceReplacement() {
    if (started && syncOwner === currentOwner()) {
      // Pinia subscriptions may still be queued. Capture actual current
      // shared graphs before any personal hydration/reset can replace them.
      for (const board of sharedBoards()) {
        markBoardDirty(board.id)
        const state = syncState(board.id)
        if (state.dirty && !persistDraft(board.id, state)) {
          throw new Error('Shared board draft could not be preserved before workspace replacement')
        }
      }
    }
    resumeAfterReplacement ||= started
    replacementPauses += 1
    if (started) stop()
    let released = false
    return () => {
      if (released) return
      released = true
      replacementPauses -= 1
      if (replacementPauses === 0 && resumeAfterReplacement) {
        resumeAfterReplacement = false
        // start() reads the current owner; a stale callback cannot restore
        // the prior account's synchronization state.
        start()
      }
    }
  }

  function stop() {
    if (!started) {
      if (replacementPauses > 0) resumeAfterReplacement = false
      return
    }
    started = false
    syncEpoch += 1
    syncOwner = ''
    pulling = false
    pullActiveBusy = false
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
    window.removeEventListener('storage', handleWorkspaceOwnerChange)
    if (listPollTimer) {
      clearInterval(listPollTimer)
      listPollTimer = null
    }
    stopLiveLoop()
    if (cursorTimer) {
      clearTimeout(cursorTimer)
      cursorTimer = null
    }
    latestCursor = null
    presenceUsers.value = []
    sharedSummaries.value = []
    seenMemberBoardIds.clear()
    for (const state of boardSyncStates.values()) {
      if (state.retryTimer) clearTimeout(state.retryTimer)
      if (state.pushTimer) clearTimeout(state.pushTimer)
    }
    boardSyncStates.clear()
    unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe())
  }

  return {
    canUseSharedBoards,
    canTrackSharedBoards,
    shareBoard,
    joinBoard,
    stopSharing,
    listMembers,
    inviteFriendToBoard,
    removeMember,
    updateMemberRole,
    pushSharedBoard,
    flushPush,
    schedulePush,
    pullSharedBoards,
    pullActiveSharedBoard,
    refreshSharedSummaries,
    openSharedBoard,
    acceptBoardInvite,
    declineBoardInvite,
    heartbeatPresence,
    leavePresence,
    reportCursor,
    presenceUsers,
    sharedSummaries,
    sharedBoards,
    pauseForWorkspaceReplacement,
    start,
    stop,
  }
}
