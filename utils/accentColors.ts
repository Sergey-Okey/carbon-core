export const ACCENT_COLORS = [
  { name: 'Графит', value: '#2b2b2b' },
  { name: 'Синий', value: '#2563EB' },
  { name: 'Зелёный', value: '#16A34A' },
  { name: 'Оранжевый', value: '#EA580C' },
  { name: 'Фиолетовый', value: '#7C3AED' },
  { name: 'Красный', value: '#DC2626' },
  { name: 'Бирюзовый', value: '#0D9488' },
] as const

export const LEGACY_ACCENT_MAP: Record<string, string> = {
  '#7aa2ff': '#2563EB',
  '#74d6a0': '#16A34A',
  '#e5b45a': '#EA580C',
  '#b49cff': '#7C3AED',
  '#ff8a7a': '#DC2626',
  '#6fd8d2': '#0D9488',
}

export function isGraphiteAccent(color: string): boolean {
  return color.trim().toLowerCase() === ACCENT_COLORS[0].value.toLowerCase()
}

export function resolveAccentColor(color: string, light = false): string {
  if (isGraphiteAccent(color)) {
    return light ? '#2b2b2b' : '#ffffff'
  }

  return color
}

export function normalizeAccentColor(color: string): string {
  const normalized = color.trim().toLowerCase()

  if (normalized === '') return color.trim()
  if (isGraphiteAccent(normalized)) return ACCENT_COLORS[0].value

  return LEGACY_ACCENT_MAP[normalized] ?? color.trim()
}
