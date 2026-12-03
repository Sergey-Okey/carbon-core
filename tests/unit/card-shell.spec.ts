import { describe, expect, it } from 'vitest'
import { markRaw } from 'vue'
import { mount } from '@vue/test-utils'
import CardShell from '~/components/base/CardShell.vue'

describe('CardShell', () => {
  it('собирает шапку из заголовка, подписи и метрики справа', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', subtitle: 'Часы за неделю', aside: '7 дней' },
      slots: { default: '<p class="body-probe">тело</p>' },
    })

    expect(wrapper.get('h2').text()).toBe('Фокус')
    expect(wrapper.get('.card-shell__copy p').text()).toBe('Часы за неделю')
    expect(wrapper.get('.card-shell__aside').text()).toBe('7 дней')
    expect(wrapper.get('.body-probe').text()).toBe('тело')
  })

  it('прячет иконку-чип от скринридера', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', icon: markRaw({ template: '<svg />' }) },
    })

    expect(wrapper.get('.card-shell__icon').attributes('aria-hidden')).toBe('true')
  })

  it('подвал показывает крупную метрику с мелкой подписью', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', metric: '12', metricLabel: 'сессий' },
    })

    expect(wrapper.get('.card-shell__metric').text()).toBe('12')
    expect(wrapper.get('.card-shell__metric-label').text()).toBe('сессий')
  })

  it('загрузка отдаёт скелет, статус и aria-busy вместо содержимого', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', state: 'loading' },
      slots: { default: '<p class="body-probe">тело</p>' },
    })

    expect(wrapper.get('.card-shell__body').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('[role="status"]').text()).toContain('Загружаем данные')
    expect(wrapper.find('.body-probe').exists()).toBe(false)
    expect(wrapper.findAll('.card-shell__bar')).toHaveLength(3)
  })

  it('пустое состояние объясняет причину, а не молчит', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', state: 'empty' },
    })

    expect(wrapper.get('.card-shell__state').text()).toContain('Пока нет данных')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('ошибка объявляется как alert и не притворяется пустотой', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус', state: 'error' },
    })

    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('Не удалось загрузить данные')
    expect(alert.classes()).toContain('card-shell__state--error')
  })

  it('состояние ready отдаёт содержимое без служебных заглушек', () => {
    const wrapper = mount(CardShell, {
      props: { title: 'Фокус' },
      slots: { default: '<p class="body-probe">тело</p>' },
    })

    expect(wrapper.find('.body-probe').exists()).toBe(true)
    expect(wrapper.find('.card-shell__state').exists()).toBe(false)
    expect(wrapper.find('.card-shell__skeleton').exists()).toBe(false)
    expect(wrapper.get('.card-shell__body').attributes('aria-busy')).toBeUndefined()
  })
})
