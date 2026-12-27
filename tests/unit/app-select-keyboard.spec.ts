import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import AppSelect from '~/components/ui/forms/AppSelect.vue'

const options = [
  { value: 'a', label: 'Первый' },
  { value: 'b', label: 'Недоступный', disabled: true },
  { value: 'c', label: 'Третий' },
]
const keydown = (target: EventTarget, key: string, init?: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

describe('AppSelect keyboard', () => {
  it('фокусируется на доступном варианте, пропускает disabled, выбирает Enter и возвращает фокус', async () => {
    const wrapper = mount(AppSelect, { props: { modelValue: 'b', options }, attachTo: document.body })
    try {
      const trigger = wrapper.get<HTMLButtonElement>('.select-trigger')
      await trigger.trigger('click')
      await nextTick()
      expect(document.activeElement?.textContent?.trim()).toBe('Первый')
      keydown(document.activeElement!, 'ArrowDown')
      expect(document.activeElement?.textContent?.trim()).toBe('Третий')
      keydown(document.activeElement!, 'Home')
      expect(document.activeElement?.textContent?.trim()).toBe('Первый')
      keydown(document.activeElement!, 'End')
      keydown(document.activeElement!, 'Enter')
      expect(wrapper.emitted('update:modelValue')).toEqual([['c']])
      expect(document.activeElement).toBe(trigger.element)
    } finally { wrapper.unmount() }
  })

  it('Tab из телепортированного списка продолжает движение внутри модального окна', async () => {
    const modal = document.createElement('section')
    modal.className = 'app-modal'
    const before = document.createElement('button')
    const after = document.createElement('button')
    modal.append(before)
    document.body.append(modal)
    const wrapper = mount(AppSelect, { props: { modelValue: 'a', options }, attachTo: modal })
    modal.append(after)
    try {
      const trigger = wrapper.get<HTMLButtonElement>('.select-trigger')
      // happy-dom does not compute layout, but the modal focus trap checks visibility.
      for (const control of [before, trigger.element, after]) {
        Object.defineProperty(control, 'offsetWidth', { configurable: true, value: 100 })
      }
      await trigger.trigger('click')
      await nextTick()
      expect(keydown(document.activeElement!, 'Tab').defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(after)
      await nextTick()
      await trigger.trigger('click')
      await nextTick()
      expect(keydown(document.activeElement!, 'Tab', { shiftKey: true }).defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(before)
    } finally { wrapper.unmount(); modal.remove() }
  })

  it('Escape закрывает только список и возвращает фокус', async () => {
    const wrapper = mount(AppSelect, { props: { modelValue: 'a', options }, attachTo: document.body })
    const outside = document.createElement('button')
    document.body.append(outside)
    try {
      const trigger = wrapper.get<HTMLButtonElement>('.select-trigger')
      await trigger.trigger('click')
      await nextTick()
      const event = keydown(document.activeElement!, 'Escape')
      await nextTick()
      expect(event.defaultPrevented).toBe(true)
      expect(trigger.attributes('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger.element)
      await trigger.trigger('click')
      await nextTick()
      // Outside pointer dismisses without taking focus from that control.
      outside.focus()
      outside.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      await nextTick()
      expect(document.activeElement).toBe(outside)
      expect(trigger.attributes('aria-expanded')).toBe('false')
    } finally { wrapper.unmount(); outside.remove() }
  })
})
