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

  // Мост: одиночный праздник с другим названием внутри непрерывного периода
  // одного названия (Рождество 7 января внутри новогодних каникул) не рвёт
  // диапазон — два куска одного названия склеиваются, мост поглощается.
  for (let i = ranges.length - 2; i >= 0; i -= 1) {
    const left = ranges[i]
    const bridge = ranges[i + 1]
    const right = ranges[i + 2]
    if (
      !right ||
      left.from.title !== right.from.title ||
      bridge.days !== 1 ||
      bridge.from.month !== left.to.month ||
      bridge.to.month !== right.from.month ||
      bridge.from.day !== left.to.day + 1 ||
      right.from.day !== bridge.to.day + 1
    ) continue
    left.to = right.to
    left.days += bridge.days + right.days
    ranges.splice(i + 1, 2)
  }

  return ranges
}
