import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useState } from '#app'
import SettingsPanel from '~/components/settings/SettingsPanel.vue'
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'
import { useSettingsStore } from '~/stores/settings.store'

vi.mock('~/composables/useSubscriptionAccess', () => ({
  useSubscriptionAccess: () => ({ hasAccess: ref(true), pending: ref(false), checkFailed: ref(false) }),
}))

beforeEach(() => {
  useState('settings-section', () => 'appearance').value = 'appearance'
})

function renderSettings() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const settings = useSettingsStore()
  return {
    settings,
    wrapper: mount(SettingsPanel, {
      attachTo: document.body,
      global: {
        plugins: [pinia],
        stubs: { AppColorPicker: true, AppCustomColorPicker: true, TimiAvatar: true },
      },
    }),
  }
}

it('switches sections and applies the three real theme modes', async () => {
  const { wrapper, settings } = renderSettings()
  try {
    expect(wrapper.get('#settings-appearance').isVisible()).toBe(true)
    const themes = wrapper.get('fieldset[aria-label="Тема интерфейса"]')
    expect(themes.findAll('input[type="radio"]')).toHaveLength(3)
    const original = settings.themeMode
    try {
      for (const mode of ['light', 'dark', 'system'] as const) {
        const radio = themes.get<HTMLInputElement>(`input[value="${mode}"]`)
        await radio.setValue(true)
        expect(settings.themeMode).toBe(mode)
      }
    } finally {
      settings.setThemeMode(original)
    }
    await wrapper.get('button[aria-controls="settings-data"]').trigger('click')
    expect(wrapper.get('#settings-data').isVisible()).toBe(true)
    expect(wrapper.get('#settings-appearance').isVisible()).toBe(false)
    expect(wrapper.get('button[aria-controls="settings-data"]').attributes('aria-current')).toBe('true')
  } finally {
    wrapper.unmount()
  }
})

it('keeps all six destinations in sync with the compact selector and retains edits across sections', async () => {
  const { wrapper, settings } = renderSettings()
  const initialGrid = settings.boardShowGrid
  const sections = ['appearance', 'board', 'tags', 'notifications', 'prefs', 'data']
  const grid = () => wrapper.get('[role="switch"][aria-label="Сетка на десктопе"]')
  try {
    const nav = wrapper.get('nav[aria-label="Разделы настроек"]')
    const selector = wrapper.get('button[aria-label="Раздел настроек"]')
    expect(nav.findAll('button[aria-controls]')).toHaveLength(sections.length)

    for (const id of sections) {
      const link = nav.get(`button[aria-controls="settings-${id}"]`)
      await link.trigger('click')
      const pane = wrapper.get(`#settings-${id}`)
      const title = pane.get('h2')
      expect(title.attributes('id')).toBeTruthy()
      expect(pane.attributes('aria-labelledby')).toBe(title.attributes('id'))
      expect(title.text()).toBe(link.text())
      expect(selector.text()).toBe(link.text())
      expect(nav.findAll('[aria-current="true"]')).toHaveLength(1)
      expect(link.attributes('aria-current')).toBe('true')
      expect(sections.filter(item => wrapper.get(`#settings-${item}`).isVisible())).toEqual([id])
      if (id === 'board') await grid().trigger('click')
    }

    await selector.trigger('click')
    const options = Array.from(document.body.querySelectorAll<HTMLButtonElement>('[role="listbox"] [role="option"]'))
    expect(options).toHaveLength(sections.length)
    const board = options.find(option => option.textContent?.trim() === 'Доска')
    expect(board).toBeTruthy()
    board?.click()
    await flushPromises()
    expect(selector.attributes('aria-expanded')).toBe('false')
    expect(nav.get('[aria-current="true"]').attributes('aria-controls')).toBe('settings-board')
    expect(wrapper.get('#settings-board').isVisible()).toBe(true)
    expect(settings.boardShowGrid).toBe(!initialGrid)
    expect(grid().attributes('aria-checked')).toBe(String(!initialGrid))
  } finally {
    settings.setBoardShowGrid(initialGrid)
    wrapper.unmount()
  }
})

it('uses one settings surface and applies desktop controls to the settings store', async () => {
  const { wrapper, settings } = renderSettings()
  const originalMotion = settings.animationsEnabled
  try {
    const shell = wrapper.get('.settings-shell')
    const nav = shell.get('nav[aria-label="Разделы настроек"]')
    expect(nav.findAll('.settings-nav__group')).toHaveLength(3)
    expect(nav.findAll('p')).toHaveLength(0)
    expect(shell.find('#settings-board').exists()).toBe(true)
    await wrapper.get('button[aria-controls="settings-board"]').trigger('click')
    const grid = wrapper.get('button[aria-label="Сетка на десктопе"]')
    await grid.trigger('click')
    expect(settings.boardShowGrid).toBe(false)
    await wrapper.get('button[aria-label="Подтверждать удаление связи"]').trigger('click')
    expect(settings.boardConfirmEdgeDelete).toBe(false)
    expect(settings.boardConfirmBranchDelete).toBe(true)

    await wrapper.get('button[aria-label="Плотность авторасстановки"]').trigger('click')
    const wide = [...document.body.querySelectorAll<HTMLButtonElement>('[role="option"]')]
      .find(button => button.textContent?.trim() === 'Просторно')
    expect(wide).toBeTruthy()
    wide?.click()
    await flushPromises()
    expect(settings.boardLayoutDensity).toBe('wide')

    await wrapper.get('button[aria-controls="settings-prefs"]').trigger('click')
    expect(wrapper.find('[aria-label="Громкость"]').exists()).toBe(false)
    await wrapper.get('button[aria-label="Анимации"]').trigger('click')
    expect(settings.animationsEnabled).toBe(!originalMotion)

    await wrapper.get('button[aria-controls="settings-notifications"]').trigger('click')
    await wrapper.get('button[aria-label="Время показа сообщений"]').trigger('click')
    const long = [...document.body.querySelectorAll<HTMLButtonElement>('[role="option"]')]
      .find(button => button.textContent?.trim() === '8 сек.')
    expect(long).toBeTruthy()
    long?.click()
    expect(settings.toastDuration).toBe(8)
  } finally {
    settings.setAnimationsEnabled(originalMotion)
    wrapper.unmount()
  }
})

