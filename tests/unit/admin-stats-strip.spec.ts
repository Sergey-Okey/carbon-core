import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AdminStatsStrip from '~/components/admin/AdminStatsStrip.vue'

const items = [
  { id: 'users', label: 'Пользователи', value: 1284, note: 'всего аккаунтов', tone: 'ok' as const },
  { id: 'active', label: 'Активные', value: 312, note: 'за неделю' },
  { id: 'errors', label: 'Ошибки', value: 7, note: 'за сутки', tone: 'bad' as const },
]

describe('AdminStatsStrip', () => {
  it('рендерит все элементы в порядке props', () => {
    const wrapper = mount(AdminStatsStrip, { props: { items } })

    const cells = wrapper.findAll('.admin-summary__cell')
    expect(cells).toHaveLength(3)
    expect(cells.map((cell) => cell.get('.admin-summary__label').text())).toEqual([
      'Пользователи',
      'Активные',
      'Ошибки',
    ])
    expect(cells.map((cell) => cell.get('.admin-summary__value').text())).toEqual([
      '1284',
      '312',
      '7',
    ])
  })

  it('выводит числовое значение как есть, без разделителей и сокращений', () => {
    const wrapper = mount(AdminStatsStrip, {
      props: { items: [{ id: 'total', label: 'Всего', value: 1284 }] },
    })

    expect(wrapper.get('.admin-summary__value').text()).toBe('1284')
  })

  it('показывает точку тона с классом is-<tone>, когда tone задан', () => {
    const wrapper = mount(AdminStatsStrip, { props: { items } })

    const dots = wrapper.findAll('.admin-summary__dot')
    expect(dots).toHaveLength(2)
    expect(dots[0].classes()).toContain('is-ok')
    expect(dots[1].classes()).toContain('is-bad')
    expect(dots[0].attributes('aria-hidden')).toBe('true')
  })

  it('не рисует точку и текстовую пометку тона, когда tone не задан', () => {
    const wrapper = mount(AdminStatsStrip, {
      props: { items: [{ id: 'neutral', label: 'Нейтрально', value: 1, note: 'без статуса' }] },
    })

    expect(wrapper.find('.admin-summary__dot').exists()).toBe(false)
    expect(wrapper.find('.admin-summary__tone').exists()).toBe(false)
    expect(wrapper.get('.admin-summary__note').text()).toBe('без статуса')
  })

  it('дублирует тон текстом: «норма» для ok и «критично» для bad', () => {
    const wrapper = mount(AdminStatsStrip, { props: { items } })

    const okNote = wrapper.findAll('.admin-summary__note')[0]
    const badNote = wrapper.findAll('.admin-summary__note')[2]

    expect(okNote.text()).toContain('норма')
    expect(badNote.text()).toContain('критично')
    expect(okNote.find('.admin-summary__tone').classes()).toContain('is-ok')
    expect(badNote.find('.admin-summary__tone').classes()).toContain('is-bad')
  })

  it('пробрасывает columns в CSS-переменную --admin-summary-cols на корне', () => {
    const wrapper = mount(AdminStatsStrip, { props: { items, columns: 3 } })

    expect(wrapper.element.style.getPropertyValue('--admin-summary-cols')).toBe('3')
    expect(wrapper.attributes('style')).toContain('--admin-summary-cols: 3')
  })

  it('по умолчанию ставит 4 колонки', () => {
    const wrapper = mount(AdminStatsStrip, { props: { items } })

    expect(wrapper.element.style.getPropertyValue('--admin-summary-cols')).toBe('4')
  })
})
