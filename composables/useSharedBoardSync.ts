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

type BoardResponse = { board: BoardDoc }
type BoardsListResponse = { boards: SharedBoardSummary[] }

const POLL_MS = 8_000

export function useSharedBoardSync() {
  const branchesStore = useBranchesStore()
  const accessStore = useAccessStore()
  const authStore = useAuthStore()
  const { warning, success, error: notifyError } = useNotification()

  const backendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

  let pollTimer: ReturnType<typeof setInterval> | null = null
  let pushing = false
  let pendingPushId: string | null = null
  let pulling = false
  let pushTimer: ReturnType<typeof setTimeout> | null = null
  const unsubscribers: Array<() => void> = []
  const sharedSummaries = ref<SharedBoardSummary[]>([])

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
    }, 1200)
  }

  async function refreshSharedSummaries() {
    if (!canUseSharedBoards()) {
      sharedSummaries.value = []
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
        warning('Не больше 5 досок — удалите одну, чтобы открыть общую')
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

  async function shareBoard(boardId: string) {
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
      success('Доска на сервере. Скопируйте код приглашения')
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
      return true
    } catch {
      notifyError('Не удалось закрыть общий доступ')
      return false
    }
  }

  async function heartbeatPresence(boardId: string) {
    if (!canUseSharedBoards()) return
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/presence`), {
        method: 'POST',
        ...getBackendFetchOptions(),
      })
    } catch {
      // Presence is best-effort and must not block editing.
    }
  }

  function start() {
    if (!import.meta.client) return
    void pullSharedBoards()
    pollTimer = setInterval(() => {
      void pullSharedBoards()
      const active = branchesStore.getActiveBoard()
      if (active?.shared) {
        void pushSharedBoard(active.id)
        void heartbeatPresence(active.id)
      }
    }, POLL_MS)

    unsubscribers.push(
      branchesStore.$subscribe(() => {
        const active = branchesStore.getActiveBoard()
        if (active?.shared) schedulePush(active.id)
      })
    )
  }

  function stop() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    if (pushTimer) {
      clearTimeout(pushTimer)
      pushTimer = null
    }
    unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe())
  }

  return {
    canUseSharedBoards,
    shareBoard,
    joinBoard,
    stopSharing,
    pushSharedBoard,
    pullSharedBoards,
    refreshSharedSummaries,
    openSharedBoard,
    sharedSummaries,
    sharedBoards,
    start,
    stop,
  }
}
