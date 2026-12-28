import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick, reactive } from 'vue'
import { expect, it, vi } from 'vitest'
import DefaultLayout from '~/layouts/default.vue'
import { useUIStore } from '~/stores/ui.store'

const mocks = vi.hoisted(() => ({ route: { path: '/app' } }))
mockNuxtImport('useRoute', () => () => mocks.route)

it.each([390, 1280])('resets the shared layout scroll on top-level navigation at width %i', async (width) => {
  vi.stubGlobal('innerWidth', width)
  mocks.route = reactive({ path: '/app' })
  const pinia = createPinia()
  setActivePinia(pinia)
  const ui = useUIStore()
  ui.setActiveNav('settings')
  const wrapper = mount(DefaultLayout, {
    global: {
      plugins: [pinia],
      stubs: { TheHeader: true, TheNavbar: true, ToastContainer: true, AnalyticsConsent: true },
    },
  })
  try {
    const main = wrapper.get<HTMLElement>('main').element
    const reset = vi.fn(() => { main.scrollTop = 0 })
    Object.defineProperty(main, 'scrollTo', { value: reset, configurable: true })
    main.scrollTop = 85
    ui.setActiveNav('settings')
    expect(reset).not.toHaveBeenCalled()
    ui.setActiveNav('calendar')
    expect(reset).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' })
    expect(main.scrollTop).toBe(0)
    await nextTick()
    main.scrollTop = 48
    ui.setActiveNav('calendar')
    expect(main.scrollTop).toBe(48)
    ui.setActiveNav('board')
    expect(reset).toHaveBeenCalledTimes(2)
    await nextTick()
    expect(wrapper.find('.layout.is-board').exists()).toBe(true)
    mocks.route.path = '/profile'
    expect(reset).toHaveBeenCalledTimes(3)
    ui.setActiveNav('settings')
    expect(reset).toHaveBeenCalledTimes(3)
  } finally {
    wrapper.unmount()
    vi.unstubAllGlobals()
  }
})
