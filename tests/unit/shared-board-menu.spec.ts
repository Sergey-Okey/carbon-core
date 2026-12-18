import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { ref } from 'vue'
import { expect, it, vi } from 'vitest'
import FriendsPanel from '~/components/friends/FriendsPanel.vue'
import { useUIStore } from '~/stores/ui.store'

const mocks = vi.hoisted(() => ({ open: vi.fn(async (_id: string) => true), stop: vi.fn() }))

vi.mock('~/composables/useFriends', () => ({
  useFriends: () => ({
    canUseFriends: () => false,
    friends: ref([{ id: 'friend', user: { id: 'person', name: 'Анна' } }]), pending: ref([]), searchResults: ref([]),
    loading: ref(false), searching: ref(false),
  }),
}))

vi.mock('~/composables/useSharedBoardSync', () => ({
  useSharedBoardSync: () => ({
    canUseSharedBoards: () => true,
    start() {},
    refreshSharedSummaries: async () => {},
    openSharedBoard: mocks.open,
    stopSharing: mocks.stop,
    sharedSummaries: ref([
      { id: 'my', name: 'План запуска', ownerName: 'Я', role: 'owner', icon: 'target' },
      { id: 'shared', name: 'Спринт', ownerName: 'Анна', role: 'viewer', icon: 'target' },
    ]),
  }),
}))

it('поиск, быстрый переход и разные действия владельца и участника', async () => {
  const pinia = createPinia()
  const wrapper = mount(FriendsPanel, {
    attachTo: document.body,
    global: {
      plugins: [pinia],
      stubs: { AnalyticsWidgetShell: { template: '<div><slot name="aside" /><slot /></div>' } },
    },
  })
  const menu = () => document.body.querySelector<HTMLElement>('.board-tile-menu')!
  const actions = (m: HTMLElement) => Array.from(m.querySelectorAll('button'), b => b.textContent?.trim())
  try {
    expect(wrapper.text()).toContain('Мои доски')
    expect(wrapper.text()).toContain('Поделились со мной')
    expect(wrapper.text()).toContain('Просмотр')
    expect(wrapper.get('.board-grid').classes()).toContain('catalog--cards')
    const view = wrapper.get('[aria-label="Вид каталога"]')
    await view.get('button[title="Список"]').trigger('click')
    expect(wrapper.get('.board-grid').classes()).not.toContain('catalog--cards')
    const sections = wrapper.get('[aria-label="Раздел общего доступа"]')
    await sections.get('button[title="Люди"]').trigger('click')
    expect(wrapper.find('[aria-label="Люди"]').exists()).toBe(true)
    expect(wrapper.get('.person-row').text()).toContain('Анна')
    await view.get('button[title="Карточки"]').trigger('click')
    expect(wrapper.get('.people-list').classes()).toContain('catalog--cards')
    await sections.get('button[title="Доски"]').trigger('click')
    const mine = wrapper.get('button[aria-label="Действия для доски «План запуска»"]')
    await mine.trigger('click')
    await flushPromises()
    expect(actions(menu())).toEqual(['Открыть', 'Управление доступом', 'Закрыть доступ'])
    expect(document.activeElement).toBe(menu().querySelector('button'))
    menu().dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    expect(document.activeElement?.textContent?.trim()).toBe('Закрыть доступ')
    menu().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(document.activeElement).toBe(mine.element)
    expect(menu()).toBeNull()

    await wrapper.get('input[aria-label="Поиск по общим доскам"]').setValue('анна')
    expect(wrapper.find('button[aria-label="Открыть доску «План запуска»"]').exists()).toBe(false)
    await wrapper.get('button[aria-label="Действия для доски «Спринт»"]').trigger('click')
    expect(actions(menu())).toEqual(['Открыть', 'Покинуть доску'])
    await wrapper.get('input[aria-label="Поиск по общим доскам"]').setValue('не найдено')
    expect(wrapper.text()).toContain('Ничего не найдено')
    expect(menu()).toBeNull()
    await wrapper.get('input[aria-label="Поиск по общим доскам"]').setValue('')
    await wrapper.get('button[aria-label="Открыть доску «Спринт»"]').trigger('click')
    await flushPromises()
    expect(mocks.open).toHaveBeenCalledWith('shared')
    expect(useUIStore(pinia).activeNav).toBe('board')
    expect(mocks.stop).not.toHaveBeenCalled()
  } finally {
    wrapper.unmount()
  }
})
