import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppDatePicker from '~/components/ui/forms/AppDatePicker.vue'

describe('AppDatePicker', () => {
  it('связывает поле с подписью через id и называет кнопку', () => {
    const wrapper = mount(AppDatePicker, {
      props: { modelValue: '2026-10-12', id: 'due-date', label: 'Дата' },
    })

    const trigger = wrapper.get('.date-trigger')
    expect(trigger.attributes('id')).toBe('due-date')
    expect(trigger.attributes('aria-label')).toContain('Дата')
    expect(trigger.attributes('aria-label')).toContain('2026')
  })

  it('без label оставляет кнопке только видимое значение', () => {
    const wrapper = mount(AppDatePicker, { props: { modelValue: '' } })

    const trigger = wrapper.get('.date-trigger')
    expect(trigger.attributes('id')).toBeUndefined()
    expect(trigger.attributes('aria-label')).toBeUndefined()
    expect(trigger.text()).toContain('Выберите дату')
  })

  it('встроенный календарь не запирает Tab, а всплывающий сохраняет цикл', async () => {
    for (const inline of [true, false]) {
      const wrapper = mount(AppDatePicker, {
        props: { inline, modelValue: '2026-11-10' },
        attachTo: document.body,
      })
      if (!inline) await wrapper.get('.date-trigger').trigger('click')
      const controls = document.body.querySelectorAll<HTMLButtonElement>('.date-popover button:not(:disabled)')
      const last = controls[controls.length - 1]
      last.focus()
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      last.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(!inline)
      if (!inline) expect(document.activeElement).toBe(controls[0])
      wrapper.unmount()
    }
  })

  it('дни позже maxDate неактивны', async () => {
    const wrapper = mount(AppDatePicker, {
      props: { modelValue: '2026-11-10', maxDate: '2026-11-15', label: 'Дата' },
      attachTo: document.body,
    })

    await wrapper.get('.date-trigger').trigger('click')

    const days = [...document.body.querySelectorAll<HTMLButtonElement>('.day-btn')]
    const day = (label: string) => days.find((button) => button.textContent?.trim() === label)

    expect(day('10')?.disabled).toBe(false)
    expect(day('17')?.disabled).toBe(true)

    wrapper.unmount()
  })
})
