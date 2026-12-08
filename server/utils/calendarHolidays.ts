import Holidays, { type HolidaysTypes } from 'date-holidays'
import type { CalendarHoliday } from '../../utils/calendarHolidays'

export type CalendarHolidayQuery = {
  year: number
  country?: string
}

type HolidayRecord = Pick<HolidaysTypes.Holiday, 'date' | 'name' | 'type'> &
  Partial<Pick<HolidaysTypes.Holiday, 'start' | 'end'>>

const SUPPORTED_COUNTRIES = new Set(Object.keys(new Holidays().getCountries()))

export function getCalendarHolidayCountries(): string[] {
  return [...SUPPORTED_COUNTRIES].sort()
}

export function parseCalendarHolidayQuery(
  query: Record<string, unknown>,
): CalendarHolidayQuery | null {
  if (Object.keys(query).some((key) => key !== 'year' && key !== 'country')) return null

  const yearValue = query.year
  if (typeof yearValue !== 'string' || !/^\d{4}$/.test(yearValue)) return null
  const year = Number(yearValue)
  if (year < 1000 || year > 9999) return null

  if (query.country === undefined) return { year }
  if (typeof query.country !== 'string' || !/^[A-Z]{2}$/.test(query.country)) return null
  if (!SUPPORTED_COUNTRIES.has(query.country)) return null

  return { year, country: query.country }
}

export function toCalendarHolidays(records: readonly HolidayRecord[]): CalendarHoliday[] {
  return records.flatMap((holiday) => {
    if (holiday.type !== 'public') return []
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})/.exec(holiday.date)
    if (!dateParts) return []
    const year = Number(dateParts[1])
    const month = Number(dateParts[2]) - 1
    const day = Number(dateParts[3])
    if (month < 0 || month > 11 || day < 1 || day > 31) return []
    const durationMs = holiday.start && holiday.end
      ? holiday.end.getTime() - holiday.start.getTime()
      : 0
    const dayCount = Math.max(1, Math.round(durationMs / 86_400_000))

    return Array.from({ length: dayCount }, (_, offset) =>
      new Date(Date.UTC(year, month, day + offset))
    )
      .filter((date) => date.getUTCFullYear() === year)
      .map((date) => ({
        month: date.getUTCMonth(),
        day: date.getUTCDate(),
        title: holiday.name,
      }))
  })
}

export function getPublicCalendarHolidays(country: string, year: number): CalendarHoliday[] {
  const holidays = new Holidays(country, { types: ['public'], languages: ['ru'] })
  return toCalendarHolidays(holidays.getHolidays(year, 'ru'))
}
