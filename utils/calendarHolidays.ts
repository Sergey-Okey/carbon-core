export type CalendarHoliday = {
  month: number
  day: number
  title: string
}

export function holidaysInMonth(holidays: CalendarHoliday[], month: number): CalendarHoliday[] {
  return holidays.filter((holiday) => holiday.month === month)
}

export function inferHolidayCountry(locales: readonly string[], countries: readonly string[]): string {
  const supportedCountries = new Set(countries)
  for (const locale of locales) {
    try {
      const region = new Intl.Locale(locale).region?.toUpperCase()
      if (region && supportedCountries.has(region)) return region
    } catch {
      continue
    }
  }
  if (supportedCountries.has('RU')) return 'RU'
  return [...supportedCountries].sort()[0] ?? 'RU'
}

export function resolveHolidayCountry(
  savedCountry: string | null,
  countries: readonly string[],
  locales: readonly string[],
): string {
  if (savedCountry && countries.includes(savedCountry)) return savedCountry
  return inferHolidayCountry(locales, countries)
}

export function holidayCountryName(country: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? country
  } catch {
    return country
  }
}

export type HolidayRange = {
  from: CalendarHoliday
  to: CalendarHoliday
  days: number
}

// Подряд идущие дни с одинаковым названием — один праздник с диапазоном:
// «Новогодние каникулы» 1–6 — одна строка, а не шесть одинаковых.
export function groupHolidayRanges(holidays: CalendarHoliday[]): HolidayRange[] {
  const sorted = [...holidays].sort((a, b) => a.day - b.day)
  const ranges: HolidayRange[] = []

  for (const holiday of sorted) {
    const last = ranges[ranges.length - 1]
    if (
      last &&
      last.to.title === holiday.title &&
      last.to.month === holiday.month &&
      holiday.day === last.to.day + 1
    ) {
      last.to = holiday
      last.days += 1
      continue
    }
    ranges.push({ from: holiday, to: holiday, days: 1 })
  }

  return ranges
}
