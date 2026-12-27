

export type RgbColor = { r: number; g: number; b: number }


const INK_CROSSOVER = 0.179

const DARK_INK = '#1a1a1a'
const LIGHT_INK = '#f7f7f7'

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const RGB_RE = /^rgba?\(([^)]*)\)$/i

function parseChannel(token: string): number | null {
  const value = token.trim()
  const percent = value.endsWith('%')
  const number = Number.parseFloat(percent ? value.slice(0, -1) : value)
  if (!Number.isFinite(number)) return null

  const channel = percent ? (number / 100) * 255 : number
  return Math.min(255, Math.max(0, Math.round(channel)))
}

function expandHex(digits: string): string {
  
  const base = digits.length <= 4 ? digits.slice(0, 3) : digits.slice(0, 6)
  if (base.length === 3) {
    return base
      .split('')
      .map((char) => char + char)
      .join('')
  }

  return base
}


export function parseColorToRgb(color: string): RgbColor | null {
  const value = color.trim()
  if (!value) return null

  const hex = value.match(HEX_RE)
  if (hex) {
    const digits = expandHex(hex[1])
    return {
      r: Number.parseInt(digits.slice(0, 2), 16),
      g: Number.parseInt(digits.slice(2, 4), 16),
      b: Number.parseInt(digits.slice(4, 6), 16),
    }
  }

  const rgb = value.match(RGB_RE)
  if (rgb) {
    
    const parts = rgb[1].split(/[\s,/]+/).filter(Boolean)
    if (parts.length < 3) return null

    const [red, green, blue] = parts.slice(0, 3).map(parseChannel)
    if (red === null || green === null || blue === null) return null
    return { r: red, g: green, b: blue }
  }

  return null
}

function linearChannel(channel: number): number {
  const srgb = channel / 255
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}


export function luminanceFromRgb({ r, g, b }: RgbColor): number {
  return 0.2126 * linearChannel(r) + 0.7152 * linearChannel(g) + 0.0722 * linearChannel(b)
}


export function resolveCssColor(color: string): string {
  const value = color.trim()
  if (!value.includes('var(')) return value
  if (typeof document === 'undefined' || !document.body) return value

  const probe = document.createElement('span')
  probe.style.display = 'none'
  probe.style.color = value
  document.body.appendChild(probe)
  const resolved = getComputedStyle(probe).color
  probe.remove()

  return resolved || value
}


export function relativeLuminance(color: string): number {
  const rgb = parseColorToRgb(resolveCssColor(color))
  return rgb ? luminanceFromRgb(rgb) : 0
}

export function isLightColor(color: string): boolean {
  const rgb = parseColorToRgb(resolveCssColor(color))
  
  
  if (!rgb) return true

  return luminanceFromRgb(rgb) > INK_CROSSOVER
}


export function contrastInk(color: string): string {
  const rgb = parseColorToRgb(resolveCssColor(color))
  if (!rgb) return DARK_INK

  const background = luminanceFromRgb(rgb)
  const preferred = background > INK_CROSSOVER ? DARK_INK : LIGHT_INK
  const foreground = relativeLuminance(preferred)
  const ratio = (Math.max(background, foreground) + 0.05) /
    (Math.min(background, foreground) + 0.05)
  // Preserve brand ink where it passes AA; midtones require full black or white.
  if (ratio >= 4.5) return preferred
  return (background + 0.05) / 0.05 >= 1.05 / (background + 0.05)
    ? '#000000'
    : '#ffffff'
}

/** Use the custom accent for focus only when it is visible on the actual theme surfaces. */
export function focusRingInk(accent: string, surfaces: readonly string[], fallback: string): string {
  const rgb = parseColorToRgb(accent)
  if (!rgb || !surfaces.length) return fallback
  const luminance = luminanceFromRgb(rgb)
  for (const surface of surfaces) {
    const background = parseColorToRgb(surface)
    if (!background) return fallback
    const bg = luminanceFromRgb(background)
    const ratio = (Math.max(bg, luminance) + 0.05) / (Math.min(bg, luminance) + 0.05)
    if (ratio < 3) return fallback
  }
  return accent
}
