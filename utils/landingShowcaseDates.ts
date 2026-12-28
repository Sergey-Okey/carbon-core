// Stable Russian labels match the existing showcase formatting without relying
// on browser/SSR locale databases or timezone-dependent date arithmetic.
const shortMonths = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.'] as const

export function landingShowcaseTicks(anchor: string, count: number) {
  if (!Number.isSafeInteger(count) || count < 1 || !/^\d{4}-\d{2}-\d{2}$/.test(anchor)) return []
  const today = new Date(anchor + 'T12:00:00Z')
  if (!Number.isFinite(today.getTime()) || today.toISOString().slice(0, 10) !== anchor) return []
  return [...new Set([0, Math.floor(count / 2), count - 1])].map((index) => {
    const date = new Date(today)
    date.setUTCDate(date.getUTCDate() - (count - 1 - index))
    return {
      label: String(date.getUTCDate()).padStart(2, '0') + ' ' + shortMonths[date.getUTCMonth()],
      left: ((index + 0.5) / count * 100) + '%',
    }
  })
}
