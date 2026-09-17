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
  const { success, error: notifyError, warning } = useNotification()

  const backendFetch = $fetch as unknown as <T = unknown>(
    url: string,
    opts?: Record<string, unknown>
  ) => Promise<T>

  const friends = ref<FriendshipItem[]>([])
  const pending = ref<FriendshipItem[]>([])
  const searchResults = ref<PublicUser[]>([])
  const loading = ref(false)
  const searching = ref(false)

  function canUseFriends() {
    return (
      import.meta.client &&
      !accessStore.isDemo &&
      authStore.isAuthenticated &&
      authStore.authMode !== 'local' &&
      navigator.onLine
    )
  }

  async function refresh() {
    if (!canUseFriends()) {
      friends.value = []
      pending.value = []
      return
    }
    loading.value = true
    try {
      const data = await backendFetch<FriendsResponse>(getBackendUrl('/api/friends'), {
        ...getBackendFetchOptions(),
      })
      friends.value = (data.friends || []).map(normalizeFriendship)
      pending.value = (data.pending || []).map(normalizeFriendship)
    } catch {
      notifyError('Не удалось загрузить друзей')
    } finally {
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
      success('Теперь вы друзья')
      await refresh()
    } catch {
      notifyError('Не удалось принять запрос')
    }
  }

  async function remove(friendshipId: string) {
    try {
      await backendFetch(getBackendUrl(`/api/friends/${friendshipId}`), {
        method: 'DELETE',
        ...getBackendFetchOptions(),
      })
      success('Готово')
      await refresh()
    } catch {
      notifyError('Не удалось обновить список')
    }
  }

  async function inviteToBoard(boardId: string, userId: string) {
    if (!canUseFriends()) {
      warning('Войдите в аккаунт')
      return false
    }
    try {
      await backendFetch(getBackendUrl(`/api/boards/${boardId}/invite-friend`), {
        method: 'POST',
        ...getBackendFetchOptions(),
        body: { userId },
      })
      success('Друг добавлен к доске')
      return true
    } catch {
      notifyError('Сначала откройте общий доступ к доске')
      return false
    }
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
  }
}
