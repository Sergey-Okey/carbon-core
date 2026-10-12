import { describe, expect, it, vi } from 'vitest'
import {
  contrastInk,
  isLightColor,
  luminanceFromRgb,
  parseColorToRgb,
  relativeLuminance,
  resolveCssColor,
} from '~/utils/contrastColor'

const DARK_INK = '#1a1a1a'
const LIGHT_INK = '#f7f7f7'

/** Подменяет разрешение CSS-переменной: так тест не зависит от загруженных токенов. */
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
    // Токены темы: акцент тёмной темы светлый, акцент светлой — тёмный.
    expect(isLightColor('#d6d6d6')).toBe(true)
    expect(contrastInk('#d6d6d6')).toBe(DARK_INK)
    expect(isLightColor('#2b2b2b')).toBe(false)
    expect(contrastInk('#2b2b2b')).toBe(LIGHT_INK)
    // #4caf7f (успех) — середина: тёмная иконка даёт 6.8:1 против 2.4:1 у светлой.
    expect(isLightColor('#4caf7f')).toBe(true)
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
    // До правки токен давал яркость 0 и светлую иконку — на оранжевом она терялась.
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
