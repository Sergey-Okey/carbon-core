import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TimiMessage from '~/components/ai/TimiMessage.vue'
import TimiDockStatus from '~/components/ai/TimiDockStatus.vue'
import TimiActionSummary from '~/components/ai/TimiActionSummary.vue'
import TimiReport from '~/components/ai/TimiReport.vue'
import { timiActionPresentation } from '~/utils/timiActionStatus'
import type { TimiActionReport, TimiMessage as Message } from '~/composables/useTimi'

const actions: TimiActionReport[] = [{ id: 'a', kind: 'add', text: 'Создан этап', boardChange: true }]
const response: Message = { id: 'm', role: 'agent', text: 'Сохранение на сервере не подтверждено.', actions, receiptStatus: 'pending' }

describe('Timi action receipt presentation', () => {
  it('does not claim confirmation for locally successful rows without a verified server receipt', async () => {
    const wrapper = mount(TimiActionSummary, { props: { actions, receiptStatus: 'pending' } })
    expect(wrapper.text()).toContain('Сохранение не подтверждено')
    expect(wrapper.text()).not.toContain('Подтверждено:')
    expect(wrapper.text()).toContain('Локально: 1')
    for (const receiptStatus of ['unverifiable', 'expired', undefined] as const) {
      await wrapper.setProps({ receiptStatus })
      expect(wrapper.text()).not.toContain('Подтверждено:')
    }
    await wrapper.setProps({ receiptStatus: 'verified' })
    expect(wrapper.text()).toContain('Подтверждено: 1')
    wrapper.unmount()
  })

  it('keeps the compact and expanded report honest through pending, verified and partial results', async () => {
    const report = mount(TimiReport, { props: { actions, receiptStatus: 'pending' } })
    expect(report.get('h2').text()).toBe('Сохранение не подтверждено')
    expect(timiActionPresentation(actions, 'pending').compactHeading).toBe('Не подтверждено')
    expect(timiActionPresentation(actions).compactHeading).toBe('Локально')
    expect(timiActionPresentation(actions, 'verified').compactHeading).toBe('На доске')
    await report.setProps({ receiptStatus: 'verified' })
    expect(report.get('h2').text()).toBe('Изменения сохранены')
    await report.setProps({ actions: [...actions, { id: 'b', kind: 'warn', text: 'Не выполнено' }] })
    expect(report.get('h2').text()).toBe('Изменения сохранены частично')
    report.unmount()
  })

  it('propagates receipt state through chat and dock summaries', async () => {
    const chat = mount(TimiMessage, { props: { message: response }, global: { stubs: { TimiAvatar: true } } })
    expect(chat.get('.timi-action-summary').text()).toContain('Сохранение не подтверждено')
    expect(chat.get('.timi-action-summary').text()).not.toContain('Подтверждено:')
    chat.unmount()
    const dock = mount(TimiDockStatus, { props: { result: response.text, busy: false, failed: false, actions, receiptStatus: 'pending' } })
    expect(dock.get('.timi-action-summary').text()).toContain('Сохранение не подтверждено')
    await dock.setProps({ receiptStatus: 'verified' })
    expect(dock.get('.timi-action-summary').text()).toContain('Подтверждено: 1')
    dock.unmount()
  })
})
