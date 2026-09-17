import type { BoardDoc } from '~/types/branch.types'
import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'

export type SharedBoardSummary = {
  id: string
  name: string
  icon: string
  markerColor: string
  inviteCode?: string
  updatedAt: string
  role: 'owner' | 'member'
  ownerId: string
  ownerName: string
}

export type BoardPresenceUser = {
  userId: string
  name: string
  avatar: string
  lastSeen: string
  cursorX: number | null
  cursorY: number | null
}

type BoardResponse = { board: BoardDoc }
type BoardsListResponse = { boards: SharedBoardSummary[] }
type PresenceResponse = { presence: BoardPresenceUser[] }

const LIST_POLL_MS = 8_000
const LIVE_POLL_MS = 2_000
const CURSOR_SEND_MS = 180

const sharedSummaries = ref<SharedBoardSummary[]>([])
const presenceUsers = ref<BoardPresenceUser[]>([])

let listPollTimer: ReturnType<typeof setInterval> | null = null
let livePollTimer: ReturnType<typeof setInterval> | null = null
let pushing = false
let pendingPushId: string | null = null
let pulling = false
let pullActiveBusy = false
let pushTimer: ReturnType<typeof setTimeout> | null = null
let cursorTimer: ReturnType<typeof setTimeout> | null = null
let latestCursor: { x: number; y: number } | null = null
const unsubscribers: Array<() => void> = []
let started = false
const seenMemberBoardIds = new Set<string>()

