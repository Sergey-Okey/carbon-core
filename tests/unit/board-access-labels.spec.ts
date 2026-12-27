import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import { ref } from 'vue'
import BoardAccessModal from '~/components/friends/BoardAccessModal.vue'

vi.mock('~/composables/useSubscriptionAccess', () => ({
  useSubscriptionAccess: () => ({ hasAccess: ref(true), pending: ref(false) }),
}))
vi.mock('~/composables/useSharedBoardSync', () => ({
  useSharedBoardSync: () => ({
    listMembers: async () => [
      { userId: 'owner', name: 'Владелец', role: 'owner', avatar: '', joinedAt: '' },
      { userId: 'one', name: 'Анна', role: 'editor', avatar: '', joinedAt: '' },
      { userId: 'two', name: 'Борис', role: 'viewer', avatar: '', joinedAt: '' },
    ],
  }),
}))
vi.mock('~/composables/useFriends', () => ({
  useFriends: () => ({
    friends: ref([
      { user: { id: 'three', name: 'Светлана', avatar: '' } },
      { user: { id: 'four', name: 'Иван', avatar: '' } },
    ]),
    canUseFriends: () => true,
  }),
}))

describe('Board access accessible control names', () => {
  it('identifies each participant or candidate without changing permission rules', async () => {
    const wrapper = mount(BoardAccessModal, {
      props: { boardId: 'board', role: 'owner' },
      attachTo: document.body,
      global: { plugins: [createPinia()], stubs: { teleport: true } },
    })
    try {
      await flushPromises()
      for (const name of ['Анна', 'Борис']) {
        expect(wrapper.find(`button[aria-label="Права участника: ${name}"]`).exists()).toBe(true)
        expect(wrapper.find(`button[aria-label="Закрыть доступ: ${name}"]`).exists()).toBe(true)
      }
      expect(wrapper.find('button[aria-label="Закрыть доступ: Владелец"]').exists()).toBe(false)
      for (const name of ['Светлана', 'Иван']) {
        expect(wrapper.find(`button[aria-label="Пригласить: ${name}"]`).exists()).toBe(true)
      }
    } finally { wrapper.unmount() }
  })
})
