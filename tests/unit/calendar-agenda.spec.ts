import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import CalendarDayPanel from '~/components/calendar/CalendarDayPanel.vue'
import CalendarSideCards from '~/components/calendar/CalendarSideCards.vue'
import type { Task } from '~/types/task.types'

const day = '2026-12-18'
const task: Task = {
  id: 'task-1', title: 'Проверить макет', description: 'Сверить отступы',
  type: 'TASK_DAY', tagIds: [], done: false, targetTime: '09:30',
  createdAt: 0, updatedAt: 0,
}
const event = {
  id: 'event-1', title: 'Созвон', time: '10:00', dateKey: day, createdAt: 0, updatedAt: 0,
}

describe('calendar agenda', () => {
  it('shows day details and keeps task, event and habit actions wired', async () => {
    const wrapper = mount(CalendarDayPanel, {
      props: {
        date: new Date(2026, 11, 18), dateKey: day, todayKey: day, isToday: true,
        tasks: [task], events: [event], overdueCount: 0, globalOverdueCount: 0,
        habits: [{ id: 'habit-1', title: 'Чтение', done: false, streak: 3 }],
      },
      global: { plugins: [createPinia()], stubs: { AppDatePicker: true } },
    })
    try {
      expect(wrapper.get('.day-panel__date time').text()).toBe('18 декабря')
      expect(wrapper.findAll('section h4').map(group => group.text())).toEqual(['Задачи', 'События', 'Привычки'])
      const [tasksToggle, dayEventsToggle, habitsToggle] = wrapper.findAll('section h4 button')
      const body = (toggle: typeof tasksToggle) => wrapper.get('[id="' + toggle.attributes('aria-controls') + '"]')
      expect([tasksToggle, dayEventsToggle, habitsToggle].map(toggle => toggle.attributes('aria-expanded'))).toEqual(['false', 'false', 'false'])
      await tasksToggle.trigger('click')
      expect(tasksToggle.attributes('aria-expanded')).toBe('true')
      await tasksToggle.trigger('click')
      expect(tasksToggle.attributes('aria-expanded')).toBe('false')
      expect((body(tasksToggle).element as HTMLElement).style.display).toBe('none')
      expect((body(dayEventsToggle).element as HTMLElement).style.display).toBe('none')
      expect((body(habitsToggle).element as HTMLElement).style.display).toBe('none')
      await wrapper.get('button[aria-label="Добавить задачу"]').trigger('click')
      expect(tasksToggle.attributes('aria-expanded')).toBe('false')
      await tasksToggle.trigger('click')
      expect((body(tasksToggle).element as HTMLElement).style.display).not.toBe('none')
      await wrapper.get('button[aria-label="Выполнить задачу «Проверить макет»"]').trigger('click')
      await wrapper.get('button[aria-label^="Показать сведения о задаче"]').trigger('click')
      expect(wrapper.get('.task-entry .calendar-item-card__details').text()).toContain('Сверить отступы')
      await dayEventsToggle.trigger('click')
      await habitsToggle.trigger('click')
      await wrapper.get('button[aria-label="Изменить событие «Созвон»"]').trigger('click')
      await wrapper.get('button[aria-label^="Отметить привычку"]').trigger('click')
      expect(wrapper.emitted('add-task')).toEqual([[day]])
      expect(wrapper.emitted('toggle-task')).toEqual([['task-1']])
      expect(wrapper.emitted('edit-event')).toEqual([['event-1']])
      expect(wrapper.emitted('toggle-habit')).toEqual([['habit-1', day]])
    } finally {
      wrapper.unmount()
    }
  })


  it('shows selected habit date for future days and exposes the full long task title', async () => {
    const future = '2026-12-19'
    const longTitle = 'Очень длинное название задачи, которая не должна расширять карточку на несколько строк'
    const wrapper = mount(CalendarDayPanel, {
      props: {
        date: new Date(2026, 11, 19), dateKey: future, todayKey: day, isToday: false,
        tasks: [{ ...task, title: longTitle, done: true }], events: [],
        overdueCount: 0, globalOverdueCount: 0,
        habits: [{ id: 'habit-1', title: 'Чтение', done: false, streak: 3 }],
      },
      global: { plugins: [createPinia()], stubs: { AppDatePicker: true } },
    })
    try {
      const title = wrapper.get('.calendar-item-card__title--button')
      expect(title.attributes('data-tooltip')).toContain(longTitle)
      expect(title.get('.calendar-item-card__title-text').attributes('data-tooltip')).toBe(longTitle)
      expect(title.attributes('aria-label')).toContain(longTitle)
      expect(wrapper.get('.habit-date time').attributes('datetime')).toBe(future)
      expect(wrapper.get('.habit-date time').text()).toContain('19 декабря')
      expect(wrapper.get('button.habit-row').attributes('disabled')).toBeDefined()
      await wrapper.get('button.habit-row').trigger('click')
      expect(wrapper.emitted('toggle-habit')).toBeUndefined()
    } finally { wrapper.unmount() }
  })
  it('keeps only holidays in the month sidebar, without duplicate events', async () => {
    const wrapper = mount(CalendarSideCards, {
      props: {
        monthKey: '2026-12',
        holidays: [], nextYearHolidays: [], holidaysLoading: false, holidaysError: false,
      },
    })
    try {
      const sections = wrapper.findAll('button.side-card__toggle')
      expect(sections).toHaveLength(1)
      const holidays = sections[0]!
      expect(holidays.text()).toContain('Праздники')
      expect(holidays.attributes('aria-expanded')).toBe('false')
      await holidays.trigger('click')
      expect(holidays.attributes('aria-expanded')).toBe('true')
      expect(wrapper.find('.side-card__timeline').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })
  it('labels the January preview explicitly when December has no holidays', async () => {
    const wrapper = mount(CalendarSideCards, {
      props: {
        monthKey: '2026-12', holidays: [],
        nextYearHolidays: [{ month: 0, day: 1, title: 'Новый год' }],
        holidaysLoading: false, holidaysError: false,
      },
    })
    try {
      const toggle = wrapper.get('button.side-card__toggle')
      expect(toggle.text()).toContain('Праздники января 2027')
      await toggle.trigger('click')
      expect(wrapper.text()).toContain('Новый год')
      await wrapper.setProps({ monthKey: '2027-01', holidays: [{ month: 0, day: 1, title: 'Новый год' }], nextYearHolidays: [] })
      expect(toggle.text()).toBe('Праздники')
    } finally { wrapper.unmount() }
  })

})


it('reveals saved events on explicit open request but preserves deliberate collapse between saves', async () => {
  const wrapper = mount(CalendarDayPanel, {
    props: { date: new Date(2026, 11, 18), dateKey: day, todayKey: day, isToday: true,
      tasks: [], events: [], habits: [], overdueCount: 0, globalOverdueCount: 0, eventOpenRequest: 0 },
    global: { plugins: [createPinia()], stubs: { AppDatePicker: true } },
  })
  try {
    const group = wrapper.findAll('section h4 button').find(button => button.text().includes('События'))!
    expect(group.attributes('aria-expanded')).toBe('false')
    await wrapper.setProps({ events: [event], eventOpenRequest: 1 })
    expect(group.attributes('aria-expanded')).toBe('true')
    await group.trigger('click')
    expect(group.attributes('aria-expanded')).toBe('false')
    await wrapper.setProps({ events: [{ ...event, title: 'Updated' }] })
    expect(group.attributes('aria-expanded')).toBe('false')
    await wrapper.setProps({ eventOpenRequest: 2 })
    expect(group.attributes('aria-expanded')).toBe('true')
  } finally { wrapper.unmount() }
})
