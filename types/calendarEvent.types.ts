export interface CalendarEvent {
  id: string
  title: string
  dateKey: string
  time?: string
  createdAt: number
  updatedAt: number
}

export type NewCalendarEvent = Pick<CalendarEvent, 'title' | 'dateKey'> &
  Partial<Pick<CalendarEvent, 'time'>>
