import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import HeaderUserMenu from '~/components/base/header/HeaderUserMenu.vue'

describe('HeaderUserMenu', () => {
  it('фокусирует меню и закрывается по Escape даже с кнопки открытия', async () => {
    const wrapper = mount(HeaderUserMenu, { props: { open: false }, attachTo: document.body })
    try {
      const trigger = wrapper.get<HTMLButtonElement>('.profile-btn')
      await wrapper.setProps({ open: true })
      await nextTick()
      expect(document.activeElement).toBe(document.querySelector('.profile-panel'))
      trigger.element.focus()
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      trigger.element.dispatchEvent(event)
      await wrapper.setProps({ open: false })
      expect(event.defaultPrevented).toBe(true)
      expect(wrapper.emitted('toggle')).toHaveLength(1)
      expect(document.activeElement).toBe(trigger.element)
    } finally {
      wrapper.unmount()
    }
  })
  it('открывает настройки и профиль без пункта Тими и без выхода', async () => {
    const wrapper = mount(HeaderUserMenu, { props: { open: false, name: 'Тестовый пользователь', settingsActive: true }, attachTo: document.body })
    try {
      await wrapper.setProps({ open: true })
      await nextTick()
      const panel = document.querySelector<HTMLElement>('.profile-panel')!
      expect(panel.textContent).toContain('Тестовый пользователь')
      const settings = panel.querySelector<HTMLButtonElement>('[data-tour="profile-settings"]')!
      expect(settings.getAttribute('aria-current')).toBe('page')
      settings.click()
      panel.querySelector<HTMLButtonElement>('[data-tour="profile-account"]')!.click()
      expect(panel.querySelector('[data-tour="header-timi"]')).toBeNull()
      expect(Array.from(panel.querySelectorAll('.panel-actions button'), button => button.textContent?.trim())).toEqual(['Профиль', 'Настройки'])
      expect(panel.querySelector('.profile-logout button')?.textContent?.trim()).toBe('Выйти')
      expect(wrapper.emitted('open-settings')).toHaveLength(1)
      expect(wrapper.emitted('open-profile')).toHaveLength(1)
      expect(wrapper.emitted('open-timi')).toBeUndefined()
      expect(wrapper.emitted('logout')).toBeUndefined()
    } finally { wrapper.unmount() }
  })

})