it('preserves the notification link from the header and focuses the visible settings', async () => {
  const { wrapper } = renderSettings()
  try {
    useState('settings-section').value = 'notifications'
    await flushPromises()
    expect(wrapper.get('#settings-notifications').isVisible()).toBe(true)
    expect(wrapper.get('#settings-prefs').isVisible()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[aria-label="Настройки уведомлений"]').element)
  } finally {
    wrapper.unmount()
  }
})

function mockSettingsViewport(mobile: boolean) {
  const matchMedia = window.matchMedia.bind(window)
  const query = MOBILE_VIEWPORT_MEDIA
  const media = Object.assign(new EventTarget(), { matches: mobile, media: query })
  vi.spyOn(window, 'matchMedia').mockImplementation(value =>
    value === query ? media as unknown as MediaQueryList : matchMedia(value)
  )
  return async (next: boolean) => {
    media.matches = next
    media.dispatchEvent(Object.assign(new Event('change'), { matches: next }))
    await flushPromises()
  }
}

it('opens a grouped mobile overview with five useful settings and no desktop board controls', async () => {
  mockSettingsViewport(true)
  const { wrapper, settings } = renderSettings()
  const originalMotion = settings.animationsEnabled
  try {
    await flushPromises()
    const overview = wrapper.get('.settings-mobile-overview')
    expect(overview.findAll('.settings-mobile-group')).toHaveLength(3)
    expect(overview.findAll('button[aria-controls]').map(button => button.text())).toEqual([
      'Оформление', 'Уведомления', 'Поведение', 'Теги', 'Данные',
    ])
    expect(wrapper.find('#settings-board').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Сетка на десктопе"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Плотность авторасстановки"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Подтверждать удаление связи"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Раздел настроек"]').exists()).toBe(false)
    expect(wrapper.get('#settings-prefs').isVisible()).toBe(false)

    for (const id of ['appearance', 'notifications', 'prefs', 'tags', 'data']) {
      const row = wrapper.get(`.settings-mobile-overview button[aria-controls="settings-${id}"]`)
      await row.trigger('click')
      expect(wrapper.find('.settings-mobile-overview').exists()).toBe(false)
      expect(wrapper.get(`#settings-${id}`).isVisible()).toBe(true)
      if (id === 'prefs') await wrapper.get('button[aria-label="Анимации"]').trigger('click')
      if (id === 'data') expect(wrapper.get('#settings-data').text()).toContain('Опасные действия')
      await wrapper.get('.settings-mobile-back button').trigger('click')
      expect(wrapper.get('.settings-mobile-overview').isVisible()).toBe(true)
      expect(wrapper.get(`#settings-${id}`).isVisible()).toBe(false)
    }
    expect(settings.animationsEnabled).toBe(!originalMotion)
  } finally {
    settings.setAnimationsEnabled(originalMotion)
    wrapper.unmount()
  }
})

it('removing the board pane on phone does not reset desktop preferences and works on resize', async () => {
  const setMobile = mockSettingsViewport(false)
  const { wrapper, settings } = renderSettings()
  try {
    await wrapper.get('.settings-sidebar button[aria-controls="settings-board"]').trigger('click')
    settings.setBoardShowGrid(false)
    settings.setBoardLayoutDensity('wide')
    expect(wrapper.get('#settings-board').isVisible()).toBe(true)

    await setMobile(true)
    expect(wrapper.find('#settings-board').exists()).toBe(false)
    expect(wrapper.get('.settings-mobile-overview').isVisible()).toBe(true)
    expect(settings.boardShowGrid).toBe(false)
    expect(settings.boardLayoutDensity).toBe('wide')

    await setMobile(false)
    expect(wrapper.find('.settings-mobile-overview').exists()).toBe(false)
    expect(wrapper.get('#settings-board').isVisible()).toBe(true)
    expect(wrapper.get('[aria-label="Сетка на десктопе"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[aria-label="Плотность авторасстановки"]').text()).toBe('Просторно')
  } finally {
    settings.setBoardShowGrid(true)
    settings.setBoardLayoutDensity('compact')
    wrapper.unmount()
  }
})

it('opens notification settings directly from the shared state on phone', async () => {
  mockSettingsViewport(true)
  const { wrapper } = renderSettings()
  try {
    useState('settings-section').value = 'notifications'
    await flushPromises()
    expect(wrapper.get('#settings-notifications').isVisible()).toBe(true)
    expect(wrapper.find('.settings-mobile-overview').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[aria-label="Настройки уведомлений"]').element)
    await wrapper.get('.settings-mobile-back button').trigger('click')
    expect(wrapper.get('.settings-mobile-overview').isVisible()).toBe(true)
  } finally {
    wrapper.unmount()
  }
})
