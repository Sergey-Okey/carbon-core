import { createError, defineEventHandler, getQuery } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import {
  getCalendarHolidayCountries,
  getPublicCalendarHolidays,
  parseCalendarHolidayQuery,
} from '../../utils/calendarHolidays'

export default defineEventHandler((event) => {
  enforceRateLimit(event, 'calendar-holidays', 60, 60_000)

  const query = getQuery(event)
  const parsed = parseCalendarHolidayQuery(query)
  if (!parsed) {
    throw createError({ statusCode: 400, statusMessage: 'Недопустимый запрос праздничных дат.' })
  }

  return {
    year: parsed.year,
    country: parsed.country ?? null,
    countries: getCalendarHolidayCountries(),
    holidays: parsed.country ? getPublicCalendarHolidays(parsed.country, parsed.year) : [],
  }
})
