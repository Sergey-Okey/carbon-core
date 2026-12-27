import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import AnalyticsHourBarChart from '~/components/analytics/widgets/AnalyticsHourBarChart.vue'
import AnalyticsCategoryDistribution from '~/components/analytics/widgets/AnalyticsCategoryDistribution.vue'
import AnalyticsRadarChart from '~/components/analytics/widgets/AnalyticsRadarChart.vue'
import AnalyticsHeatmap from '~/components/analytics/widgets/AnalyticsHeatmap.vue'
import AnalyticsHabitWeek from '~/components/analytics/widgets/AnalyticsHabitWeek.vue'

describe('analytics widget readability', () => {
  it('shows the peak and counts without hover, and only advertises overflow when present', async () => {
    const item = { key: '17', label: '17:00', value: 3, percent: 100 }
    const wrapper = mount(AnalyticsHourBarChart, { props: { items: [item] } })
    try {
      expect(wrapper.get('.bar__value').text()).toBe('3')
      expect(wrapper.get('.hour-bars__hint').text()).toContain('17:00')
      expect(wrapper.find('.hour-bars__scroll-hint').exists()).toBe(false)
      const chart = wrapper.get('.hour-bars__chart')
      Object.defineProperties(chart.element, {
        scrollWidth: { configurable: true, value: 440 },
        clientWidth: { configurable: true, value: 240 },
      })
      await wrapper.setProps({ items: [item, { key: '18', label: '18:00', value: 2, percent: 67 }] })
      await nextTick()
      expect(wrapper.get('.hour-bars__scroll-hint').text()).toContain('Прокрутите')
      expect(chart.attributes('tabindex')).toBe('0')
      Object.defineProperty(chart.element, 'scrollWidth', { configurable: true, value: 240 })
      await wrapper.setProps({ items: [item] })
      await nextTick()
      expect(wrapper.find('.hour-bars__scroll-hint').exists()).toBe(false)
    } finally { wrapper.unmount() }
  })

  it('includes full category labels alongside their exact values', () => {
    const wrapper = mount(AnalyticsCategoryDistribution, {
      props: { items: [{ key: 'week', label: 'Длинное название категории', value: 6 }] },
    })
    expect(wrapper.get('.category-chart__legend').text()).toContain('Длинное название категории')
    expect(wrapper.get('.category-chart__legend strong').text()).toBe('6')
    wrapper.unmount()
  })

  it('matches numbered radar axes with full labels and values', () => {
    const wrapper = mount(AnalyticsRadarChart, {
      props: { items: [{ key: 'work', label: 'Работа над задачами', value: 80 }] },
    })
    expect(wrapper.get('.radar__label-index').text()).toBe('1')
    expect(wrapper.get('.radar__legend').text()).toContain('Работа над задачами')
    expect(wrapper.get('.radar__legend strong').text()).toBe('80%')
    wrapper.unmount()
  })

  it('uses the correct Russian day form for the habit streak and completed days', () => {
    const wrapper = mount(AnalyticsHabitWeek, {
      props: {
        streak: 1,
        days: [{ key: 'today', label: 'пн', shortLabel: '21 дек', count: 1, total: 1, done: true, isToday: true }],
      },
    })
    try {
      expect(wrapper.get('.habit-week__value strong').text()).toBe('1')
      expect(wrapper.get('.habit-week__value span').text()).toBe('день подряд')
      expect(wrapper.get('.habit-week__detail').text()).toContain('серия 1 день')
      expect(wrapper.get('.habit-week__metrics').text()).toContain('1 день')
    } finally { wrapper.unmount() }
  })

  it('retains the complete heatmap summary and accessible day details', async () => {
    const wrapper = mount(AnalyticsHeatmap, {
      props: { days: [{ date: '2026-12-21', label: '21 декабря', shortLabel: '21 дек', count: 4, isToday: true }] },
    })
    expect(wrapper.get('.heatmap__hint').text()).toContain('1 активный день из 30')
    await wrapper.get('button[aria-label="21 декабря: 4 выполнения"]').trigger('focus')
    expect(wrapper.get('.heatmap__hint').text()).toContain('4')
    expect(wrapper.get('.heatmap__hint').text()).toContain('21 декабря')
    wrapper.unmount()
  })
})
