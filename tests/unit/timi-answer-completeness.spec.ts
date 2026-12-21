import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimiDockStatus from '~/components/ai/TimiDockStatus.vue'
import TimiMessage from '~/components/ai/TimiMessage.vue'

const widget = { kind: 'list' as const, title: 'Первые шаги', items: [{ label: 'Определить цель опроса', icon: 'target' }] }

describe('Timi answer completeness', () => {
  it('keeps the dock answer and its supplemental widget visible and forwards actions', async () => {
    const wrapper = mount(TimiDockStatus, {
      props: { result: 'Начни с цели опроса.\n\nДля кого он?', busy: false, failed: false, widget },
      global: { stubs: { TimiWidget: { props: ['widget'], emits: ['action'], template: '<button @click="$emit(\'action\', { index: 0, action: \'complete\' })">{{ widget.items[0].label }}</button>' } } },
    })
    expect(wrapper.text()).toContain('Для кого он?')
    expect(wrapper.text()).toContain('Определить цель опроса')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('widget-action')).toEqual([[{ index: 0, action: 'complete' }]])
    wrapper.unmount()
  })

  it('shows a free-text clarification and does not repeat one already included in the answer', async () => {
    const wrapper = mount(TimiMessage, {
      props: { message: { id: 'm', role: 'agent', text: 'Начни с цели.', question: 'Для кого опрос?' } },
      global: { stubs: { TimiAvatar: true, TimiWidget: true } },
    })
    expect(wrapper.text()).toContain('Для кого опрос?')
    await wrapper.setProps({ message: { id: 'm', role: 'agent', text: 'Для кого опрос?', question: 'Для кого опрос?' } })
    expect(wrapper.findAll('.timi-message__bubble')).toHaveLength(1)
    wrapper.unmount()
  })
})
