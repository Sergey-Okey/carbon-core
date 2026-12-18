import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import AppChoiceCards from '~/components/ui/forms/AppChoiceCards.vue'
import AppSettingsRow from '~/components/ui/forms/AppSettingsRow.vue'
import AppSegmentedControl from '~/components/ui/navigation/AppSegmentedControl.vue'

const options = [
  { value: 'first', label: 'Первая' },
  { value: 'second', label: 'Вторая', disabled: true },
  { value: 'third', label: 'Третья' },
]

it('keeps focus, selection and the tab stop together when navigating enabled segments', async () => {
  const wrapper = mount(AppSegmentedControl, {
    attachTo: document.body,
    props: { label: 'Группа', modelValue: 'first', options: [...options, { value: 'last', label: 'Последняя' }] },
  })
  try {
    expect(wrapper.get('[role="radiogroup"]').attributes('aria-label')).toBe('Группа')
    const buttons = wrapper.findAll<HTMLButtonElement>('[role="radio"]')
    const values = wrapper.props('options')
    expect(buttons).toHaveLength(4)
    expect(buttons[1].element.disabled).toBe(true)
    buttons[1].element.click()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    buttons[0].element.focus()
    const moves = [
      ['ArrowRight', 2], ['ArrowRight', 3], ['ArrowRight', 0], ['ArrowLeft', 3],
      ['ArrowUp', 2], ['ArrowDown', 3], ['Home', 0], ['End', 3],
    ] as const
    let active = 0
    const events: string[][] = []
    for (const [key, next] of moves) {
      await buttons[active].trigger('keydown', { key })
      events.push([values[next].value])
      expect(wrapper.emitted('update:modelValue')).toEqual(events)
      await wrapper.setProps({ modelValue: values[next].value })
      expect(document.activeElement).toBe(buttons[next].element)
      expect(buttons.map(button => button.element.tabIndex))
        .toEqual(values.map((_, index) => index === next ? 0 : -1))
      expect(buttons.map(button => button.attributes('aria-checked')))
        .toEqual(values.map((_, index) => String(index === next)))
      active = next
    }
  } finally {
    wrapper.unmount()
  }
})

it('keeps an enabled segment reachable if selection disappears and disables the whole group on request', async () => {
  const wrapper = mount(AppSegmentedControl, {
    props: { modelValue: 'missing', options: [options[1], options[0], options[2]] },
  })
  const tabStops = () => wrapper.findAll<HTMLButtonElement>('[role="radio"]').map(button => button.element.tabIndex)
  try {
    expect(tabStops()).toEqual([-1, 0, -1])
    await wrapper.setProps({ modelValue: 'second' })
    expect(tabStops()).toEqual([-1, 0, -1])
    await wrapper.setProps({ disabled: true, modelValue: 'first' })
    expect(tabStops()).toEqual([-1, -1, -1])
    for (const radio of wrapper.findAll<HTMLButtonElement>('[role="radio"]')) {
      expect(radio.element.disabled).toBe(true)
      radio.element.click()
    }
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  } finally {
    wrapper.unmount()
  }
})

it('preserves the control and its accessible context across row layouts', async () => {
  const wrapper = mount(AppSettingsRow, {
    props: { label: 'Группа', hint: 'Описание' },
    slots: { default: '<button type="button">Выбор</button>' },
  })
  try {
    const control = wrapper.get('button').element
    for (const layout of ['inline', 'responsive', 'stack'] as const) {
      await wrapper.setProps({ layout })
      const group = wrapper.get('[role="group"]')
      for (const [attribute, text] of [['aria-labelledby', 'Группа'], ['aria-describedby', 'Описание']]) {
        const id = group.attributes(attribute)
        expect(id).toBeTruthy()
        expect(group.get(`[id="${id}"]`).text()).toBe(text)
      }
      expect(group.get('button').element).toBe(control)
    }
    await wrapper.setProps({ hint: undefined })
    expect(wrapper.get('[role="group"]').attributes('aria-describedby')).toBeUndefined()
  } finally {
    wrapper.unmount()
  }
})

it('uses named native radio buttons and keeps previews out of accessible labels', async () => {
  const wrapper = mount(AppChoiceCards, {
    props: { modelValue: 'first', options: [options[0], options[2]], label: 'Выбор' },
    slots: { preview: '<span>Пример</span>' },
  })
  try {
    const group = wrapper.get('fieldset[aria-label="Выбор"]')
    const radios = group.findAll<HTMLInputElement>('input[type="radio"]')
    expect(radios).toHaveLength(2)
    expect(radios[0].element.name).toBeTruthy()
    expect(radios[1].element.name).toBe(radios[0].element.name)
    expect(radios.map(radio => radio.element.checked)).toEqual([true, false])
    for (const radio of radios) {
      const label = radio.element.closest('label')
      expect(label?.textContent).toContain(options.find(item => item.value === radio.element.value)?.label)
      expect(label?.querySelector('[aria-hidden="true"]')?.textContent).toContain('Пример')
    }
    await radios[1].setValue(true)
    expect(wrapper.emitted('update:modelValue')).toEqual([['third']])
    await wrapper.setProps({ modelValue: 'third' })
    expect(radios.map(radio => radio.element.checked)).toEqual([false, true])
  } finally {
    wrapper.unmount()
  }
})
