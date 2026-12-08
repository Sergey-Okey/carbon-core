import { describe, expect, it } from 'vitest'
import {
  getCalendarHolidayCountries,
  getPublicCalendarHolidays,
  parseCalendarHolidayQuery,
  toCalendarHolidays,
} from '~/server/utils/calendarHolidays'

describe('calendar holiday API query', () => {
  it('accepts a year-only country-list request and a supported ISO country', () => {
    expect(parseCalendarHolidayQuery({ year: '2026' })).toEqual({ year: 2026 })
    expect(parseCalendarHolidayQuery({ year: '2026', country: 'US' })).toEqual({
      year: 2026,
      country: 'US',
    })
  })

  it('rejects malformed, unsupported, or extra query parameters', () => {
    expect(parseCalendarHolidayQuery({ year: ['2026'], country: 'US' })).toBeNull()
    expect(parseCalendarHolidayQuery({ year: '2026', country: 'us' })).toBeNull()
    expect(parseCalendarHolidayQuery({ year: '2026', country: 'ZZ' })).toBeNull()
    expect(parseCalendarHolidayQuery({ year: '0001' })).toBeNull()
    expect(parseCalendarHolidayQuery({ year: '2026', region: 'CA' })).toBeNull()
  })

  it('lists only two-letter country identifiers supported by the library', () => {
    const countries = getCalendarHolidayCountries()
    expect(countries).toContain('RU')
    expect(countries).toContain('US')
    expect(countries.every((country) => /^[A-Z]{2}$/.test(country))).toBe(true)
  })
})

describe('public holiday response', () => {
  it('filters non-public holidays and maps dates to calendar entries', () => {
    expect(toCalendarHolidays([
      {
        date: '2026-01-02 00:00:00',
        start: new Date('2026-01-01T21:00:00.000Z'),
        end: new Date('2026-01-06T21:00:00.000Z'),
        name: 'Public',
        type: 'public',
      },
      { date: '2026-01-02 00:00:00', name: 'Bank', type: 'bank' },
      { date: 'not-a-date', name: 'Invalid', type: 'public' },
    ])).toEqual(
      [2, 3, 4, 5, 6].map((day) => ({ month: 0, day, title: 'Public' }))
    )
  })

  it('returns the established Russian holidays from the bundled calendar data', () => {
    const holidays = getPublicCalendarHolidays('RU', 2027)
    expect(holidays).toContainEqual({ month: 0, day: 1, title: 'Новый год' })
    expect(holidays).toContainEqual({ month: 0, day: 6, title: 'Новогодние каникулы' })
  })
})
