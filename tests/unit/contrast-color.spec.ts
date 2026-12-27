import { describe, expect, it, vi } from 'vitest'
import {
  contrastInk,
  focusRingInk,
  isLightColor,
  luminanceFromRgb,
  parseColorToRgb,
  relativeLuminance,
  resolveCssColor,
} from '~/utils/contrastColor'

const DARK_INK = '#1a1a1a'
const LIGHT_INK = '#f7f7f7'


function mockResolvedColor(color: string) {
  vi.spyOn(globalThis, 'getComputedStyle').mockReturnValue({ color } as CSSStyleDeclaration)
}

describe('parseColorToRgb', () => {
  it('разбирает короткий и полный hex, игнорируя альфу', () => {
    expect(parseColorToRgb('#fff')).toEqual({ r: 255, g: 255, b: 255 })
    expect(parseColorToRgb('#4caf7f')).toEqual({ r: 76, g: 175, b: 127 })
    expect(parseColorToRgb('#4caf7f80')).toEqual({ r: 76, g: 175, b: 127 })
  })

  it('разбирает rgb() и rgba()', () => {
    expect(parseColorToRgb('rgb(245, 158, 11)')).toEqual({ r: 245, g: 158, b: 11 })
    expect(parseColorToRgb('rgba(43, 43, 43, 0.5)')).toEqual({ r: 43, g: 43, b: 43 })
  })

  it('неразрешённый токен и незнакомый формат дают null', () => {
    expect(parseColorToRgb('var(--color-accent)')).toBeNull()
    expect(parseColorToRgb('oklch(0.7 0.1 200)')).toBeNull()
    expect(parseColorToRgb('')).toBeNull()
  })
})

describe('яркость', () => {
  it('считает относительную яркость по WCAG', () => {
    expect(luminanceFromRgb({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 3)
    expect(luminanceFromRgb({ r: 0, g: 0, b: 0 })).toBeCloseTo(0, 3)
    expect(luminanceFromRgb({ r: 128, g: 128, b: 128 })).toBeCloseTo(0.216, 3)
  })

  it('на незнакомом цвете отдаёт 0', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 3)
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 3)
    expect(relativeLuminance('oklch(0.7 0.1 200)')).toBe(0)
  })
})

describe('выбор иконки', () => {
  it('на светлом фоне берёт тёмную иконку и наоборот', () => {
    expect(isLightColor('#ffffff')).toBe(true)
    expect(contrastInk('#ffffff')).toBe(DARK_INK)
    expect(isLightColor('#000000')).toBe(false)
    expect(contrastInk('#000000')).toBe(LIGHT_INK)
  })

  it('порог — точка равного контраста: средние тона уже требуют тёмной иконки', () => {
    
    expect(isLightColor('#d6d6d6')).toBe(true)
    expect(contrastInk('#d6d6d6')).toBe(DARK_INK)
    expect(isLightColor('#2b2b2b')).toBe(false)
    expect(contrastInk('#2b2b2b')).toBe(LIGHT_INK)
    
    expect(isLightColor('#4caf7f')).toBe(true)
  })

  it('сохраняет контраст AA на произвольных непрозрачных акцентах', () => {
    const samples = ['#757575', '#777777', '#808080']
    for (let r = 0; r <= 255; r += 17) {
      for (let g = 0; g <= 255; g += 17) {
        for (let b = 0; b <= 255; b += 17) samples.push(`rgb(${r}, ${g}, ${b})`)
      }
    }
    for (const color of samples) {
      const bg = relativeLuminance(color)
      const ink = relativeLuminance(contrastInk(color))
      expect((Math.max(bg, ink) + 0.05) / (Math.min(bg, ink) + 0.05)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('незнакомый формат считает светлым: иконка не теряется', () => {
    expect(isLightColor('oklch(0.7 0.1 200)')).toBe(true)
    expect(contrastInk('oklch(0.7 0.1 200)')).toBe(DARK_INK)
  })
})

describe('токены темы', () => {
  it('разрешает var(--token) через getComputedStyle', () => {
    mockResolvedColor('rgb(245, 158, 11)')

    expect(resolveCssColor('var(--color-warning)')).toBe('rgb(245, 158, 11)')
    
    expect(contrastInk('var(--color-warning)')).toBe(DARK_INK)
  })

  it('тёмный токен светлой темы требует светлой иконки', () => {
    mockResolvedColor('rgb(43, 43, 43)')

    expect(contrastInk('var(--color-accent)')).toBe(LIGHT_INK)
  })

  it('обычный цвет не ходит в DOM', () => {
    const spy = vi.spyOn(globalThis, 'getComputedStyle')

    expect(resolveCssColor('#4caf7f')).toBe('#4caf7f')
    expect(spy).not.toHaveBeenCalled()
  })

  it('вне браузера токен остаётся неразрешённым и даёт тёмную иконку', () => {
    vi.stubGlobal('document', undefined)

    expect(resolveCssColor('var(--color-warning)')).toBe('var(--color-warning)')
    expect(contrastInk('var(--color-warning)')).toBe(DARK_INK)

    vi.unstubAllGlobals()
  })
})

describe('Клавиатурный фокус', () => {
  it('сохраняет читаемый акцент и использует контрастный брендовый резерв в обеих темах', () => {
    const dark = ['#121212', '#1e1e1e', '#252525', '#2c2c2c']
    const light = ['#f5f5f5', '#fff', '#f0f0f0', '#e8e8e8']
    for (const [surfaces, fallback, accent] of [
      [dark, '#fff', '#74d6a0'],
      [light, '#2b2b2b', '#2563eb'],
    ] as const) {
      expect(focusRingInk(accent, surfaces, fallback)).toBe(accent)
      for (const color of ['#000', '#fff', '#777', '#2c2c2c', '#f0f0f0']) {
        const ring = focusRingInk(color, surfaces, fallback)
        for (const surface of surfaces) {
          const fg = relativeLuminance(ring)
          const bg = relativeLuminance(surface)
          expect((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
})
