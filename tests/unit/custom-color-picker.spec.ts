import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import AppCustomColorPicker from '~/components/ui/forms/AppCustomColorPicker.vue'

it('previews valid HEX without saving, rejects invalid input, and applies a normalized color', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  const wrapper = mount(AppCustomColorPicker, {
    props: { modelValue: '#d6b1c2', inline: true, compact: true },
    attachTo: document.body,
  })
  const panel = () => document.body.querySelector<HTMLFormElement>('form[role="dialog"]')!
  try {
    await wrapper.get('button[aria-label="Свой"]').trigger('click')
    const hex = panel().querySelector<HTMLInputElement>('input[placeholder="#RRGGBB"]')!
    const submit = panel().querySelector<HTMLButtonElement>('button[type="submit"]')!
    expect(hex.value).toBe('#d6b1c2')

    hex.value = 'NOPE'
    hex.dispatchEvent(new Event('input', { bubbles: true }))
    hex.dispatchEvent(new FocusEvent('blur'))
    await flushPromises()
    expect(submit.disabled).toBe(true)
    expect(panel().textContent).toContain('Введите HEX')

    hex.value = 'a4F'
    hex.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    expect(submit.disabled).toBe(false)
    expect(panel().querySelector('[aria-label="Новый цвет: #aa44ff"]')).not.toBeNull()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    panel().dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([['#aa44ff']])
    expect(panel()).toBeNull()
  } finally {
    wrapper.unmount()
  }
})
