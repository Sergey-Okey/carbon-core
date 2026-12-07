import { describe, expect, it } from 'vitest'
import {
  groupHolidayRanges,
  holidayCountryName,
  holidaysInMonth,
  inferHolidayCountry,
  resolveHolidayCountry,
  type CalendarHoliday,
} from '~/utils/calendarHolidays'

const HOLIDAYS: CalendarHoliday[] = [
  { month: 0, day: 1, title: 'Новый год' },
  { month: 0, day: 2, title: 'Новогодние каникулы' },
  { month: 0, day: 3, title: 'Новогодние каникулы' },
  { month: 0, day: 4, title: 'Новогодние каникулы' },
  { month: 0, day: 5, title: 'Новогодние каникулы' },
  { month: 0, day: 6, title: 'Новогодние каникулы' },
  { month: 0, day: 7, title: 'Рождество Христово' },
  { month: 0, day: 8, title: 'Новогодние каникулы' },
  { month: 4, day: 1, title: 'Праздник Весны и Труда' },
  { month: 4, day: 9, title: 'День Победы' },
]

describe('holidaysInMonth', () => {
  it('keeps only holidays for the selected month', () => {
    expect(holidaysInMonth(HOLIDAYS, 4)).toEqual([
      { month: 4, day: 1, title: 'Праздник Весны и Труда' },
      { month: 4, day: 9, title: 'День Победы' },
    ])
    expect(holidaysInMonth(HOLIDAYS, 11)).toEqual([])
  })
})

describe('holiday country preference', () => {
  it('suggests a supported browser-locale region and falls back to Russia', () => {
    expect(inferHolidayCountry(['en-GB', 'ru-RU'], ['RU', 'GB'])).toBe('GB')
    expect(inferHolidayCountry(['en'], ['US', 'RU'])).toBe('RU')
    expect(inferHolidayCountry(['invalid_locale'], ['US', 'CA'])).toBe('CA')
  })

  it('keeps a valid saved override and discards an unsupported one', () => {
    expect(resolveHolidayCountry('US', ['RU', 'US'], ['ru-RU'])).toBe('US')
    expect(resolveHolidayCountry('XX', ['RU', 'US'], ['en-US'])).toBe('US')
  })

  it('formats the country name in the requested locale', () => {
    expect(holidayCountryName('US', 'en')).toBe('United States')
    expect(holidayCountryName('US', 'invalid_locale')).toBe('US')
  })
})

describe('groupHolidayRanges', () => {
  it('groups adjacent days with the same name', () => {
    const january = groupHolidayRanges(holidaysInMonth(HOLIDAYS, 0))
    const holidays = january.find((range) => range.from.title === 'Новогодние каникулы')
    expect(holidays?.from.day).toBe(2)
    expect(holidays?.to.day).toBe(6)
    expect(holidays?.days).toBe(5)
  })

  it('does not group across a gap or another holiday', () => {
    const january = groupHolidayRanges(holidaysInMonth(HOLIDAYS, 0))
    const ranges = january.filter((range) => range.from.title === 'Новогодние каникулы')
    expect(ranges).toHaveLength(2)
    expect(ranges[1]?.from.day).toBe(8)
    expect(ranges[1]?.days).toBe(1)
  })

  it('keeps single holidays separate and sorts dates', () => {
    const may = groupHolidayRanges([
      { month: 4, day: 9, title: 'День Победы' },
      { month: 4, day: 1, title: 'Праздник Весны и Труда' },
    ])
    expect(may.map((range) => range.from.title)).toEqual([
      'Праздник Весны и Труда',
      'День Победы',
    ])
    expect(may.every((range) => range.days === 1)).toBe(true)
  })
})
