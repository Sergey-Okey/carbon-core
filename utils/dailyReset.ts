/** Next local 04:00, including today's boundary if it is still ahead. */
export function millisecondsUntilDailyReset(now = new Date()): number {
  const next = new Date(now)
  next.setHours(4, 0, 0, 0)
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1)
  return next.getTime() - now.getTime()
}
