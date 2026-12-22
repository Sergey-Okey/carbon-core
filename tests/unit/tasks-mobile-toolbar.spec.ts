import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
import TaskToolbar from '~/components/task/TaskToolbar.vue'
import TasksBoardSelect from '~/components/task/TasksBoardSelect.vue'
import { useBranchesStore } from '~/stores/branches.store'

const mocks = vi.hoisted(() => ({ openSharedBoard: vi.fn() }))
vi.mock('~/composables/useSubscriptionAccess', () => ({
  useSubscriptionAccess: () => ({ hasAccess: ref(false), pending: ref(false) }),
}))
vi.mock('~/composables/useSharedBoardSync', () => ({
  useSharedBoardSync: () => mocks,
}))

beforeEach(() => {
  localStorage.removeItem('cof-tasks-toolbar-collapsed')
})

it('expands search and filters only from the left button and preserves their bindings', async () => {
  const wrapper = mount(TaskToolbar, {
    props: { mobile: true, search: '', selectedTagId: 'all', view: 'active', tagOptions: [] },
    global: {
      plugins: [createPinia()],
      stubs: { TasksBoardSelect: true },
    },
  })
  try {
    const trigger = wrapper.get('button[aria-label="Поиск и фильтры"]')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.tasks-toolbar.collapsed').exists()).toBe(true)
    expect(wrapper.get('.toolbar-mobile-row').findComponent(TasksBoardSelect).exists()).toBe(true)
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('.tasks-toolbar.collapsed').exists()).toBe(false)
    await wrapper.get('#task-search').setValue('Маршрут')
    expect(wrapper.emitted('update:search')).toEqual([['Маршрут']])
    await wrapper.setProps({ search: 'Маршрут' })
    expect(trigger.attributes('aria-label')).toContain('Маршрут')
    expect(trigger.classes()).toContain('is-filtered')
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await wrapper.setProps({ mobile: false })
    expect(wrapper.find('.toolbar-mobile-row').exists()).toBe(false)
    expect(wrapper.find('#tasks-filter-controls').exists()).toBe(true)
  } finally {
    wrapper.unmount()
  }
})

it('selects a real local board using the right selector and excludes unpaid shared boards', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useBranchesStore()
  const a = store.addBoard({ name: 'Первая' }, { claimUnlinked: false })!
  const b = store.addBoard({ name: 'Вторая' }, { claimUnlinked: false })!
  const shared = store.addBoard({ name: 'Общая' }, { claimUnlinked: false })!
  store.boards.find(board => board.id === shared.id)!.shared = true
  store.setActiveBoard(a.id)
  const wrapper = mount(TasksBoardSelect, {
    attachTo: document.body,
    global: { plugins: [pinia] },
  })
  try {
    await wrapper.get('button[aria-label="Активная доска: Первая"]').trigger('click')
    const options = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] [role="option"]'))
    const second = options.find(option => option.textContent?.trim() === 'Вторая')
    expect(second).toBeDefined()
    expect(options.some(option => option.textContent?.trim() === 'Общая')).toBe(false)
    second!.click()
    await flushPromises()
    expect(store.activeBoardId).toBe(b.id)
    expect(wrapper.find('button[aria-label="Активная доска: Вторая"]').exists()).toBe(true)
    expect(mocks.openSharedBoard).not.toHaveBeenCalled()
  } finally {
    wrapper.unmount()
  }
})
