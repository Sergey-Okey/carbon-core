// @vitest-environment nuxt
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useNotificationsStore } from '../../stores/notifications.store'

// Тост не должен исчезать под курсором или с фокусом: таймер стоит на паузе
// и досчитывает остаток после того, как пользователь ушёл.

function freshStore() {
  setActivePinia(createPinia())
  return useNotificationsStore()
}

describe('пауза таймера тоста', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('снимает тост по истечении выданного времени', () => {
    const store = freshStore()
    store.toast({ message: 'Готово', duration: 4000 })

    vi.advanceTimersByTime(3999)
    expect(store.toasts).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('держит тост, пока курсор на нём, и досчитывает остаток после ухода', () => {
    const store = freshStore()
    const id = store.toast({ message: 'Готово', duration: 4000 })
    expect(id).toBeTruthy()

    vi.advanceTimersByTime(1000)
    store.pauseToast(id!, 'hover')
    expect(store.isToastPaused(id!)).toBe(true)

    // Пауза не истекает: время идёт, тост стоит.
    vi.advanceTimersByTime(60_000)
    expect(store.toasts).toHaveLength(1)

    store.resumeToast(id!, 'hover')
    expect(store.isToastPaused(id!)).toBe(false)

    vi.advanceTimersByTime(2999)
    expect(store.toasts, 'остаток после паузы сохраняется').toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('не возобновляет чтение, пока фокус остаётся внутри тоста', () => {
    const store = freshStore()
    const id = store.toast({ message: 'Готово', duration: 4000 })

    store.pauseToast(id!, 'focus')
    store.pauseToast(id!, 'hover')
    vi.advanceTimersByTime(10_000)

    // Ушла мышь, но фокус с клавиатуры на кнопке тоста — тост остаётся.
    store.resumeToast(id!, 'hover')
    expect(store.isToastPaused(id!)).toBe(true)
    expect(store.toasts).toHaveLength(1)

    store.resumeToast(id!, 'focus')
    expect(store.isToastPaused(id!)).toBe(false)
    vi.advanceTimersByTime(4000)
    expect(store.toasts).toHaveLength(0)
  })

  it('после ухода не обнуляет остаток: тост живёт ещё хотя бы мгновение', () => {
    const store = freshStore()
    const id = store.toast({ message: 'Готово', duration: 4000 })

    vi.advanceTimersByTime(3999)
    store.pauseToast(id!, 'focus')
    store.resumeToast(id!, 'focus')
    vi.advanceTimersByTime(799)
    expect(store.toasts, 'мгновенное исчезновение под курсором запрещено').toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(store.toasts).toHaveLength(0)
  })

  it('ручное закрытие снимает тост и его таймер', () => {
    const store = freshStore()
    const id = store.toast({ message: 'Готово', duration: 4000 })
    store.pauseToast(id!, 'hover')
    store.removeToast(id!)

    expect(store.toasts).toHaveLength(0)
    expect(store.isToastPaused(id!)).toBe(false)
    vi.advanceTimersByTime(60_000)
    expect(store.toasts).toHaveLength(0)
  })
})
