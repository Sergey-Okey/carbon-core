import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import HeaderBrand from '~/components/base/header/HeaderBrand.vue'
import TimiMessage from '~/components/ai/TimiMessage.vue'
import TimiDockStatus from '~/components/ai/TimiDockStatus.vue'

describe('COF consistent Timi and header layout', () => {
  it('renders only the proper brand label even before styles load', async () => {
    const header = mount(HeaderBrand, { props: { compact: true } })
    expect(header.text()).toBe('COF')
    expect(header.findAll('.header-brand__text')).toHaveLength(1)
    expect(header.get('img').attributes('width')).toBe('32')
    await header.setProps({ compact: false })
    expect(header.text()).toBe('COF Board')
    header.unmount()
  })

  it('renders the mobile assistant signature and response once in the same message group', () => {
    const message = mount(TimiMessage, {
      props: { mobileWorkspace: true, message: { id: 'm', role: 'agent', text: '## Главное\nСделаем по шагам.' } },
      global: { stubs: { TimiAvatar: { template: '<span data-avatar="true" />' }, TimiWidget: true } },
    })
    expect(message.find('.timi-message__sign [data-avatar]').exists()).toBe(true)
    expect(message.get('.timi-message__bubble h3').text()).toBe('Главное')
    expect(message.findAll('.timi-message__sign')).toHaveLength(1)
    message.unmount()
  })

  it('renders a Timi orb in the desktop dock instead of the generic status dot', () => {
    const dock = mount(TimiDockStatus, {
      props: { result: '## Следующий шаг', busy: false, failed: false },
      global: { stubs: { TimiAvatar: { template: '<span data-avatar="true" />' }, TimiWidget: true, TimiLiveWidgets: true } },
    })
    expect(dock.find('.dock-status__avatar [data-avatar]').exists()).toBe(true)
    expect(dock.get('.dock-status__text h3').text()).toBe('Следующий шаг')
    expect(dock.find('.dock-status__result > i').exists()).toBe(false)
    dock.unmount()
  })
})
