/** Relative luminance (sRGB) for hex colors. CSS variables fall back to dark. */
export function relativeLuminance(color: string): number {
  const match = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!match) return 0

  let value = match[1]
  if (value.length === 3) {
    value = value
      .split('')
      .map((char) => char + char)
      .join('')
  }

  const channel = (offset: number) => {
    const linear = parseInt(value.slice(offset, offset + 2), 16) / 255
    return linear <= 0.03928 ? linear / 12.92 : ((linear + 0.055) / 1.055) ** 2.4
  }

  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4)
}

export function isLightColor(color: string): boolean {
  return relativeLuminance(color) > 0.55
}

/** Ink color that stays readable on an accent fill. */
export function contrastInk(color: string): string {
  return isLightColor(color) ? '#1a1a1a' : '#f7f7f7'
}
