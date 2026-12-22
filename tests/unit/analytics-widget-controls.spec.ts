import { DOMWrapper, shallowMount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { expect, it } from 'vitest'
import AnalyticsPanel from '~/components/analytics/AnalyticsPanel.vue'
import { useSettingsStore } from '~/stores/settings.store'

it('keeps the catalog open for hide and restore, even when all widgets are visible', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const settings = useSettingsStore()
  expect(settings.hiddenWidgets).toEqual([])
  const wrapper = shallowMount(AnalyticsPanel, {
    attachTo: document.body,
    global: {
      plugins: [pinia],
      stubs: { AppModal: false, AppButton: false },
      renderStubDefaultSlot: true,
    },
  })
  try {
    const trigger = wrapper.get('button[aria-label="Управление виджетами"]')
    expect(trigger.attributes('disabled')).toBeUndefined()
    await trigger.trigger('click')
    const getAction = (label: string) => {
      const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)
      expect(button).not.toBeNull()
      return new DOMWrapper(button!)
    }
    await getAction('Скрыть виджет «Выполнения»').trigger('click')
    expect(settings.hiddenWidgets).toContain('activity')
    await getAction('Показать виджет «Выполнения»').trigger('click')
    expect(settings.hiddenWidgets).not.toContain('activity')
    expect(trigger.attributes('aria-expanded')).toBe('true')
  } finally {
    wrapper.unmount()
  }
})