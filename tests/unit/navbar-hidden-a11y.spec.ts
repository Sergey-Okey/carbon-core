import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import TheNavbar from '~/components/base/TheNavbar.vue'
import { useUIStore } from '~/stores/ui.store'

const mocks = vi.hoisted(() => ({ mobile: true }))
vi.mock('~/utils/mobileViewport', async (importOriginal) => ({
  ...await importOriginal<typeof import('~/utils/mobileViewport')>(),
  isMobileViewportNow: () => mocks.mobile,
}))
vi.mock('~/composables/useLaunchGate', () => ({ useLaunchGate: () => ({ launchReady: true }) }))

it('hides offscreen mobile navigation from assistive technology and Tab while preserving touch restore and desktop navigation', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const ui = useUIStore()
  mocks.mobile = true
  const wrapper = mount(TheNavbar, { global: { plugins: [pinia] } })
  try {
    expect(wrapper.findAll('button')).toHaveLength(5)
    ui.setMobileMenuHidden(true)
    await nextTick()
    expect(wrapper.get('nav').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('.nav-track').element.hasAttribute('inert')).toBe(true)
    expect(wrapper.findAll<HTMLButtonElement>('button').every(button => button.element.tabIndex === -1)).toBe(true)

    // The existing 20px surface remains a touch target, separate from the inert track.
    await wrapper.get('nav').trigger('click')
    expect(ui.mobileMenuHidden).toBe(false)
    expect(wrapper.get('nav').attributes('aria-hidden')).toBeUndefined()
    expect(wrapper.get('.nav-track').element.hasAttribute('inert')).toBe(false)
    expect(wrapper.findAll<HTMLButtonElement>('button').every(button => button.element.tabIndex === 0)).toBe(true)

    ui.setMobileMenuHidden(true)
    await nextTick()
    mocks.mobile = false
    window.dispatchEvent(new Event('resize'))
    await nextTick()
    expect(wrapper.get('nav').attributes('aria-hidden')).toBeUndefined()
    expect(wrapper.get('.nav-track').element.hasAttribute('inert')).toBe(false)
    expect(wrapper.findAll<HTMLButtonElement>('button').every(button => button.element.tabIndex === 0)).toBe(true)
  } finally {
    wrapper.unmount()
  }
})
