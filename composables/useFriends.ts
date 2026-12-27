import { getBackendFetchOptions, getBackendUrl } from '~/utils/backend'
import { upgradeAvatarUrl } from '~/utils/avatarUrl'

export type PublicUser = {
  id: string
  code?: string
  name: string
  avatar: string
}

export type FriendshipItem = {
  id: string
  status: 'pending' | 'accepted' | 'blocked'
  direction: 'outgoing' | 'incoming' | 'mutual'
  user: PublicUser
  createdAt: string
  updatedAt: string
}

type FriendsResponse = {
  friends: FriendshipItem[]
  pending: FriendshipItem[]
}

type SearchResponse = { users: PublicUser[] }

const LIST_POLL_MS = 3_000

const friends = ref<FriendshipItem[]>([])
const pending = ref<FriendshipItem[]>([])
const searchResults = ref<PublicUser[]>([])
const loading = ref(false)
const searching = ref(false)
const seenRequestIds = new Set<string>()

let listPollTimer: ReturnType<typeof setInterval> | null = null
let started = false
let pulling = false

function getErrorMessage(error: unknown, fallback: string) {
  if (typeof error !== 'object' || error === null) return fallback
  const candidate = error as { statusMessage?: unknown; data?: { statusMessage?: unknown } }
  const message = String(
    candidate.statusMessage || candidate.data?.statusMessage || ''
  ).trim()
  return message || fallback
}

