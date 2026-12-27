import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { useSettingsStore } from '~/stores/settings.store'
import { accessAwareStorage, readAccessState, writeAccessState } from '~/utils/accessStorage'

describe('Settings access-scoped hydration', () => {
  it('hydrates the active demo settings instead of the guest workspace, without changing guest storage', () => {
    const original = readAccessState()
    const previousSettings = localStorage.getItem('carbon-settings')
    const previousDemo = localStorage.getItem('carbon-demo-storage')
    const previousAppearance = localStorage.getItem('carbon-device-appearance')
    try {
      writeAccessState({ mode: 'guest', activatedAt: '' })
      const guest = JSON.stringify({ theme: 'light', themeMode: 'light', boardColumns: 3 })
      accessAwareStorage.setItem('carbon-settings', guest)
      localStorage.setItem('carbon-device-appearance', JSON.stringify({ theme: 'light', themeMode: 'light' }))
      writeAccessState({ mode: 'demo', activatedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString() })
      accessAwareStorage.setItem('carbon-settings', JSON.stringify({ theme: 'dark', themeMode: 'dark', boardColumns: 5 }))
      setActivePinia(createPinia())
      const settings = useSettingsStore()
      settings.hydratePersistedSettings()
      expect(settings.themeMode).toBe('dark')
      expect(settings.boardColumns).toBe(5)
      expect(localStorage.getItem('carbon-settings')).toBe(guest)
      writeAccessState({ mode: 'guest', activatedAt: '' })
      settings.hydratePersistedSettings()
      expect(settings.themeMode).toBe('light')
      expect(settings.boardColumns).toBe(3)
    } finally {
      writeAccessState(original)
      for (const [key, value] of [
        ['carbon-settings', previousSettings],
        ['carbon-demo-storage', previousDemo],
        ['carbon-device-appearance', previousAppearance],
      ] as const) {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
      }
    }
  })
})

it('sets an actually visible focus token without altering the chosen accent or entitlement', () => {
  const root = document.documentElement
  const previousStyle = root.getAttribute('style')
  const previousClass = root.getAttribute('class')
  const previousAppearance = localStorage.getItem('carbon-device-appearance')
  try {
    setActivePinia(createPinia())
    const settings = useSettingsStore()
    settings.setTheme('dark')
    for (const [token, color] of [
      ['--color-bg', '#121212'],
      ['--color-surface-1', '#1e1e1e'],
      ['--color-surface-2', '#252525'],
      ['--color-surface-3', '#2c2c2c'],
    ]) root.style.setProperty(token, color)
    settings.setWorkspaceAccentEnabled(true)
    settings.setAccentColor('#121212')
    expect(root.style.getPropertyValue('--color-accent')).toBe('#121212')
    expect(root.style.getPropertyValue('--focus-ring-color')).toBe('#ffffff')
    settings.setAccentColor('#74d6a0')
    // Legacy accents normalize to the existing palette; test the actual applied token.
    expect(root.style.getPropertyValue('--focus-ring-color')).toBe(root.style.getPropertyValue('--color-accent'))
    settings.setWorkspaceAccentEnabled(false)
    expect(root.style.getPropertyValue('--color-accent')).toBe('#ffffff')
  } finally {
    if (previousStyle === null) root.removeAttribute('style')
    else root.setAttribute('style', previousStyle)
    if (previousClass === null) root.removeAttribute('class')
    else root.setAttribute('class', previousClass)
    if (previousAppearance === null) localStorage.removeItem('carbon-device-appearance')
    else localStorage.setItem('carbon-device-appearance', previousAppearance)
  }
})