export function useSharedBoardSync() {
  const branchesStore = useBranchesStore()
  const accessStore = useAccessStore()
  const authStore = useAuthStore()
  const uiStore = useUIStore()
  const { warning, success, error: notifyError, push, notificationHistory, removeHistoryItem } =
    useNotification()

  const backendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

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

  function schedulePush(boardId: string) {
    if (pushTimer) clearTimeout(pushTimer)
    pushTimer = setTimeout(() => {
      void pushSharedBoard(boardId)
    }, 700)
  }

  function notifyNewMemberBoards(list: SharedBoardSummary[]) {
    const memberBoards = list.filter((board) => board.role === 'member')
    const memberIds = new Set(memberBoards.map((board) => board.id))

    for (const notice of [...notificationHistory.value]) {
      if (notice.actionKind !== 'open-board' || !notice.actionId) continue
      if (!memberIds.has(notice.actionId)) {
        removeHistoryItem(notice.id)
        seenMemberBoardIds.delete(notice.actionId)
      }
    }

    for (const board of memberBoards) {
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
        detail: 'Доска уже открыта для вас. Код вводить не нужно - можно сразу перейти к работе.',
        important: true,
        toast: true,
        actionKind: 'open-board',
        actionId: board.id,
        actionLabel: 'Открыть',
        action: {
          label: 'Открыть',
          handler: () => {
            void openSharedBoard(board.id).then((ok) => {
              if (ok) uiStore.setActiveNav('board')
            })
          },
        },
      })
    }
  }

  async function refreshSharedSummaries() {
    if (!canUseSharedBoards()) {
      sharedSummaries.value = []
      seenMemberBoardIds.clear()
      return []
    }
    try {
      const list = await backendFetch<BoardsListResponse>(getBackendUrl('/api/boards'), {
        ...getBackendFetchOptions(),
      })
      sharedSummaries.value = (list.boards || []).map((board) => ({
        id: board.id,
        name: board.name || 'Доска',
        icon: board.icon || 'folder-kanban',
        markerColor: board.markerColor || '#d6d6d6',
        inviteCode: board.inviteCode,
        updatedAt: board.updatedAt || '',
        role: board.role === 'owner' ? 'owner' : 'member',
        ownerId: board.ownerId || '',
        ownerName: board.ownerName || '',
      }))
      notifyNewMemberBoards(sharedSummaries.value)
      return sharedSummaries.value
    } catch {
      return sharedSummaries.value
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
      branchesStore.applyRemoteBoard(data.board)
      branchesStore.setActiveBoard(data.board.id)
      return true
    } catch {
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
          board: {
            id: board.id,
            name: board.name,
            icon: board.icon,
            markerColor: board.markerColor,
            branches: board.branches,
            edges: board.edges,
            updatedAt: board.updatedAt || new Date().toISOString(),
          },
        },
      })
      branchesStore.updateBoard(boardId, {
        shared: true,
        inviteCode: data.board.inviteCode,
        role: 'owner',
        updatedAt: data.board.updatedAt,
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
        branchesStore.applyRemoteBoard(data.board)
        branchesStore.setActiveBoard(data.board.id)
      } else {
        const added = branchesStore.upsertSharedBoard(data.board)
        if (!added) {
          warning('Не больше 5 досок')
          return null
        }
        branchesStore.setActiveBoard(data.board.id)
      }
      success(`Вы на доске «${data.board.name}»`)
      return data.board
    } catch {
      notifyError('Код не найден или сервер недоступен')
      return null
    }
  }

  async function pushSharedBoard(boardId: string) {
    if (!canUseSharedBoards()) return
    if (pushing) {
      pendingPushId = boardId
      return
    }
    const board = branchesStore.boards.find((item) => item.id === boardId && item.shared)
    if (!board) return

    pushing = true
    try {
      if (board.id === branchesStore.activeBoardId) branchesStore.flushActiveBoard()
      await backendFetch<BoardResponse>(getBackendUrl(`/api/boards/${board.id}`), {
        method: 'PUT',
        ...getBackendFetchOptions(),
        body: {
          board: {
            id: board.id,
            name: board.name,
            icon: board.icon,
            markerColor: board.markerColor,
            branches: board.branches,
            edges: board.edges,
            updatedAt: board.updatedAt || new Date().toISOString(),
          },
        },
      })
    } catch (error) {
      const err = error as {
        statusCode?: number
        data?: { data?: { board?: BoardDoc }; board?: BoardDoc }
      }
      const remoteBoard = err.data?.data?.board || err.data?.board
      if (err.statusCode === 409 && remoteBoard) {
        branchesStore.applyRemoteBoard(remoteBoard)
      }
    } finally {
      pushing = false
      const queued = pendingPushId
      pendingPushId = null
      if (queued) void pushSharedBoard(queued)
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
        if (
          local &&
          Number.isFinite(localTime) &&
          Number.isFinite(remoteTime) &&
          localTime >= remoteTime
        ) {
          continue
        }
        const data = await backendFetch<BoardResponse>(
          getBackendUrl(`/api/boards/${summary.id}`),
          { ...getBackendFetchOptions() }
        )
        if (!local && !branchesStore.canAddBoard()) continue
        branchesStore.applyRemoteBoard(data.board)
      }
    } catch {
      // Keep local boards when shared sync is unavailable.
    } finally {
      pulling = false
    }
  }

  async function pullActiveSharedBoard() {
    if (!canUseSharedBoards() || pullActiveBusy || pushing) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared) {
      presenceUsers.value = []
      return
    }

    pullActiveBusy = true
    try {
      const data = await backendFetch<BoardResponse>(
        getBackendUrl(`/api/boards/${active.id}`),
        { ...getBackendFetchOptions() }
      )
      const localTime = Date.parse(active.updatedAt || '')
      const remoteTime = Date.parse(data.board.updatedAt || '')
      if (
        !Number.isFinite(localTime) ||
        !Number.isFinite(remoteTime) ||
        remoteTime > localTime
      ) {
        branchesStore.applyRemoteBoard(data.board)
      }
      await heartbeatPresence(active.id)
    } catch {
      // Keep editing when live pull fails.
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
      const board = branchesStore.boards.find((item) => item.id === boardId)
      if (board?.role === 'member') {
        branchesStore.deleteBoard(boardId)
      } else if (board) {
        branchesStore.updateBoard(boardId, {
          shared: false,
          inviteCode: '',
          role: null,
        })
      }
      presenceUsers.value = []
      return true
    } catch {
      notifyError('Не удалось закрыть общий доступ')
      return false
    }
  }

  async function heartbeatPresence(boardId: string, cursor?: { x: number; y: number } | null) {
    if (!canUseSharedBoards()) return
    try {
      const body =
        cursor && Number.isFinite(cursor.x) && Number.isFinite(cursor.y)
          ? { cursorX: cursor.x, cursorY: cursor.y }
          : latestCursor
            ? { cursorX: latestCursor.x, cursorY: latestCursor.y }
            : {}
      const data = await backendFetch<PresenceResponse>(
        getBackendUrl(`/api/boards/${boardId}/presence`),
        {
          method: 'POST',
          ...getBackendFetchOptions(),
          body,
        }
      )
      const selfId = String(authStore.currentUser?.id || '')
      presenceUsers.value = (data.presence || [])
        .filter((user) => user.userId && user.userId !== selfId)
        .map((user) => ({
          userId: user.userId,
          name: user.name || 'Участник',
          avatar: user.avatar || '',
          lastSeen: user.lastSeen || '',
          cursorX: typeof user.cursorX === 'number' ? user.cursorX : null,
          cursorY: typeof user.cursorY === 'number' ? user.cursorY : null,
        }))
    } catch {
      // Presence is best-effort and must not block editing.
    }
  }

  function reportCursor(point: { x: number; y: number }) {
    if (!canUseSharedBoards()) return
    const active = branchesStore.getActiveBoard()
    if (!active?.shared) return
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return
    latestCursor = { x: point.x, y: point.y }
    if (cursorTimer) return
    cursorTimer = setTimeout(() => {
      cursorTimer = null
      const board = branchesStore.getActiveBoard()
      if (!board?.shared || !latestCursor) return
      void heartbeatPresence(board.id, latestCursor)
    }, CURSOR_SEND_MS)
  }

  function startLiveLoop() {
    if (livePollTimer) return
    livePollTimer = setInterval(() => {
      void pullActiveSharedBoard()
    }, LIVE_POLL_MS)
  }

  function stopLiveLoop() {
    if (!livePollTimer) return
    clearInterval(livePollTimer)
    livePollTimer = null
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
        if (active?.shared) schedulePush(active.id)
        else presenceUsers.value = []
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
    latestCursor = null
    presenceUsers.value = []
    seenMemberBoardIds.clear()
    unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe())
  }

  return {
    canUseSharedBoards,
    shareBoard,
    joinBoard,
    stopSharing,
    pushSharedBoard,
    pullSharedBoards,
    pullActiveSharedBoard,
    refreshSharedSummaries,
    openSharedBoard,
    heartbeatPresence,
    reportCursor,
    presenceUsers,
    sharedSummaries,
    sharedBoards,
    start,
    stop,
  }
}
