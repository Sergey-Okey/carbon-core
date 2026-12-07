import { onMounted, ref, watch, type Ref } from 'vue'
import type { CalendarHolidayResponse } from '~/types/calendarHoliday.types'
import { resolveHolidayCountry, type CalendarHoliday } from '~/utils/calendarHolidays'

const COUNTRY_STORAGE_KEY = 'cof-calendar-holiday-country'

export function useCalendarHolidays(year: Readonly<Ref<number>>) {
  const country = ref('RU')
  const locale = ref('ru-RU')
  const countries = ref<string[]>([])
  const holidays = ref<CalendarHoliday[]>([])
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
    try {
      const countryData = await requestHolidays(year.value)
      if (currentRequest !== requestId) return
      countries.value = countryData.countries
      country.value = resolveHolidayCountry(readSavedCountry(), countries.value, navigator.languages)
      saveCountry(country.value)
      locale.value = navigator.language || locale.value
      const holidayData = await requestHolidays(year.value, country.value)
      if (currentRequest !== requestId) return
      holidays.value = holidayData.holidays
      countries.value = holidayData.countries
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
    try {
      const data = await requestHolidays(requestedYear, country.value)
      if (currentRequest !== requestId) return
      holidays.value = data.holidays
      countries.value = data.countries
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

  watch(year, (nextYear) => {
    if (!initialized.value) return
    if (countries.value.length) void loadYear(nextYear)
    else void initialize()
  })

  return { country, locale, countries, holidays, loading, error, selectCountry, retry }
}
