import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useState } from '#app'
import SettingsPanel from '~/components/settings/SettingsPanel.vue'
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
