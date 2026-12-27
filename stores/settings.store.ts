import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
    ACCENT_COLORS,
    normalizeAccentColor,
    resolveAccentColor,
} from '~/utils/accentColors'
import { accessAwareStorage } from '~/utils/accessStorage'
import { contrastInk, focusRingInk } from '~/utils/contrastColor'

import { DEFAULT_TIMI_AVATAR, normalizeTimiAvatar, type TimiAvatarStyle } from '~/utils/timiAvatar'

const DEVICE_APPEARANCE_KEY = 'carbon-device-appearance'

type ThemeMode = 'dark' | 'light' | 'system' | 'schedule'

type DeviceAppearance = {
  themeMode?: ThemeMode
  theme?: 'dark' | 'light'
  accentColor?: string
  timiAvatarStyle?: TimiAvatarStyle
  lightThemeFrom?: string
  darkThemeFrom?: string
}

export const useSettingsStore = defineStore(
  'settings',
  () => {
    const theme = ref<'dark' | 'light'>('dark')
    const themeMode = ref<ThemeMode>('dark')
    const lightThemeFrom = ref<string>('08:00')
    const darkThemeFrom = ref<string>('20:00')
    const accentColor = ref<string>(ACCENT_COLORS[0].value)
    let workspaceAccentEnabled = false
    const timiAvatarStyle = ref<TimiAvatarStyle>(DEFAULT_TIMI_AVATAR)
    const uiDensity = ref<'comfortable' | 'compact'>('comfortable')
    const appBackgroundMode = ref<'default' | 'glass' | 'image'>('default')
    const customBackgroundImage = ref<string>('')
    const backgroundIntensity = ref<'soft' | 'normal' | 'contrast'>('normal')
    const animationsEnabled = ref<boolean>(true)
    const animationSpeed = ref<number>(1)
    const soundEnabled = ref<boolean>(true)
    const hapticsEnabled = ref<boolean>(true)
    const notificationsEnabled = ref<boolean>(true)
    const toastDuration = ref<number>(4)
    const showSettingsStats = ref<boolean>(false)
    const showTopStats = ref<boolean>(true)
    const hiddenWidgets = ref<string[]>([])
    const confirmDangerActions = ref<boolean>(true)
    const autoBackup = ref<boolean>(true)
    const lastBackupDate = ref<string | null>(null)
    const boardShowGrid = ref<boolean>(true)
    const boardConfirmEdgeDelete = ref<boolean>(true)
    const boardConfirmBranchDelete = ref<boolean>(true)
    const boardLayoutDensity = ref<'compact' | 'normal' | 'wide'>('compact')
    const boardColumns = ref<number>(4)
    const boardShowNodeTypes = ref<boolean>(true)
    const boardLayoutDensityMobile = ref<'compact' | 'normal' | 'wide'>('compact')
    const boardColumnsMobile = ref<number>(2)
    const boardAutoMobileLayout = ref<boolean>(true)

    const ready = ref(false)

    function isLight(): boolean {
      if (!import.meta.client) return false
      return document.documentElement.classList.contains('light-theme')
    }

    function resolveTheme(mode = themeMode.value): 'dark' | 'light' {
      if (!import.meta.client) return theme.value
      if (mode === 'system') {
        return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
      }
      if (mode === 'schedule') {
        return isInLightSchedule() ? 'light' : 'dark'
      }
      return mode
    }

    function minutesFromTime(value: string): number {
      const [hours = '0', minutes = '0'] = value.split(':')
      return Number(hours) * 60 + Number(minutes)
    }

    function isInLightSchedule(): boolean {
      const now = new Date()
      const current = now.getHours() * 60 + now.getMinutes()
      const light = minutesFromTime(lightThemeFrom.value)
      const dark = minutesFromTime(darkThemeFrom.value)
      if (light === dark) return true
      if (light < dark) return current >= light && current < dark
      return current >= light || current < dark
    }

    function applyTheme(newTheme: 'dark' | 'light') {
      if (import.meta.client) {
        document.documentElement.classList.toggle(
          'light-theme',
          newTheme === 'light'
        )
        applyAccentColor(accentColor.value)
      }
    }

    function setTheme(newTheme: 'dark' | 'light') {
      themeMode.value = newTheme
      theme.value = newTheme
      applyTheme(newTheme)
    }

    function setThemeMode(mode: 'dark' | 'light' | 'system' | 'schedule') {
      themeMode.value = mode
      const resolved = resolveTheme(mode)
      theme.value = resolved
      applyTheme(resolved)
    }

function setThemeSchedule(lightFrom: string, darkFrom: string) {
      lightThemeFrom.value = lightFrom
      darkThemeFrom.value = darkFrom
      if (themeMode.value === 'schedule') setThemeMode('schedule')
    }
    function setLightThemeFrom(val: string) {
      lightThemeFrom.value = val
      if (themeMode.value === 'schedule') setThemeMode('schedule')
    }
    function setDarkThemeFrom(val: string) {
      darkThemeFrom.value = val
      if (themeMode.value === 'schedule') setThemeMode('schedule')
    }
    function applyAccentColor(color: string) {
      if (import.meta.client) {
        const displayColor = workspaceAccentEnabled ? color : ACCENT_COLORS[0].value
        const finalColor = resolveAccentColor(displayColor, isLight())

        document.documentElement.style.setProperty('--accent', finalColor)
        document.documentElement.style.setProperty('--color-accent', finalColor)
        document.documentElement.style.setProperty('--color-accent-ink', contrastInk(finalColor))
        const themePalette = getComputedStyle(document.documentElement)
        const surfaces = ['--color-bg', '--color-surface-1', '--color-surface-2', '--color-surface-3']
          .map((token) => themePalette.getPropertyValue(token))
        const fallbackFocus = resolveAccentColor(ACCENT_COLORS[0].value, isLight())
        document.documentElement.style.setProperty(
          '--focus-ring-color',
          focusRingInk(finalColor, surfaces, fallbackFocus),
        )
        const hex = finalColor.replace('#', '')
        const r = parseInt(hex.slice(0, 2), 16)
        const g = parseInt(hex.slice(2, 4), 16)
        const b = parseInt(hex.slice(4, 6), 16)
        if ([r, g, b].every((n) => Number.isFinite(n))) {
          document.documentElement.style.setProperty(
            '--accent-rgb',
            `${r}, ${g}, ${b}`
          )
        }
      }
    }

    function setWorkspaceAccentEnabled(enabled: boolean) {
      workspaceAccentEnabled = enabled
      applyAccentColor(accentColor.value)
    }

    function setAccentColor(color: string) {
      const next = normalizeAccentColor(color)
      accentColor.value = next
      applyAccentColor(next)
    }

    function setTimiAvatarStyle(value: string) {
      timiAvatarStyle.value = normalizeTimiAvatar(value)
      rememberDeviceAppearance()
    }

    function applyAnimations(enabled: boolean) {
      if (import.meta.client) {
        const baseDuration = 0.1
        const duration = enabled ? baseDuration / animationSpeed.value : 0
        document.documentElement.classList.toggle('no-animations', !enabled)
        document.documentElement.style.setProperty(
          '--transition-standard',
          enabled ? `${duration}s cubic-bezier(0.2, 0, 0, 1)` : '0s linear'
        )
      }
    }

    function setAnimationsEnabled(val: boolean) {
      animationsEnabled.value = val
      applyAnimations(val)
    }

    function setAnimationSpeed(val: number) {
      animationSpeed.value = val
      applyAnimations(animationsEnabled.value)
    }

    function setSoundEnabled(val: boolean) {
      soundEnabled.value = val
    }
    function setHapticsEnabled(val: boolean) {
      hapticsEnabled.value = val
    }
    function setNotificationsEnabled(val: boolean) {
      notificationsEnabled.value = val
    }
    function setToastDuration(val: number) {
      toastDuration.value = Math.min(8, Math.max(2, val))
    }
    function setShowSettingsStats(val: boolean) {
      showSettingsStats.value = val
    }
    function setShowTopStats(val: boolean) {
      showTopStats.value = val
      applyUiPreferences()
    }
    function setConfirmDangerActions(val: boolean) {
      confirmDangerActions.value = val
    }
    function setAutoBackup(val: boolean) {
      autoBackup.value = val
    }
    function recordBackup() {
      lastBackupDate.value = new Date().toISOString()
    }
    function setUiDensity(val: 'comfortable' | 'compact') {
      uiDensity.value = val
      applyUiPreferences()
    }
    function setAppBackgroundMode(val: 'default' | 'glass' | 'image') {
      appBackgroundMode.value = val
      applyUiPreferences()
    }
    function setCustomBackgroundImage(val: string) {
      customBackgroundImage.value = val
      applyUiPreferences()
    }
    function setBackgroundIntensity(val: 'soft' | 'normal' | 'contrast') {
      backgroundIntensity.value = val
      applyUiPreferences()
    }
    function setBoardShowGrid(val: boolean) {
      boardShowGrid.value = val
    }
    function setBoardConfirmEdgeDelete(val: boolean) {
      boardConfirmEdgeDelete.value = val
    }
    function setBoardConfirmBranchDelete(val: boolean) {
      boardConfirmBranchDelete.value = val
    }
    function setBoardLayoutDensity(val: 'compact' | 'normal' | 'wide') {
      boardLayoutDensity.value = val
    }
    function setBoardColumns(val: number) {
      boardColumns.value = Math.min(5, Math.max(3, Math.round(val)))
    }
    function setBoardShowNodeTypes(val: boolean) {
      boardShowNodeTypes.value = val
    }
    function setBoardLayoutDensityMobile(val: 'compact' | 'normal' | 'wide') {
      boardLayoutDensityMobile.value = val
    }
    function setBoardColumnsMobile(val: number) {
      boardColumnsMobile.value = Math.min(4, Math.max(1, Math.round(val)))
    }
    function setBoardAutoMobileLayout(val: boolean) {
      boardAutoMobileLayout.value = val
    }

    function applyUiPreferences() {
      if (!import.meta.client) return
      const root = document.documentElement
      root.classList.toggle('compact-ui', uiDensity.value === 'compact')
      root.dataset.backgroundMode = appBackgroundMode.value
      root.dataset.backgroundIntensity = backgroundIntensity.value
      if (appBackgroundMode.value === 'image' && customBackgroundImage.value) {
        root.style.setProperty('--custom-bg-image', `url("${customBackgroundImage.value}")`)
      } else {
        root.style.removeProperty('--custom-bg-image')
      }
    }

    function rememberDeviceAppearance() {
      if (!import.meta.client) return
      try {
        localStorage.setItem(
          DEVICE_APPEARANCE_KEY,
          JSON.stringify({
            themeMode: themeMode.value,
            theme: theme.value,
            accentColor: accentColor.value,
            timiAvatarStyle: timiAvatarStyle.value,
            lightThemeFrom: lightThemeFrom.value,
            darkThemeFrom: darkThemeFrom.value,
          })
        )
      } catch {
        // Приватный режим браузера: применяем настройки, но не запоминаем.
      }
    }

    function readDeviceAppearance(): Partial<DeviceAppearance> {
      if (!import.meta.client) return {}
      try {
        const raw = localStorage.getItem(DEVICE_APPEARANCE_KEY)
        if (!raw) return {}
        const parsed = JSON.parse(raw) as Partial<DeviceAppearance> | null
        return parsed && typeof parsed === 'object' ? parsed : {}
      } catch {
        return {}
      }
    }

    function applyDeviceAppearance(appearance: Partial<DeviceAppearance>) {
      if (appearance.timiAvatarStyle !== undefined) timiAvatarStyle.value = normalizeTimiAvatar(appearance.timiAvatarStyle)
      if (appearance.theme === 'dark' || appearance.theme === 'light') theme.value = appearance.theme
      if (appearance.themeMode === 'schedule') themeMode.value = 'dark'
      else if (appearance.themeMode && ['dark', 'light', 'system'].includes(appearance.themeMode)) {
        themeMode.value = appearance.themeMode
      }
      if (typeof appearance.lightThemeFrom === 'string') lightThemeFrom.value = appearance.lightThemeFrom
      if (typeof appearance.darkThemeFrom === 'string') darkThemeFrom.value = appearance.darkThemeFrom
      if (typeof appearance.accentColor === 'string' && appearance.accentColor) {
        accentColor.value = normalizeAccentColor(appearance.accentColor)
      }
    }

    function hydratePersistedSettings() {
      if (!import.meta.client) return
      applyDeviceAppearance(readDeviceAppearance())
      try {
        const raw = accessAwareStorage.getItem('carbon-settings')
        if (!raw) return
        const saved = JSON.parse(raw)
        if (saved.theme === 'dark' || saved.theme === 'light') theme.value = saved.theme
        if (saved.themeMode === 'schedule') themeMode.value = 'dark'
        else if (['dark', 'light', 'system'].includes(saved.themeMode)) {
          themeMode.value = saved.themeMode
        }
        if (typeof saved.lightThemeFrom === 'string') lightThemeFrom.value = saved.lightThemeFrom
        if (typeof saved.darkThemeFrom === 'string') darkThemeFrom.value = saved.darkThemeFrom
        if (typeof saved.accentColor === 'string') {
          accentColor.value = normalizeAccentColor(saved.accentColor)
        }
        if (saved.timiAvatarStyle !== undefined) timiAvatarStyle.value = normalizeTimiAvatar(saved.timiAvatarStyle)
        if (saved.uiDensity === 'comfortable' || saved.uiDensity === 'compact') uiDensity.value = saved.uiDensity
        if (['default', 'glass', 'image'].includes(saved.appBackgroundMode)) appBackgroundMode.value = saved.appBackgroundMode
        if (typeof saved.customBackgroundImage === 'string') customBackgroundImage.value = saved.customBackgroundImage
        if (['soft', 'normal', 'contrast'].includes(saved.backgroundIntensity)) {
          backgroundIntensity.value = saved.backgroundIntensity
        }
        if (saved.boardLayoutDensity === 'compact' || saved.boardLayoutDensity === 'normal' || saved.boardLayoutDensity === 'wide') {
          boardLayoutDensity.value = saved.boardLayoutDensity
        }
        if (typeof saved.boardColumns === 'number') {
          boardColumns.value = Math.min(5, Math.max(3, Math.round(saved.boardColumns)))
        }
        if (typeof saved.boardShowNodeTypes === 'boolean') {
          boardShowNodeTypes.value = saved.boardShowNodeTypes
        }
        if (saved.boardLayoutDensityMobile === 'compact' || saved.boardLayoutDensityMobile === 'normal' || saved.boardLayoutDensityMobile === 'wide') {
          boardLayoutDensityMobile.value = saved.boardLayoutDensityMobile
        }
        if (typeof saved.boardColumnsMobile === 'number') {
          boardColumnsMobile.value = Math.min(4, Math.max(1, Math.round(saved.boardColumnsMobile)))
        }
        if (typeof saved.boardAutoMobileLayout === 'boolean') {
          boardAutoMobileLayout.value = saved.boardAutoMobileLayout
        }
      } catch (error) {
        console.error('Failed to restore settings', error)
      }
    }

    function applyRuntimeSettings() {
      const resolved = resolveTheme(themeMode.value)
      theme.value = resolved
      applyTheme(resolved)
      applyAccentColor(accentColor.value)
      applyAnimations(animationsEnabled.value)
      applyUiPreferences()
      rememberDeviceAppearance()
    }

    async function init() {
      if (!import.meta.client) return
      const store = useSettingsStore()
      if (store.$persistedState) {
        await store.$persistedState.isReady
      }
      hydratePersistedSettings()
      applyRuntimeSettings()
      ready.value = true
    }

    init()

    function hideWidget(id: string) {
      if (!hiddenWidgets.value.includes(id)) hiddenWidgets.value = [...hiddenWidgets.value, id]
    }

    function showWidget(id: string) {
      hiddenWidgets.value = hiddenWidgets.value.filter((item) => item !== id)
    }

    function toggleWidget(id: string) {
      if (hiddenWidgets.value.includes(id)) showWidget(id)
      else hideWidget(id)
    }

return {
      theme,
      themeMode,
      lightThemeFrom,
      darkThemeFrom,
      accentColor,
      timiAvatarStyle,
      uiDensity,
      appBackgroundMode,
      customBackgroundImage,
      backgroundIntensity,
      animationsEnabled,
      animationSpeed,
      soundEnabled,
      hapticsEnabled,
      notificationsEnabled,
      toastDuration,
      showSettingsStats,
      showTopStats,
      confirmDangerActions,
      autoBackup,
      lastBackupDate,
      boardShowGrid,
      boardConfirmEdgeDelete,
      boardConfirmBranchDelete,
      boardLayoutDensity,
      boardColumns,
      boardShowNodeTypes,
      boardLayoutDensityMobile,
      boardColumnsMobile,
      boardAutoMobileLayout,
      ready,
      setTheme,
      setThemeMode,
      setThemeSchedule,
      setLightThemeFrom,
      setDarkThemeFrom,
      setAccentColor,
      setWorkspaceAccentEnabled,
      setTimiAvatarStyle,
      setAnimationsEnabled,
      setAnimationSpeed,
      setSoundEnabled,
      setHapticsEnabled,
      setNotificationsEnabled,
      setToastDuration,
      setShowSettingsStats,
      setShowTopStats,
      hiddenWidgets,
      hideWidget,
      showWidget,
      toggleWidget,
      setConfirmDangerActions,
      setAutoBackup,
      recordBackup,
      setUiDensity,
      setAppBackgroundMode,
      setCustomBackgroundImage,
      setBackgroundIntensity,
      setBoardShowGrid,
      setBoardConfirmEdgeDelete,
      setBoardConfirmBranchDelete,
      setBoardLayoutDensity,
      setBoardColumns,
      setBoardShowNodeTypes,
      setBoardLayoutDensityMobile,
      setBoardColumnsMobile,
      setBoardAutoMobileLayout,
      applyRuntimeSettings,
      hydratePersistedSettings,
    }
  },
  {
    persist: import.meta.client
      ? { key: 'carbon-settings', storage: accessAwareStorage }
      : undefined,
  }
)
