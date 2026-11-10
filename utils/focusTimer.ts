import { accessAwareStorage } from '~/utils/accessStorage'
import { BOARD_ICON_NAMES } from '~/utils/boardIcons'

export type FocusBuiltinKey = 'focus' | 'short' | 'long'
export type FocusPresetKey = FocusBuiltinKey | (string & {})

export type FocusTimerState = {
  preset: FocusPresetKey
  remainingSeconds: number
  isRunning: boolean
  endsAt: number | null
}

export type FocusTimerSnapshot = FocusTimerState & {
  label: string
}

export type FocusCustomMode = {
  id: string
  label: string
  minutes: number
  color: string
  
  icon: string
}

export type FocusModeStat = {
  sessions: number
  minutes: number
}

export const FOCUS_STATE_KEY = 'cof-focus-state'
export const FOCUS_DURATION_KEY = 'cof-focus-durations'
export const FOCUS_TASK_KEY = 'cof-focus-task'
export const FOCUS_CUSTOM_MODES_KEY = 'cof-focus-custom-modes'
export const FOCUS_MODE_STATS_KEY = 'cof-focus-mode-stats'

const DEFAULT_DURATIONS: FocusDurations = { focus: 25, short: 5, long: 15 }

export type FocusDurations = {
  focus: number
  short: number
  long: number
}

function clampMinutes(value: unknown, fallback: number) {
  const minutes = Number(value)
  if (!Number.isFinite(minutes)) return fallback
  return Math.min(180, Math.max(1, Math.round(minutes)))
}

function isBuiltinKey(key: string): key is FocusBuiltinKey {
  return key === 'focus' || key === 'short' || key === 'long'
}

export function readFocusDurations(): FocusDurations {
  if (!import.meta.client) return { ...DEFAULT_DURATIONS }

  try {
    const raw = accessAwareStorage.getItem(FOCUS_DURATION_KEY)
    if (!raw) return { ...DEFAULT_DURATIONS }
    const parsed = JSON.parse(raw) as Partial<FocusDurations>
    return {
      focus: clampMinutes(parsed.focus, DEFAULT_DURATIONS.focus),
      short: clampMinutes(parsed.short, DEFAULT_DURATIONS.short),
      long: clampMinutes(parsed.long, DEFAULT_DURATIONS.long),
    }
  } catch {
    return { ...DEFAULT_DURATIONS }
  }
}

export function writeFocusDurations(durations: FocusDurations) {
  if (!import.meta.client) return
  accessAwareStorage.setItem(FOCUS_DURATION_KEY, JSON.stringify(durations))
}

