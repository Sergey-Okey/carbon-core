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
