export const TIMI_CHECK_IN_KIND = 'timi-guide-check-in'
export type CheckInCommand = { kind: 'enable'; atTime: string; weekdayMask: number; label: string }
  | { kind: 'disable' } | { kind: 'show' } | { kind: 'help' }

const weekdayForms: Record<string, [number, string]> = {
  'понедельникам': [1, 'по понедельникам'], 'вторникам': [2, 'по вторникам'],
  'средам': [3, 'по средам'], 'четвергам': [4, 'по четвергам'],
  'пятницам': [5, 'по пятницам'], 'субботам': [6, 'по субботам'],
  'воскресеньям': [0, 'по воскресеньям'],
}

export function parseGuideCheckIn(input: string): CheckInCommand | null {
  const phrase = input.trim().replace(/^тими[,:\s-]+/iu, '').replace(/[.!?]+$/u, '').trim().toLowerCase()
  if (/^(?:как настроить поддержку|как настроить напоминания тими)$/u.test(phrase)) return { kind: 'help' }
  if (/^(?:отключи|останови|отмени)\s+(?:проверку прогресса|проверки прогресса|проверку цели|проверки цели|поддержку тими|напоминания тими)$/u.test(phrase)) return { kind: 'disable' }
  if (/^(?:покажи|какой)\s+(?:ритм проверки|график проверок)(?:\s+прогресса)?$/u.test(phrase)) return { kind: 'show' }
  const match = phrase.match(/^(?:проверяй (?:мой )?прогресс|напоминай проверять прогресс|поддерживай меня)\s+(каждый день|по будням|по выходным|по [а-яё]+)\s+в\s+((?:[01]\d|2[0-3]):[0-5]\d)$/u)
  if (match) {
    const [, repeat, atTime] = match
    if (repeat === 'каждый день') return { kind: 'enable', atTime: atTime!, weekdayMask: 127, label: repeat }
    if (repeat === 'по будням') return { kind: 'enable', atTime: atTime!, weekdayMask: 62, label: repeat }
    if (repeat === 'по выходным') return { kind: 'enable', atTime: atTime!, weekdayMask: 65, label: repeat }
    const weekday = weekdayForms[repeat!.slice(3)]
    if (weekday) return { kind: 'enable', atTime: atTime!, weekdayMask: 1 << weekday[0], label: weekday[1] }
  }
  // A request for emotional support is not necessarily a notification schedule.
  return /^(?:(?:проверяй (?:мой )?прогресс|напоминай проверять прогресс)(?:\s|$)|поддерживай меня (?:кажд(?:ый|ую)|по будням|по выходным|по [а-яё]+ам|ежедневно|в \d))/u.test(phrase) ? { kind: 'help' } : null
}

export function guideTimeZone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64 || !/^[A-Za-z0-9_+/-]+$/.test(value)) return null
  try {
    new Intl.DateTimeFormat('ru', { timeZone: value })
    return value
  } catch {
    return null
  }
}

export function checkInLabel(mask: number) {
  if (mask === 127) return 'каждый день'
  if (mask === 62) return 'по будням'
  if (mask === 65) return 'по выходным'
  return Object.values(weekdayForms).find(([day]) => (1 << day) === mask)?.[1] ?? 'по расписанию'
}
