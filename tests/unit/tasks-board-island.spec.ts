import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'
import TasksBoardIsland from '~/components/task/TasksBoardIsland.vue'
import { useBranchesStore } from '~/stores/branches.store'

vi.mock('~/composables/useLaunchGate', () => ({ useLaunchGate: () => ({ launchReady: true }) }))
vi.mock('~/composables/useSubscriptionAccess', () => ({
  useSubscriptionAccess: () => ({ hasAccess: ref(false), pending: ref(false) }),
}))
vi.mock('~/composables/useSharedBoardSync', () => ({ useSharedBoardSync: () => ({}) }))

it('selecting a board preserves the closing motion and keyboard focus; arrows are manual activation', async () => {
  vi.useFakeTimers()
  const pinia = createPinia()
  setActivePinia(pinia)
  const store = useBranchesStore()
  const first = store.addBoard({ name: 'Первая' }, { claimUnlinked: false })!
  const second = store.addBoard({ name: 'Вторая' }, { claimUnlinked: false })!
  store.setActiveBoard(first.id)
  const wrapper = mount(TasksBoardIsland, { attachTo: document.body, global: { plugins: [pinia] } })
  try {
    const trigger = document.body.querySelector<HTMLButtonElement>('.tasks-board-drop')!
    const island = document.body.querySelector<HTMLElement>('.tasks-board-island')!
    const a = island.querySelector<HTMLButtonElement>('[aria-label="Первая"]')!
    const b = island.querySelector<HTMLButtonElement>('[aria-label="Вторая"]')!
    trigger.click()
    await nextTick()
    vi.advanceTimersByTime(600)
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(a.tabIndex).toBe(0)
    expect(b.tabIndex).toBe(-1)
    a.focus()
    a.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.activeElement).toBe(b)
    expect(b.tabIndex).toBe(0)
    expect(store.activeBoardId).toBe(first.id)
    b.click()
    await nextTick()
    expect(store.activeBoardId).toBe(second.id)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger)
    expect(island.style.display).not.toBe('none')
    expect(island.hasAttribute('inert')).toBe(true)
    vi.advanceTimersByTime(600)
    await nextTick()
    expect(island.style.display).toBe('none')
    trigger.click()
    await nextTick()
    expect(b.tabIndex).toBe(0)
    b.focus()
    b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})
