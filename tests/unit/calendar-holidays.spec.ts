import { describe, expect, it } from 'vitest'
import { holidaysInMonth } from '~/utils/calendarHolidays'

describe('holidaysInMonth', () => {
  it('возвращает только праздники запрошенного месяца', () => {
    const december = holidaysInMonth(11)
    expect(december).toEqual([])
  })

  it('январь содержит Новый год и Рождество', () => {
    const january = holidaysInMonth(0)
    expect(january.map((holiday) => holiday.title)).toContain('Новый год')
    expect(january.map((holiday) => holiday.title)).toContain('Рождество Христово')
  })

  it('у каждой даты день лежит в пределах месяца', () => {
    for (let month = 0; month < 12; month += 1) {
      for (const holiday of holidaysInMonth(month)) {
        expect(holiday.day).toBeGreaterThanOrEqual(1)
        expect(holiday.day).toBeLessThanOrEqual(31)
        expect(holiday.month).toBe(month)
      }
    }
  })

  it('даты не повторяются внутри месяца', () => {
    for (let month = 0; month < 12; month += 1) {
      const days = holidaysInMonth(month).map((holiday) => holiday.day)
      expect(new Set(days).size).toBe(days.length)
    }
  })
})
