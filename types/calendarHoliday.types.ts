import type { CalendarHoliday } from '~/utils/calendarHolidays'

export type CalendarHolidayResponse = {
  year: number
  country: string | null
  countries: string[]
  holidays: CalendarHoliday[]
}
