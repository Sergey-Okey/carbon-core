import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { $fetch } from '#build/fetch'
import { useAuthStore } from '~/stores/auth.store'
import { useNotificationsStore } from '~/stores/notifications.store'
import { emptyWorkspaceStores } from '~/utils/emptyWorkspace'
import type { InboxNotification } from '~/types/notification.types'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))

it('local workspace cleanup clears cached notifications without clearing the signed-in server inbox', async () => {
  setActivePinia(createPinia())
  Object.assign(useAuthStore(), { isAuthenticated: true, authMode: 'cloud', currentUser: { id: 'fixture-owner' } })
  const notifications = useNotificationsStore()
  const item: InboxNotification = { id: 'fixture', type: 'info', category: 'system', message: 'Synthetic', read: false, createdAt: new Date().toISOString(), important: true }
  notifications.inbox = [item]; notifications.feed = [item]
  vi.mocked($fetch).mockReset(); vi.mocked($fetch).mockResolvedValue({ removed: true, cleared: 1 } as never)
  emptyWorkspaceStores(); await flushPromises()
  expect(notifications.inbox).toEqual([])
  expect(notifications.feed).toEqual([])
  expect(vi.mocked($fetch).mock.calls.filter(([url, options]) => url === '/api/notifications' && options?.method === 'DELETE')).toHaveLength(0)
  notifications.feed = [item]
  notifications.clearInbox(); await flushPromises()
  expect(vi.mocked($fetch).mock.calls.filter(([url, options]) => url === '/api/notifications' && options?.method === 'DELETE')).toHaveLength(1)
})
