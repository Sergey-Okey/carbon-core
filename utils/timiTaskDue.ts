import { isReminderDateKey, isReminderTime } from './reminderSchedule'
/** A task with no time becomes overdue only after the local calendar day. */
export function isTimiTaskOverdue(due: unknown, time: unknown, nowLocal: unknown): boolean {
  if (!isReminderDateKey(due) || typeof nowLocal !== 'string') return false
  const local = nowLocal.match(/^(\d{4}-\d{2}-\d{2})(?:T((?:[01]\d|2[0-3]):[0-5]\d)(?::[0-5]\d(?:\.\d{1,3})?)?)?$/u)
  const day = local?.[1]
  if (!isReminderDateKey(day)) return false
  return due < day || Boolean(due === day && isReminderTime(time) && local?.[2] && time < local[2])
}
export function timiLocalMinute(now: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`
}
