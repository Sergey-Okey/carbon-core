export type CalendarHoliday = {
  month: number
  day: number
  title: string
}

// Праздничные даты по ст. 112 ТК РФ. Переносы выходных правительство
// утверждает на каждый год отдельно — здесь только сами даты.
const HOLIDAYS: CalendarHoliday[] = [
  { month: 0, day: 1, title: 'Новый год' },
  { month: 0, day: 2, title: 'Новогодние каникулы' },
  { month: 0, day: 3, title: 'Новогодние каникулы' },
  { month: 0, day: 4, title: 'Новогодние каникулы' },
  { month: 0, day: 5, title: 'Новогодние каникулы' },
  { month: 0, day: 6, title: 'Новогодние каникулы' },
  { month: 0, day: 7, title: 'Рождество Христово' },
  { month: 0, day: 8, title: 'Новогодние каникулы' },
  { month: 1, day: 23, title: 'День защитника Отечества' },
  { month: 2, day: 8, title: 'Международный женский день' },
  { month: 4, day: 1, title: 'Праздник Весны и Труда' },
  { month: 4, day: 9, title: 'День Победы' },
  { month: 5, day: 12, title: 'День России' },
  { month: 10, day: 4, title: 'День народного единства' },
]

export function holidaysInMonth(month: number): CalendarHoliday[] {
  return HOLIDAYS.filter((holiday) => holiday.month === month)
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
