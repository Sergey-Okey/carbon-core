import { describe, expect, it } from 'vitest'
import { groupHolidayRanges, holidaysInMonth } from '~/utils/calendarHolidays'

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

describe('groupHolidayRanges', () => {
  it('склеивает подряд идущие дни с одинаковым названием', () => {
    const january = groupHolidayRanges(holidaysInMonth(0))
    const holidays = january.find((range) => range.from.title === 'Новогодние каникулы')
    expect(holidays?.from.day).toBe(2)
    expect(holidays?.to.day).toBe(6)
    expect(holidays?.days).toBe(5)
  })

  it('разрыв в датах не склеивает диапазон через голову', () => {
    // Каникулы 2–6 и 8 не сливаются в 2–8: седьмого — Рождество.
    const january = groupHolidayRanges(holidaysInMonth(0))
    const second = january.filter((range) => range.from.title === 'Новогодние каникулы')
    expect(second).toHaveLength(2)
    expect(second[1]?.from.day).toBe(8)
    expect(second[1]?.days).toBe(1)
  })

  it('одиночные праздники остаются отдельными плашками', () => {
    const may = groupHolidayRanges(holidaysInMonth(4))
    expect(may.map((range) => range.from.title)).toEqual([
      'Праздник Весны и Труда',
      'День Победы',
    ])
    expect(may.every((range) => range.days === 1)).toBe(true)
  })

  it('порядок дат восстанавливается сортировкой', () => {
    const ranges = groupHolidayRanges([
      { month: 4, day: 9, title: 'День Победы' },
      { month: 4, day: 1, title: 'Праздник Весны и Труда' },
    ])
    expect(ranges[0]?.from.day).toBe(1)
    expect(ranges[1]?.from.day).toBe(9)
  })
})
