import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it, vi } from 'vitest'
import BoardTabs from '~/components/branch/BoardTabs.vue'
import { useBranchesStore } from '~/stores/branches.store'

vi.mock('~/composables/useLaunchGate', () => ({ useLaunchGate: () => ({ launchReady: true }) }))
vi.mock('~/composables/useSharedBoardSync', () => ({
  useSharedBoardSync: () => ({ start() {} }),
}))

it('left click only selects; right click and keyboard open the menu for the requested tab', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useBranchesStore()
  const a = store.addBoard({ name: 'Первая' }, { claimUnlinked: false })!
  const b = store.addBoard({ name: 'Вторая' }, { claimUnlinked: false })!
  store.setActiveBoard(a.id)
  const wrapper = mount(BoardTabs, {
    attachTo: document.body,
    global: {
      plugins: [pinia],
      stubs: { Panel: { template: '<div><slot /></div>' } },
    },
  })
  const menu = () => document.body.querySelector<HTMLElement>('#board-tabs-actions')
  const first = wrapper.get('[aria-label="Первая"]')
  const second = wrapper.get('[aria-label="Вторая"]')
  try {
    await wrapper.get('[aria-label="Новая доска"]').trigger('click')
    const createDialog = document.body.querySelector('form[role="dialog"]')!
    expect(createDialog.querySelector('[role="region"][aria-label="Все иконки"]')).not.toBeNull()
    expect(createDialog.querySelector('.icon-picker__quick')).toBeNull()
    createDialog.querySelector<HTMLButtonElement>('[aria-label="Закрыть"]')?.click()
    await flushPromises()

    await first.trigger('click')
    expect(menu()).toBeNull()

    await second.trigger('contextmenu', { button: 2 })
    expect(menu()?.getAttribute('aria-label')).toBe('Вторая')
    expect(store.activeBoardId).toBe(a.id)
    expect(document.activeElement?.textContent?.trim()).toBe('Изменить')
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    expect(menu()).toBeNull()
    expect(document.activeElement).toBe(second.element)

    await second.trigger('click')
    expect(store.activeBoardId).toBe(b.id)
    expect(menu()).toBeNull()
    await second.trigger('keydown', { key: 'F10', shiftKey: true })
    expect(menu()?.getAttribute('aria-label')).toBe('Вторая')
    expect(menu()?.textContent).toContain('Экспорт в PNG')
    menu()?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.click()
    await flushPromises()
    const editor = document.body.querySelector<HTMLFormElement>('form[role="dialog"]')!
    expect(editor.querySelector<HTMLInputElement>('#board-tab-name')?.value).toBe('Вторая')
    expect(editor.querySelector('.icon-picker__quick')).toBeNull()
    const icons = editor.querySelector('[role="region"][aria-label="Все иконки"]')!
    expect(icons).not.toBeNull()
    const option = Array.from(icons.querySelectorAll<HTMLButtonElement>('.icon-option')).find(button => button.getAttribute('aria-pressed') === 'false')!
    const icon = option.getAttribute('aria-label')
    option.click()
    await flushPromises()
    expect(editor.querySelector('[role="region"][aria-label="Все иконки"]')).toBe(icons)
    editor.querySelector<HTMLButtonElement>('[role="radio"][aria-label="Зелёный"]')?.click()
    await flushPromises()
    expect(editor.querySelector<HTMLElement>('.board-editor__identity')?.style.getPropertyValue('--board-mark')).toBe('#57c785')
    expect(store.boards.find(board => board.id === b.id)?.markerColor).not.toBe('#57c785')
    editor.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(store.boards.find(board => board.id === b.id)).toMatchObject({ icon, markerColor: '#57c785' })
  } finally {
    wrapper.unmount()
  }
})