export function readFocusCustomModes(): FocusCustomMode[] {
  if (!import.meta.client) return []
  try {
    const raw = accessAwareStorage.getItem(FOCUS_CUSTOM_MODES_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as FocusCustomMode[]
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((mode) => mode && typeof mode.id === 'string' && mode.id)
      .map((mode) => ({
        id: mode.id,
        label: String(mode.label || 'Режим').slice(0, 24),
        minutes: clampMinutes(mode.minutes, 25),
        color: typeof mode.color === 'string' && mode.color ? mode.color : 'var(--accent)',
        icon:
          typeof mode.icon === 'string' && BOARD_ICON_NAMES.includes(mode.icon)
            ? mode.icon
            : 'target',
      }))
  } catch {
    return []
  }
}

export function writeFocusCustomModes(modes: FocusCustomMode[]) {
  if (!import.meta.client) return
  accessAwareStorage.setItem(FOCUS_CUSTOM_MODES_KEY, JSON.stringify(modes))
}

export function readFocusModeStats(): Record<string, FocusModeStat> {
  if (!import.meta.client) return {}
  try {
    const raw = accessAwareStorage.getItem(FOCUS_MODE_STATS_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as Record<string, FocusModeStat>
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Record<string, FocusModeStat> = {}
    for (const [key, value] of Object.entries(parsed)) {
      out[key] = {
        sessions: Math.max(0, Math.round(Number(value?.sessions) || 0)),
        minutes: Math.max(0, Math.round(Number(value?.minutes) || 0)),
      }
    }
    return out
  } catch {
    return {}
  }
}

export function writeFocusModeStats(stats: Record<string, FocusModeStat>) {
  if (!import.meta.client) return
  accessAwareStorage.setItem(FOCUS_MODE_STATS_KEY, JSON.stringify(stats))
}

export function resetFocusStats() {
  if (!import.meta.client) return
  accessAwareStorage.removeItem(FOCUS_MODE_STATS_KEY)
  const sessionKeys: string[] = []
  for (let index = 0; index < accessAwareStorage.length; index += 1) {
    const key = accessAwareStorage.key(index)
    if (key?.startsWith('cof-focus-sessions-')) sessionKeys.push(key)
  }
  sessionKeys.forEach((key) => accessAwareStorage.removeItem(key))
}

export function recordFocusModeSession(modeKey: string, minutes: number) {
  const stats = readFocusModeStats()
  const prev = stats[modeKey] || { sessions: 0, minutes: 0 }
  stats[modeKey] = {
    sessions: prev.sessions + 1,
    minutes: prev.minutes + Math.max(1, Math.round(minutes)),
  }
  writeFocusModeStats(stats)
  return stats[modeKey]
}

export function getFocusPresetSeconds(preset: FocusPresetKey) {
  if (isBuiltinKey(preset)) {
    const durations = readFocusDurations()
    return durations[preset] * 60
  }
  const custom = readFocusCustomModes().find((mode) => mode.id === preset)
  return (custom?.minutes || 25) * 60
}

export function readFocusTaskId(): string {
  if (!import.meta.client) return ''
  return accessAwareStorage.getItem(FOCUS_TASK_KEY) || ''
}

export function writeFocusTaskId(taskId: string) {
  if (!import.meta.client) return
  if (!taskId) {
    accessAwareStorage.removeItem(FOCUS_TASK_KEY)
    return
  }
  accessAwareStorage.setItem(FOCUS_TASK_KEY, taskId)
}

const focusPresetLabels: Record<FocusBuiltinKey, string> = {
  focus: 'Фокус',
  short: 'Пауза',
  long: 'Отдых',
}

export function getFocusPresetLabel(preset: FocusPresetKey) {
  if (isBuiltinKey(preset)) return focusPresetLabels[preset]
  const custom = readFocusCustomModes().find((mode) => mode.id === preset)
  return custom?.label || focusPresetLabels.focus
}

export function readFocusTimerState(): FocusTimerState | null {
  if (!import.meta.client) return null

  try {
    const raw = accessAwareStorage.getItem(FOCUS_STATE_KEY)
    if (!raw) return null

    const state = JSON.parse(raw) as Partial<FocusTimerState>
    const preset =
      typeof state.preset === 'string' && state.preset
        ? state.preset
        : 'focus'
    const remainingSeconds = Number.isFinite(state.remainingSeconds)
      ? Math.max(0, Number(state.remainingSeconds))
      : getFocusPresetSeconds(preset)

    return {
      preset,
      remainingSeconds,
      isRunning: state.isRunning === true,
      endsAt: typeof state.endsAt === 'number' ? state.endsAt : null,
    }
  } catch {
    return null
  }
}

export function writeFocusTimerState(state: FocusTimerState) {
  if (!import.meta.client) return

  accessAwareStorage.setItem(FOCUS_STATE_KEY, JSON.stringify(state))
}

export function clearFocusTimerState() {
  if (!import.meta.client) return

  accessAwareStorage.removeItem(FOCUS_STATE_KEY)
}

export function createFocusSnapshot(state: FocusTimerState | null): FocusTimerSnapshot | null {
  if (!state) return null

  return {
    ...state,
    label: getFocusPresetLabel(state.preset),
  }
}

export function emitFocusTimerUpdate(state?: FocusTimerState | null) {
  if (!import.meta.client) return

  const snapshot = createFocusSnapshot(state ?? readFocusTimerState())
  window.dispatchEvent(new CustomEvent('cof:focus-timer-update', { detail: snapshot }))
}

export function emitFocusTimerAction(action: 'toggle' | 'reset') {
  if (!import.meta.client) return

  window.dispatchEvent(new CustomEvent('cof:focus-timer-action', { detail: { action } }))
}

export function focusSessionsStorageKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `cof-focus-sessions-${year}-${month}-${day}`
}

export function readFocusSessionsCount(date = new Date()) {
  if (!import.meta.client) return 0
  const parsed = Number(accessAwareStorage.getItem(focusSessionsStorageKey(date)))
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

export function writeFocusSessionsCount(count: number, date = new Date()) {
  if (!import.meta.client) return
  accessAwareStorage.setItem(focusSessionsStorageKey(date), String(Math.max(0, Math.round(count))))
}

export function incrementFocusSessionsCount(date = new Date()) {
  const next = readFocusSessionsCount(date) + 1
  writeFocusSessionsCount(next, date)
  return next
}


export function completeFocusTimerIfDue(): {
  state: FocusTimerState | null
  completed: boolean
} {
  if (!import.meta.client) return { state: null, completed: false }

  const state = readFocusTimerState()
  if (!state) return { state: null, completed: false }

  if (!state.isRunning || typeof state.endsAt !== 'number') {
    return { state, completed: false }
  }

  const remainingSeconds = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000))
  if (remainingSeconds > 0) {
    return {
      state: { ...state, remainingSeconds },
      completed: false,
    }
  }

  const minutes = Math.max(1, Math.round(getFocusPresetSeconds(state.preset) / 60))
  incrementFocusSessionsCount()
  recordFocusModeSession(state.preset, minutes)
  const next: FocusTimerState = {
    preset: state.preset,
    remainingSeconds: 0,
    isRunning: false,
    endsAt: null,
  }
  writeFocusTimerState(next)
  emitFocusTimerUpdate(next)
  if (import.meta.client) {
    window.dispatchEvent(
      new CustomEvent('cof:focus-session-complete', { detail: { preset: state.preset } })
    )
  }
  return { state: next, completed: true }
}
