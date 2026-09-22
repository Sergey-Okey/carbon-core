import type { BoardDoc } from '~/types/branch.types'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'
import { browserLog } from '~/utils/browserLog'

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

const LIST_POLL_MS = 8_000
const LIVE_POLL_MS = 750
const LIVE_POLL_FALLBACK_MS = 250
const CURSOR_SEND_MS = 32
const PUSH_DEBOUNCE_MS = 16
const SSE_RECONNECT_MS = 200

type BoardSyncState = {
  dirty: boolean
  generation: number
  inFlight: boolean
  queued: boolean
  conflictRetries: number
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
let pushTimer: ReturnType<typeof setTimeout> | null = null
let cursorTimer: ReturnType<typeof setTimeout> | null = null
let latestCursor: { x: number; y: number } | null = null
const unsubscribers: Array<() => void> = []
let started = false
const seenMemberBoardIds = new Set<string>()
const boardSyncStates = new Map<string, BoardSyncState>()
let liveSource: EventSource | null = null
let liveBoardId = ''
let sseActive = false
let ignorePush = false
let sseReconnectTimer: ReturnType<typeof setTimeout> | null = null
let livePollMode: 'live' | 'fallback' | null = null

export function useSharedBoardSync() {
  const branchesStore = useBranchesStore()
  const tasksStore = useTasksStore()
  const accessStore = useAccessStore()
  const authStore = useAuthStore()
  const uiStore = useUIStore()
  const { warning, success, error: notifyError, push, notificationHistory, removeHistoryItem } =
    useNotification()

  const backendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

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
        lastCompletedAt: task.lastCompletedAt,
        purchaseRewardId: task.purchaseRewardId,
        xpReward: task.xpReward,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        archivedAt: task.archivedAt,
        sharedBoardIds: task.sharedBoardIds,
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

  function canUseSharedBoards() {
    if (!import.meta.client) return false
    if (accessStore.isDemo) return false
    if (!authStore.isAuthenticated || authStore.authMode === 'local') return false
    if (!navigator.onLine) return false
    return true
  }

  function sharedBoards() {
    return branchesStore.boards.filter((board) => board.shared)
  }

  function syncState(boardId: string) {
    let state = boardSyncStates.get(boardId)
    if (!state) {
      state = {
        dirty: false,
        generation: 0,
        inFlight: false,
        queued: false,
        conflictRetries: 0,
        failureRetries: 0,
        failureNotified: false,
        retryTimer: null,
        nextRetryAt: 0,
      }
      boardSyncStates.set(boardId, state)
    }
    return state
  }

  function markBoardDirty(boardId: string) {
    const state = syncState(boardId)
    state.dirty = true
    state.generation += 1
    state.conflictRetries = 0
    state.failureRetries = 0
    state.failureNotified = false
    state.nextRetryAt = 0
    if (state.retryTimer) {
      clearTimeout(state.retryTimer)
      state.retryTimer = null
    }
  }

  function applyRemoteQuietly(board: BoardDoc, opts?: { force?: boolean }) {
    const state = boardSyncStates.get(board.id)
    if (state?.dirty) return false
    ignorePush = true
    try {
      // Tasks first so completed/state changes show even if graph LWW skips.
      // Habits are personal — never apply from a shared board payload.
      const sharedTasks = (board.tasks || []).filter((task) => task && task.type !== 'HABIT')
      if (sharedTasks.length) {
        tasksStore.upsertSharedTasks(sharedTasks, board.id)
      }
      branchesStore.applyRemoteBoard(board, opts)
    } finally {
      queueMicrotask(() => {
        ignorePush = false
      })
    }
    return true
  }

  function schedulePush(boardId: string) {
    if (ignorePush) return
    markBoardDirty(boardId)
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => {
      pushTimer = null
      void pushSharedBoard(boardId)
    }, PUSH_DEBOUNCE_MS)
  }

  function flushPush(boardId: string) {
    if (ignorePush) return
    markBoardDirty(boardId)
    if (pushTimer) {
      clearTimeout(pushTimer)
      pushTimer = null
    }
    void pushSharedBoard(boardId)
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
    if (!local || local.role === 'owner' || !local.role) return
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
    if (board.role === 'editor' || board.role === 'viewer' || board.role === 'copy') {
      dropSharedMemberBoard(boardId, board.name, true)
      return
    }
    unshareLocalBoard(boardId)
  }

  function reconcileLocalSharedBoards(list: SharedBoardSummary[]) {
    // Empty list often means auth/network glitch — do not delete local shared boards.
    if (!list.length) return
    const remoteIds = new Set(list.map((board) => board.id))
    for (const board of [...branchesStore.boards]) {
      if (!board.shared) continue
      if (remoteIds.has(board.id)) continue
      if (board.role === 'owner') {
        unshareLocalBoard(board.id)
      } else if (board.role) {
        dropSharedMemberBoard(board.id, board.name)
      } else {
        unshareLocalBoard(board.id)
      }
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
    if (!canUseSharedBoards()) {
      // Keep local shared boards; only clear remote summary UI.
      sharedSummaries.value = []
      return []
    }
    try {
      const list = await backendFetch<BoardsListResponse>(getBackendUrl('/api/boards'), {
        ...getBackendFetchOptions(),
      })
      let invites: SharedBoardSummary[] = []
      try {
        const inviteData = await backendFetch<BoardInvitesResponse>(
          getBackendUrl('/api/boards/invites'),
          { ...getBackendFetchOptions() }
        )
        invites = inviteData.invites || []
      } catch {
        invites = []
      }
      sharedSummaries.value = (list.boards || []).map((board) => ({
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
      reconcileLocalSharedBoards(sharedSummaries.value)
      notifyPendingBoardInvites(invites)
      return sharedSummaries.value
    } catch {
      return sharedSummaries.value
    }
  }

  async function acceptBoardInvite(boardId: string) {
    if (!canUseSharedBoards()) return false
    try {
      const data = await backendFetch<BoardResponse>(
        getBackendUrl(`/api/boards/invites/${boardId}`),
        { method: 'POST', ...getBackendFetchOptions() }
      )
      const existing = branchesStore.boards.find((board) => board.id === boardId)
      if (existing) {
        applyRemoteQuietly(data.board)
      } else if (!branchesStore.upsertSharedBoard(data.board)) {
        warning('Не больше 5 досок - удалите одну, чтобы открыть общую')
        return false
      }
      branchesStore.setActiveBoard(boardId)
      seenMemberBoardIds.delete(boardId)
      await refreshSharedSummaries()
      success(`Вы присоединились к доске "${data.board.name}"`)
      return true
    } catch {
      notifyError('Не удалось принять приглашение')
      return false
    }
  }

  async function declineBoardInvite(boardId: string) {
    if (!canUseSharedBoards()) return false
    try {
      await backendFetch(getBackendUrl(`/api/boards/invites/${boardId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      seenMemberBoardIds.delete(boardId)
      await refreshSharedSummaries()
      return true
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
    try {
      const data = await backendFetch<BoardResponse>(
        getBackendUrl(`/api/boards/${boardId}`),
        { ...getBackendFetchOptions() }
      )
      const local = branchesStore.boards.find((board) => board.id === data.board.id)
      if (!local && !branchesStore.canAddBoard()) {
        warning('Не больше 5 досок - удалите одну, чтобы открыть общую')
        return false
      }
      applyRemoteQuietly(data.board)
      branchesStore.setActiveBoard(data.board.id)
      return true
    } catch (error) {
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

    try {
      const data = await backendFetch<BoardResponse>(getBackendUrl('/api/boards'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: {
          board: boardWirePayload(board),
        },
      })
      branchesStore.updateBoard(boardId, {
        shared: true,
        inviteCode: data.board.inviteCode,
        role: 'owner',
        updatedAt: data.board.updatedAt,
        revision: data.board.revision,
      })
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
    try {
      const data = await backendFetch<BoardResponse>(getBackendUrl('/api/boards/join'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: { code },
      })
      const existing = branchesStore.boards.find((board) => board.id === data.board.id)
      if (existing) {
        applyRemoteQuietly(data.board)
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
    if (!canUseSharedBoards()) return
    const state = syncState(boardId)
    if (state.nextRetryAt > Date.now()) return
    if (state.inFlight) {
      state.queued = true
      return
    }
    const board = branchesStore.boards.find((item) => item.id === boardId && item.shared)
    if (!board) return
    // Members may edit; viewers (future) must not push.
    if (board.role === 'viewer' || board.role === 'copy') return

    state.inFlight = true
    state.queued = false
    const generation = state.generation
    try {
      if (board.id === branchesStore.activeBoardId) {
        ignorePush = true
        try {
          branchesStore.flushActiveBoard({ touch: true })
        } finally {
          ignorePush = false
        }
      }
      const response = await backendFetch<BoardResponse>(getBackendUrl(`/api/boards/${board.id}`), {
        method: 'PUT',
        ...getBackendFetchOptions(),
        body: {
          board: boardWirePayload(board),
        },
      })
      ignorePush = true
      try {
        branchesStore.updateBoard(boardId, {
          updatedAt: response.board.updatedAt,
          revision: response.board.revision,
        })
      } finally {
        ignorePush = false
      }
      state.conflictRetries = 0
      state.failureRetries = 0
      state.failureNotified = false
      state.nextRetryAt = 0
      if (state.generation === generation) state.dirty = false
    } catch (error) {
      const err = error as {
        statusCode?: number
        data?: { data?: { board?: BoardDoc }; board?: BoardDoc }
      }
      const remoteBoard = err.data?.data?.board || err.data?.board
      if (err.statusCode === 409 && remoteBoard) {
        state.dirty = true
        ignorePush = true
        try {
          branchesStore.updateBoard(boardId, {
            updatedAt: remoteBoard.updatedAt,
            revision: remoteBoard.revision,
          })
        } finally {
          ignorePush = false
        }
        state.conflictRetries += 1
        if (state.conflictRetries <= 3) {
          warning(`Доска "${board.name}" изменилась у другого участника. Повторяю сохранение ваших изменений.`)
          state.generation += 1
        } else {
          warning(`Доска "${board.name}" часто меняется. Ваши изменения останутся локально до следующей попытки.`)
        }
      } else {
        state.dirty = true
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
        if (status === 401 || status === 403 || status === 404) {
          notifyError(
            status === 401
              ? 'Сессия закончилась. Войдите снова, чтобы сохранить доску.'
              : 'У вас больше нет доступа к этой общей доске.'
          )
          state.failureNotified = true
        } else if (state.failureRetries >= 3 && !state.failureNotified) {
          notifyError(
            'Не удалось сохранить данные общей доски. Изменения сохранены локально и будут отправлены после восстановления связи.'
          )
          state.failureNotified = true
        }
        if (!state.retryTimer) {
          state.retryTimer = setTimeout(() => {
            state.retryTimer = null
            state.nextRetryAt = 0
            void pushSharedBoard(boardId)
          }, retryDelay)
        }
      }
    } finally {
      state.inFlight = false
      if (state.queued || (state.dirty && state.generation !== generation)) {
        state.queued = false
        void pushSharedBoard(boardId)
      }
    }
  }

  async function pullSharedBoards() {
    if (!canUseSharedBoards() || pulling) return
    pulling = true
    try {
      const list = await refreshSharedSummaries()
      for (const summary of list) {
        const local = branchesStore.boards.find((board) => board.id === summary.id)
        const localTime = Date.parse(local?.updatedAt || '')
        const remoteTime = Date.parse(summary.updatedAt || '')
        const graphLooksFresh =
          local &&
          Number.isFinite(localTime) &&
          Number.isFinite(remoteTime) &&
          localTime >= remoteTime
        // Active shared board: always refresh so task completions are not stuck
        // behind a newer local layout clock.
        const isActiveShared =
          Boolean(local?.shared) && local?.id === branchesStore.activeBoardId
        if (graphLooksFresh && !isActiveShared) {
          continue
        }
        const data = await backendFetch<BoardResponse>(
          getBackendUrl(`/api/boards/${summary.id}`),
          { ...getBackendFetchOptions() }
        )
        if (!local && !branchesStore.canAddBoard()) continue
        applyRemoteQuietly(data.board, isActiveShared ? { force: false } : undefined)
      }
    } catch {
      // Keep local boards when shared sync is unavailable.
    } finally {
      pulling = false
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
    try {
      const data = await backendFetch<BoardResponse>(
        getBackendUrl(`/api/boards/${active.id}`),
        { ...getBackendFetchOptions() }
      )
      // Always take remote graph for the active shared board — local LWW clock
      // must not hide collaborator edits until someone drags a node.
      applyRemoteQuietly(data.board, { force: true })
      await heartbeatPresence(active.id)
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 403 || status === 404) {
        dropSharedMemberBoard(active.id, active.name)
      }
    } finally {
      pullActiveBusy = false
    }
  }

  async function stopSharing(boardId: string) {
    if (!canUseSharedBoards()) return false
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      applyClosedShare(boardId)
      return true
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 403 || status === 404) {
        applyClosedShare(boardId)
        return true
      }
      notifyError('Не удалось закрыть общий доступ')
      return false
    }
  }

  async function listMembers(boardId: string): Promise<SharedBoardMember[]> {
    if (!canUseSharedBoards()) return [] as SharedBoardMember[]
    try {
      const data = await backendFetch<MembersResponse>(
        getBackendUrl(`/api/boards/${boardId}/members`),
        { ...getBackendFetchOptions() }
      )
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
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/members/${userId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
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
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/members/${userId}`), {
        method: 'PATCH',
        ...getBackendFetchOptions(),
        body: { role },
      })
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
      const data = await backendFetch<PresenceResponse>(
        getBackendUrl(`/api/boards/${boardId}/presence`),
        {
          method: 'POST',
          ...getBackendFetchOptions(),
          body,
        }
      )
      if (sseActive) return
      const selfId = String(authStore.currentUser?.id || '')
      const cutoff = Date.now() - 12_000
      presenceUsers.value = (data.presence || [])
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
    } catch {
      // Presence is best-effort and must not block editing.
    }
  }

  async function leavePresence(boardId: string) {
    if (!boardId || !canUseSharedBoards()) return
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/presence`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
    } catch {
      // best-effort
    }
  }

  async function sendCursor(boardId: string, point: { x: number; y: number }) {
    try {
      const settingsStore = useSettingsStore()
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/cursor`), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: {
          x: point.x,
          y: point.y,
          accentColor: settingsStore.accentColor || '',
        },
      })
    } catch {
      void heartbeatPresence(boardId, point)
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
    cursorTimer = setTimeout(() => {
      cursorTimer = null
      const board = branchesStore.getActiveBoard()
      if (!board?.shared || !latestCursor) return
      void sendCursor(board.id, latestCursor)
    }, CURSOR_SEND_MS)
  }

  function handleLiveMessage(boardId: string, eventName: string, payload: unknown) {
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
      const actorId = String(data.actorId || '')
      const selfId = String(authStore.currentUser?.id || '')
      if (actorId && actorId === selfId) return
      const board = data.board as BoardDoc | undefined
      if (board?.id === boardId) applyRemoteQuietly(board, { force: true })
      return
    }
    if (eventName === 'revoked' || eventName === 'closed') {
      const targetUser = String(data.userId || '')
      const selfId = String(authStore.currentUser?.id || '')
      if (eventName === 'revoked' && targetUser && targetUser !== selfId) return
      dropSharedMemberBoard(boardId, String(data.boardName || ''), false)
      return
    }
    if (eventName === 'role_changed') {
      const targetUser = String(data.userId || '')
      const selfId = String(authStore.currentUser?.id || '')
      if (targetUser !== selfId) return
      const role = data.role
      if (role !== 'editor' && role !== 'viewer' && role !== 'copy') return
      const local = branchesStore.boards.find((item) => item.id === boardId)
      if (local) branchesStore.updateBoard(boardId, { role })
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
    if (liveSource) {
      liveSource.close()
      liveSource = null
    }
    liveBoardId = ''
    sseActive = false
  }

  function scheduleLiveReconnect(boardId: string) {
    if (sseReconnectTimer) return
    sseReconnectTimer = setTimeout(() => {
      sseReconnectTimer = null
      if (!canUseSharedBoards()) return
      const active = branchesStore.getActiveBoard()
      if (!active?.shared || active.id !== boardId) return
      connectLive(boardId)
    }, SSE_RECONNECT_MS)
  }

  function connectLive(boardId: string) {
    if (!import.meta.client || !canUseSharedBoards()) return
    if (liveBoardId === boardId && liveSource) return
    disconnectLive()
    liveBoardId = boardId
    try {
      const source = new EventSource(getBackendUrl(`/api/boards/${boardId}/live`))
      liveSource = source
      const onEvent = (event: MessageEvent) => {
        sseActive = true
        ensureLivePollMode('live')
        let payload: unknown = event.data
        try {
          payload = JSON.parse(String(event.data || '{}'))
        } catch {
          payload = {}
        }
        handleLiveMessage(boardId, event.type, payload)
      }
      source.addEventListener('hello', () => {
        sseActive = true
        ensureLivePollMode('live')
      })
      source.addEventListener('cursor', onEvent)
      source.addEventListener('board', onEvent)
      source.addEventListener('revoked', onEvent)
      source.addEventListener('closed', onEvent)
      source.addEventListener('role_changed', onEvent)
      source.onerror = () => {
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
      const active = branchesStore.getActiveBoard()
      if (!active?.shared) {
        disconnectLive()
        presenceUsers.value = []
        return
      }
      if (!liveSource) connectLive(active.id)
      // Even with SSE, pull often so task/graph edits land in milliseconds.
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

  function start() {
    if (!import.meta.client || started) return
    started = true
    void pullSharedBoards()
    startLiveLoop()
    listPollTimer = setInterval(() => {
      void pullSharedBoards()
    }, LIST_POLL_MS)

    unsubscribers.push(
      branchesStore.$subscribe(() => {
        const active = branchesStore.getActiveBoard()
        if (active?.shared) {
          if (liveBoardId && liveBoardId !== active.id) {
            void leavePresence(liveBoardId)
            clearPresence()
          }
          schedulePush(active.id)
          connectLive(active.id)
        } else {
          if (liveBoardId) void leavePresence(liveBoardId)
          clearPresence()
          disconnectLive()
        }
      })
    )
    unsubscribers.push(
      tasksStore.$subscribe(() => {
        if (ignorePush) return
        const active = branchesStore.getActiveBoard()
        if (active?.shared) flushPush(active.id)
      })
    )
  }

  function stop() {
    if (!started) return
    started = false
    if (listPollTimer) {
      clearInterval(listPollTimer)
      listPollTimer = null
    }
    stopLiveLoop()
    if (pushTimer) {
      clearTimeout(pushTimer)
      pushTimer = null
    }
    if (cursorTimer) {
      clearTimeout(cursorTimer)
      cursorTimer = null
    }
    if (sseReconnectTimer) {
      clearTimeout(sseReconnectTimer)
      sseReconnectTimer = null
    }
    latestCursor = null
    presenceUsers.value = []
    seenMemberBoardIds.clear()
    for (const state of boardSyncStates.values()) {
      if (state.retryTimer) clearTimeout(state.retryTimer)
    }
    boardSyncStates.clear()
    unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe())
  }

  return {
    canUseSharedBoards,
    shareBoard,
    joinBoard,
    stopSharing,
    listMembers,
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
    start,
    stop,
  }
}
