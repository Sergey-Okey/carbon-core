import { accessAwareStorage } from '~/utils/accessStorage'

export const SAVED_COLORS_KEY = 'cof-saved-colors'
export const MAX_SAVED_COLORS = 8

export const DEFAULT_QUICK_COLORS = [
  '#2b2b2b',
  '#2563EB',
  '#16A34A',
  '#EA580C',
  '#7C3AED',
  '#DC2626',
  '#0D9488',
]

function normalizeHex(color: string) {
  const value = color.trim()
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : ''
}

export function readSavedColors(): string[] {
  if (!import.meta.client) return []

  try {
    const parsed = JSON.parse(accessAwareStorage.getItem(SAVED_COLORS_KEY) || '[]') as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => (typeof item === 'string' ? normalizeHex(item) : ''))
      .filter(Boolean)
      .filter((color, index, list) => list.indexOf(color) === index)
      .slice(0, MAX_SAVED_COLORS)
  } catch {
    return []
  }
}

export function writeSavedColors(colors: string[]) {
  if (!import.meta.client) return
  const next = colors
    .map(normalizeHex)
    .filter(Boolean)
    .filter((color, index, list) => list.indexOf(color) === index)
    .slice(0, MAX_SAVED_COLORS)
  accessAwareStorage.setItem(SAVED_COLORS_KEY, JSON.stringify(next))
}

export function saveQuickColor(color: string) {
  const hex = normalizeHex(color)
  if (!hex) return readSavedColors()
  const next = [hex, ...readSavedColors().filter((item) => item !== hex)]
  writeSavedColors(next)
  return readSavedColors()
}

export function removeQuickColor(color: string) {
  const hex = normalizeHex(color)
  writeSavedColors(readSavedColors().filter((item) => item !== hex))
  return readSavedColors()
}
