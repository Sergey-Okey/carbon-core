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