export function useFriends() {
  const accessStore = useAccessStore()
  const authStore = useAuthStore()
  const sharedSync = useSharedBoardSync()
  const { success, error: notifyError, warning, push, notificationHistory, removeHistoryItem } =
    useNotification()

  const backendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

  function canUseFriends() {
    return (
      import.meta.client &&
      !accessStore.isDemo &&
      authStore.isAuthenticated &&
      authStore.authMode !== 'local' &&
      navigator.onLine
    )
  }

  function normalizeFriendship(item: FriendshipItem): FriendshipItem {
    return {
      ...item,
      user: {
        ...item.user,
        avatar: upgradeAvatarUrl(item.user.avatar || ''),
      },
    }
  }

  function removeFriendRequestNotice(friendshipId: string) {
    notificationHistory.value
      .filter((item) => item.actionKind === 'accept-friend' && item.actionId === friendshipId)
      .forEach((item) => removeHistoryItem(item.id))
  }

  function syncFriendRequestNotices(list: FriendshipItem[]) {
    const incoming = list.filter(
      (item) => item.direction === 'incoming' && item.status === 'pending'
    )
    const incomingIds = new Set(incoming.map((item) => item.id))

    for (const notice of [...notificationHistory.value]) {
      if (notice.actionKind !== 'accept-friend' || !notice.actionId) continue
      if (!incomingIds.has(notice.actionId)) {
        removeHistoryItem(notice.id)
        seenRequestIds.delete(notice.actionId)
      }
    }

    for (const request of incoming) {
      if (seenRequestIds.has(request.id)) continue
      const alreadyInInbox = notificationHistory.value.some(
        (item) => item.actionKind === 'accept-friend' && item.actionId === request.id
      )
      if (alreadyInInbox) {
        seenRequestIds.add(request.id)
        continue
      }

      const name = request.user.name || 'Пользователь'
      const noticeId = push({
        type: 'info',
        category: 'user',
        title: 'Запрос в друзья',
        message: `${name} хочет добавить вас в друзья`,
        detail: `${name} отправил запрос в друзья. Можно принять прямо из уведомления.`,
        important: true,
        toast: true,
        actionKind: 'accept-friend',
        actionId: request.id,
        actionLabel: 'Принять',
        action: {
          label: 'Принять',
          handler: () => {
            void accept(request.id)
          },
        },
      })
      if (noticeId) seenRequestIds.add(request.id)
    }
  }

  function forgetSeenFriendRequests() {
    seenRequestIds.clear()
  }

  async function refresh(opts?: { silent?: boolean }) {
    if (!canUseFriends()) {
      friends.value = []
      pending.value = []
      return
    }
    if (pulling) return
    pulling = true
    if (!opts?.silent) loading.value = true
    try {
      const data = await backendFetch<FriendsResponse>(getBackendUrl('/api/friends'), {
        ...getBackendFetchOptions(),
      })
      friends.value = (data.friends || []).map(normalizeFriendship)
      pending.value = (data.pending || []).map(normalizeFriendship)
      syncFriendRequestNotices(pending.value)
    } catch {
      if (!opts?.silent) notifyError('Не удалось загрузить друзей')
    } finally {
      pulling = false
      loading.value = false
    }
  }

  async function search(query: string) {
    searchResults.value = []
    if (!canUseFriends()) {
      warning('Войдите в аккаунт, чтобы искать друзей')
      return
    }
    const q = query.trim()
    if (q.length < 2) return
    searching.value = true
    try {
      const data = await backendFetch<SearchResponse>(getBackendUrl('/api/friends/search'), {
        ...getBackendFetchOptions(),
        query: { q },
      })
      searchResults.value = (data.users || []).map((user) => ({
        ...user,
        avatar: upgradeAvatarUrl(user.avatar || ''),
      }))
    } catch {
      notifyError('Поиск временно недоступен')
    } finally {
      searching.value = false
    }
  }

  async function sendRequest(userId: string) {
    if (!canUseFriends()) return false
    try {
      await backendFetch(getBackendUrl('/api/friends/request'), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: { userId },
      })
      success('Запрос отправлен')
      await refresh()
      return true
    } catch (error) {
      const statusMessage = getErrorMessage(error, '')
      if (/already friends/i.test(statusMessage)) {
        warning('Вы уже друзья')
      } else if (/pending/i.test(statusMessage)) {
        warning('Запрос уже отправлен')
      } else if (/not found/i.test(statusMessage)) {
        notifyError('Пользователь не найден')
      } else if (/invalid user id/i.test(statusMessage)) {
        notifyError('Некорректный ID пользователя')
      } else {
        notifyError('Не удалось отправить запрос')
      }
      return false
    }
  }

  async function accept(friendshipId: string) {
    try {
      await backendFetch(getBackendUrl(`/api/friends/${friendshipId}/accept`), {
        method: 'POST',
        ...getBackendFetchOptions(),
      })
      removeFriendRequestNotice(friendshipId)
      seenRequestIds.delete(friendshipId)
      success('Теперь вы друзья')
      await refresh()
      return true
    } catch {
      notifyError('Не удалось принять запрос')
      return false
    }
  }

  async function remove(friendshipId: string) {
    try {
      await backendFetch(getBackendUrl(`/api/friends/${friendshipId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      removeFriendRequestNotice(friendshipId)
      seenRequestIds.delete(friendshipId)
      success('Готово')
      await refresh()
      return true
    } catch {
      notifyError('Не удалось обновить список')
      return false
    }
  }

  async function inviteToBoard(boardId: string, userId: string) {
    if (!canUseFriends()) {
      warning('Войдите в аккаунт')
      return false
    }
    const owner = authStore.currentUser?.id
    if (!owner) return false
    try {
      const data = await sharedSync.inviteFriendToBoard(boardId, userId, owner)
      if (authStore.currentUser?.id !== owner) return false
      const name = String(data?.board?.name || '').trim()
      success(name ? `Друг приглашен на доску "${name}"` : 'Друг приглашен на доску')
      return true
    } catch (error) {
      const statusMessage = getErrorMessage(error, '')
      if (/not friends/i.test(statusMessage)) {
        notifyError('Сначала добавьте человека в друзья')
      } else if (/forbidden/i.test(statusMessage)) {
        notifyError('Приглашать может только владелец доски')
      } else if (/not found/i.test(statusMessage)) {
        notifyError('Пользователь не найден')
      } else {
        notifyError('Не удалось пригласить на доску')
      }
      return false
    }
  }

  function start() {
    if (!import.meta.client || started) return
    started = true
    void refresh()
    listPollTimer = setInterval(() => {
      if (canUseFriends()) void refresh({ silent: true })
    }, LIST_POLL_MS)
  }

  function stop() {
    if (!started) return
    started = false
    if (listPollTimer) {
      clearInterval(listPollTimer)
      listPollTimer = null
    }
  }

  return {
    friends,
    pending,
    searchResults,
    loading,
    searching,
    canUseFriends,
    refresh,
    search,
    sendRequest,
    accept,
    remove,
    inviteToBoard,
    start,
    stop,
    forgetSeenFriendRequests,
  }
}
