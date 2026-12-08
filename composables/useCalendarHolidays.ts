import { onMounted, ref, watch, type Ref } from 'vue'
import type { CalendarHolidayResponse } from '~/types/calendarHoliday.types'
import { resolveHolidayCountry, type CalendarHoliday } from '~/utils/calendarHolidays'

const COUNTRY_STORAGE_KEY = 'cof-calendar-holiday-country'

export function useCalendarHolidays(
  year: Readonly<Ref<number>>,
  includeNextYear: Readonly<Ref<boolean>>,
) {
  const country = ref('RU')
  const locale = ref('ru-RU')
  const countries = ref<string[]>([])
  const holidays = ref<CalendarHoliday[]>([])
  const nextYearHolidays = ref<CalendarHoliday[]>([])
  const loading = ref(true)
  const error = ref(false)
  const initialized = ref(false)
  let requestId = 0

  async function requestHolidays(requestedYear: number, requestedCountry?: string) {
    const response = await $fetch<CalendarHolidayResponse>('/api/calendar/holidays', {
      query: {
        year: requestedYear,
        ...(requestedCountry ? { country: requestedCountry } : {}),
      },
    })
    if (!Array.isArray(response.countries) || !Array.isArray(response.holidays)) {
      throw new Error('Invalid calendar holiday response')
    }
    return response
  }

  async function requestHolidayYears(requestedYear: number, requestedCountry: string) {
    const previewYear =
      includeNextYear.value && requestedYear < 9999 ? requestedYear + 1 : null
    const [current, next] = await Promise.all([
      requestHolidays(requestedYear, requestedCountry),
      previewYear ? requestHolidays(previewYear, requestedCountry) : Promise.resolve(null),
    ])
    return { current, next }
  }

  function readSavedCountry(): string | null {
    try {
      return localStorage.getItem(COUNTRY_STORAGE_KEY)
    } catch {
      return null
    }
  }

  function saveCountry(code: string): void {
    try {
      localStorage.setItem(COUNTRY_STORAGE_KEY, code)
    } catch {
      // The selected country remains available for this page session.
    }
  }

  async function initialize(): Promise<void> {
    const currentRequest = ++requestId
    loading.value = true
    error.value = false
    holidays.value = []
    nextYearHolidays.value = []
    try {
      const countryData = await requestHolidays(year.value)
      if (currentRequest !== requestId) return
      countries.value = countryData.countries
      country.value = resolveHolidayCountry(readSavedCountry(), countries.value, navigator.languages)
      saveCountry(country.value)
      locale.value = navigator.language || locale.value
      const holidayData = await requestHolidayYears(year.value, country.value)
      if (currentRequest !== requestId) return
      holidays.value = holidayData.current.holidays
      nextYearHolidays.value = holidayData.next?.holidays ?? []
      countries.value = holidayData.current.countries
    } catch {
      if (currentRequest === requestId) error.value = true
    } finally {
      if (currentRequest === requestId) {
        loading.value = false
        initialized.value = true
      }
    }
  }

  async function loadYear(requestedYear: number): Promise<void> {
    const currentRequest = ++requestId
    loading.value = true
    error.value = false
    holidays.value = []
    nextYearHolidays.value = []
    try {
      const data = await requestHolidayYears(requestedYear, country.value)
      if (currentRequest !== requestId) return
      holidays.value = data.current.holidays
      nextYearHolidays.value = data.next?.holidays ?? []
      countries.value = data.current.countries
    } catch {
      if (currentRequest === requestId) error.value = true
    } finally {
      if (currentRequest === requestId) loading.value = false
    }
  }

  function selectCountry(code: string): void {
    if (!countries.value.includes(code) || country.value === code) return
    country.value = code
    saveCountry(code)
    void loadYear(year.value)
  }

  function retry(): void {
    if (countries.value.length) void loadYear(year.value)
    else void initialize()
  }

  onMounted(() => {
    locale.value = navigator.language || locale.value
    void initialize()
  })

  watch([year, includeNextYear], ([nextYear]) => {
    if (!initialized.value) return
    if (countries.value.length) void loadYear(nextYear)
    else void initialize()
  })

  return {
    country,
    locale,
    countries,
    holidays,
    nextYearHolidays,
    loading,
    error,
    selectCountry,
    retry,
  }
}
