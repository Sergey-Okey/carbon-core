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
})
