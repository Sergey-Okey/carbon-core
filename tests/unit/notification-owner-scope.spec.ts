import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import { $fetch } from '#build/fetch'
import { useAuthStore } from '~/stores/auth.store'
import { useNotificationsStore } from '~/stores/notifications.store'

vi.mock('#build/fetch', () => ({ $fetch: vi.fn() }))
const item = (id: string) => ({ id, kind: 'test', title: id, body: id, actionKind: null, actionId: null, readAt: null, priority: 'normal', createdAt: new Date().toISOString() })

it('drops a prior account response without resetting the new account loading state or feed', async () => {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  Object.assign(auth, { isAuthenticated: true, authMode: 'cloud', currentUser: { id: 'a' } })
  const store = useNotificationsStore()
  let releaseA!: (value: unknown) => void, releaseB!: (value: unknown) => void
  const old = new Promise(resolve => { releaseA = resolve }), next = new Promise(resolve => { releaseB = resolve })
  vi.mocked($fetch).mockReset()
  vi.mocked($fetch).mockImplementation(((_url: string, opts: { headers: Record<string,string> }) =>
    opts.headers['x-cof-expected-account'] === 'a' ? old : next) as never)
  const a = store.refreshInbox()
  Object.assign(auth, { currentUser: { id: 'b' } })
  expect(store.feed).toEqual([])
  const b = store.refreshInbox()
  releaseA({ items: [item('old')], unread: 11 })
  expect(await a).toBe(false)
  expect(store.feedLoading).toBe(true)
  expect(store.feed).toEqual([])
  releaseB({ items: [item('new')], unread: 1 }); expect(await b).toBe(true)
  expect(store.feed.map(x => x.id)).toEqual(['new'])
  expect(store.unreadCount).toBe(1)
})

it('local inbox cleanup invalidates an already pending feed read without sending a delete', async () => {
  setActivePinia(createPinia())
  Object.assign(useAuthStore(), { isAuthenticated: true, authMode: 'cloud', currentUser: { id: 'a' } })
  const store = useNotificationsStore()
  let release!: (value: unknown) => void
  vi.mocked($fetch).mockReset()
  vi.mocked($fetch).mockReturnValue(new Promise(resolve => { release = resolve }) as never)
  const pending = store.refreshInbox(); store.clearLocalInbox()
  release({ items: [item('prior')], unread: 1 })
  expect(await pending).toBe(false)
  expect(store.feed).toEqual([])
  expect(store.unreadCount).toBe(0)
  expect(vi.mocked($fetch)).toHaveBeenCalledTimes(1)
})
