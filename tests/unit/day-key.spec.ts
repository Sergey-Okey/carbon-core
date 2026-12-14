import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('useDayKey', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.resetModules()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('меняет ключ на локальной полуночи и переставляет таймер', async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 23, 59, 55))
    const { useDayKey } = await import('~/composables/useDayKey')
    const dayKey = useDayKey()
    expect(dayKey.value).toBe('2026-11-12')

    vi.advanceTimersByTime(5100)
    expect(dayKey.value).toBe('2026-11-13')

    vi.advanceTimersByTime(24 * 60 * 60 * 1000)
    expect(dayKey.value).toBe('2026-11-14')
    // В nuxt-окружении gsap ScrollTrigger держит RAF-цикл, который фейковые
    // таймеры проигрывают на суточном advance — это десятки секунд CPU.
    // Лимит 120с как в известном зелёном прогоне 2026-12-11.
  }, 120_000)

  it('пересобирает ключ после сна по focus и visibilitychange', async () => {
    vi.setSystemTime(new Date(2026, 10, 12, 22, 0, 0))
    const { useDayKey } = await import('~/composables/useDayKey')
    const dayKey = useDayKey()
    expect(dayKey.value).toBe('2026-11-12')

    vi.setSystemTime(new Date(2026, 10, 14, 9, 0, 0))
    window.dispatchEvent(new Event('focus'))
    expect(dayKey.value).toBe('2026-11-14')

    vi.setSystemTime(new Date(2026, 10, 15, 8, 0, 0))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(dayKey.value).toBe('2026-11-15')
  })
})