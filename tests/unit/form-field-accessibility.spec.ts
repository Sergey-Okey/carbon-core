import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { describe, it, expect } from 'vitest'
import AppFormField from '../../components/ui/forms/AppFormField.vue'
import AppInput from '../../components/ui/primitives/AppInput.vue'

describe('shared form accessibility contract', () => {
  it('passes the email keyboard and aria-required without enabling browser validation', () => {
    const wrapper = mount(AppInput, { props: { id: 'auth-email', inputmode: 'email', type: 'text', autocomplete: 'username' }, attrs: { 'aria-required': 'true' } })
    const input = wrapper.get<HTMLInputElement>('input')
    expect(input.attributes('inputmode')).toBe('email')
    expect(input.attributes('aria-required')).toBe('true')
    expect(input.attributes('autocomplete')).toBe('username')
    expect(input.element.type).toBe('text')
    expect(input.element.required).toBe(false)
    wrapper.unmount()
  })
  it('associates the hint and replaces it with an announced error', async () => {
    const wrapper = mount(AppFormField, {
      props: { label: 'Название', forId: 'target', hint: 'Подсказка' },
      slots: { default: () => [h(AppInput, { id: 'target', ariaDescribedby: 'other-info' }), h(AppInput, { id: 'second' })] },
    })
    const input = wrapper.get('#target')
    const message = wrapper.get('.field-message')
    expect(wrapper.get('label').attributes('for')).toBe('target')
    expect(input.attributes('aria-describedby')?.split(' ')).toEqual(['other-info', message.attributes('id')])
    expect(input.attributes('aria-invalid')).toBeUndefined()
    expect(wrapper.get('#second').attributes('aria-describedby')).toBeUndefined()
    await wrapper.setProps({ error: 'Ошибка' })
    expect(wrapper.get('.field-message').attributes('role')).toBe('alert')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#second').attributes('aria-invalid')).toBeUndefined()
    await wrapper.setProps({ error: undefined, hint: undefined })
    expect(input.attributes('aria-describedby')).toBe('other-info')
    expect(input.attributes('aria-invalid')).toBeUndefined()
  })
})
