<template>
  <section class="focus-page" aria-label="Фокус" data-tour="focus-page">
    <div class="focus-grid page-enter-stack" :class="{ 'is-reordering': Boolean(dragWidgetId) }">
      <AnalyticsWidgetShell
        class="session-shell"
        :class="slotClass('session')"
        title="Сессия"
        :subtitle="sessionSubtitle"
        :icon="Target"
        :span="4"
        enter="fade-up"
        :style="tileStyle('session')"
        :dragging="isDragging('session')"
        :drop-target="isDrop('session')"
        drag-label="Перетащить виджет сессии"
        v-bind="dragHandlers('session')"
      >
        <div class="timer-body">
          <div class="timer-stage" :class="{ running: isRunning }">
            <svg viewBox="0 0 220 220" class="timer-ring" role="img" aria-label="Таймер фокуса">
              <g class="ring-ticks">
                <line
                  v-for="tick in ringTicks"
                  :key="tick.index"
                  x1="110"
                  y1="15"
                  x2="110"
                  y2="29"
                  :class="{ active: tick.active }"
                  :style="{ '--tick-delay': `${tick.delay}ms` }"
                  :transform="`rotate(${tick.angle} 110 110)`"
                />
              </g>
            </svg>

            <div class="timer-center">
              <div class="timer-center__icon">
                <Target :size="24" />
              </div>
              <strong>{{ formattedTime }}</strong>
              <span>{{ isRunning ? 'идёт сессия' : 'готов к старту' }}</span>
            </div>
          </div>

          <div class="timer-actions">
            <AppButton type="button" variant="primary" data-tour="focus-start" @click="toggleTimer">
              <Pause v-if="isRunning" :size="16" />
              <Play v-else :size="16" />
              {{ isRunning ? 'Пауза' : 'Старт' }}
            </AppButton>
            <AppButton type="button" variant="secondary" @click="resetTimer">
              <RotateCcw :size="16" />
              Сброс
            </AppButton>
          </div>
        </div>
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        class="today-shell"
        :class="slotClass('today')"
        title="Счёт"
        subtitle="Сессии, завершённые сегодня"
        :icon="Flame"
        :span="4"
        enter="bounce-in"
        :style="tileStyle('today')"
        :dragging="isDragging('today')"
        :drop-target="isDrop('today')"
        drag-label="Перетащить счётчик сессий"
        v-bind="dragHandlers('today')"
      >
        <div class="today-body">
          <div class="today-stat">
            <strong>{{ completedSessions }}</strong>
            <span>{{ sessionLabel }}</span>
          </div>

          <div class="today-progress">
            <div class="today-progress__meta">
              <span>Сессия</span>
              <span>{{ progressPercent }}%</span>
            </div>
            <div class="today-progress__track" role="progressbar" :aria-valuenow="progressPercent" aria-valuemin="0" aria-valuemax="100">
              <span class="today-progress__fill" :style="{ width: `${progressPercent}%` }" />
            </div>
            <p class="today-tip">
              Выберите режим, задайте минуты и нажмите «Старт». Счётчик дня сохранится сам.
            </p>
          </div>
        </div>
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        class="mode-shell"
        :class="slotClass('mode')"
        title="Режимы"
        subtitle="Пресеты и свой таймер"
        :icon="Timer"
        :span="8"
        enter="slide-left"
        :style="tileStyle('mode')"
        :dragging="isDragging('mode')"
        :drop-target="isDrop('mode')"
        drag-label="Перетащить виджет режимов"
        v-bind="dragHandlers('mode')"
      >
        <div class="mode-body">
          <div class="mode-main">
            <div
              class="preset-seg"
              data-tour="focus-presets"
              role="radiogroup"
              aria-label="Пресеты фокуса"
              @wheel.stop
            >
              <div
                v-for="(preset, index) in presets"
                :key="preset.key"
                class="preset-chip"
                :class="{ active: activePreset.key === preset.key, custom: preset.custom }"
                :style="preset.color ? { '--mode-color': preset.color } : undefined"
              >
                <button
                  type="button"
                  class="preset-chip__select"
                  role="radio"
                  :aria-checked="activePreset.key === preset.key"
                  :aria-label="`${preset.label}, ${preset.minutes} мин`"
                  @click="setPreset(preset.key)"
                >
                  <span class="preset-chip__index" aria-hidden="true">{{ index + 1 }}</span>
                  <span class="preset-chip__copy">
                    <span class="preset-chip__label">{{ preset.label }}</span>
                    <em>мин</em>
                  </span>
                </button>
                <input
                  class="preset-chip__value"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  max="180"
                  :value="preset.minutes"
                  :aria-label="`Минуты для режима ${preset.label}`"
                  @focus="activatePreset(preset.key)"
                  @change="onPresetMinutes(preset.key, $event)"
                />
                <button
                  v-if="preset.custom"
                  type="button"
                  class="preset-chip__menu"
                  :class="{ armed: armedDeleteKey === preset.key }"
                  :aria-label="
                    armedDeleteKey === preset.key
                      ? `Удалить режим ${preset.label}`
                      : `Меню режима ${preset.label}`
                  "
                  @click.stop="onCustomMenuClick(preset.key)"
                  @pointerenter="cancelDisarm(preset.key)"
                  @pointerleave="scheduleDisarm(preset.key)"
                >
                  <template v-if="armedDeleteKey === preset.key">
                    <Trash2 :size="14" aria-hidden="true" />
                    <span>Удалить</span>
                  </template>
                  <MoreVertical v-else :size="16" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="mode-side">
              <div class="custom-mode">
                <p class="custom-mode__title">Свой режим</p>
                <div class="custom-mode__row">
                  <AppInput
                    v-model="draftMode.label"
                    size="sm"
                    placeholder="Название"
                    aria-label="Название режима"
                  />
                  <input
                    class="custom-mode__minutes"
                    type="number"
                    inputmode="numeric"
                    min="1"
                    max="180"
                    :value="draftMode.minutes"
                    aria-label="Минуты режима"
                    @change="onDraftMinutes"
                  />
                  <AppCustomColorPicker
                    v-model="draftMode.colorHex"
                    compact
                    inline
                    label="Цвет режима"
                    :active="true"
                  />
                </div>
                <div class="custom-mode__icons">
                  <AppIconPicker v-model="draftMode.icon" />
                </div>
                <AppButton type="button" variant="secondary" size="sm" @click="addCustomMode">
                  <Plus :size="16" />
                  Добавить режим
                </AppButton>
              </div>
            </div>
          </div>

          <div class="mode-task">
            <AppFormField label="Задача сессии">
              <BoardTaskPicker
                v-model="selectedTaskIds"
                :tasks="focusTasks"
                single
                numbered
                hide-create
                allow-empty
                empty-label="Без задачи"
                label="Задача сессии"
                show-type
              />
            </AppFormField>
          </div>
        </div>
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        class="mode-stats-shell"
        :class="slotClass('stats')"
        title="По режимам"
        subtitle="Куда ушли минуты фокуса"
        :icon="BarChart3"
        :span="12"
        enter="wipe-up"
        :style="tileStyle('stats')"
        :dragging="isDragging('stats')"
        :drop-target="isDrop('stats')"
        drag-label="Перетащить статистику режимов"
        v-bind="dragHandlers('stats')"
      >
        <div class="mode-stats">
          <article
            v-for="row in modeStatRows"
            :key="row.key"
            class="mode-stat"
            :style="{ '--mode-color': row.color }"
          >
            <header class="mode-stat__head">
              <span class="mode-stat__icon" aria-hidden="true">
                <component
                  :is="row.icon"
                  :size="16"
                  :weight="row.custom ? 'bold' : undefined"
                />
              </span>
              <strong>{{ row.label }}</strong>
              <em>{{ row.minutes }} мин</em>
            </header>
            <div class="mode-stat__track" aria-hidden="true">
              <span class="mode-stat__fill" :style="{ width: `${row.share}%` }" />
            </div>
            <p class="mode-stat__meta">
              {{ row.sessions }} {{ sessionWord(row.sessions) }} · {{ row.share }}% времени
            </p>
          </article>
          <p v-if="!modeStatRows.length" class="mode-stats__empty">
            Завершите сессии — здесь появится разбивка по режимам.
          </p>
        </div>
      </AnalyticsWidgetShell>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { FocusWidgetId } from '~/stores/ui.store'
import { accessAwareStorage } from '~/utils/accessStorage'
import { boardIconComponent } from '~/utils/boardIcons'
import {
    FOCUS_STATE_KEY,
    completeFocusTimerIfDue,
    emitFocusTimerUpdate,
    getFocusPresetSeconds,
    readFocusCustomModes,
    readFocusDurations,
    readFocusModeStats,
    readFocusSessionsCount,
    readFocusTaskId,
    writeFocusCustomModes,
    writeFocusDurations,
    writeFocusTaskId,
    writeFocusTimerState,
    type FocusCustomMode,
    type FocusPresetKey,
} from '~/utils/focusTimer'
import {
    BarChart3,
    Coffee,
    Flame,
    MoreVertical,
    Pause,
    Play,
    Plus,
    RotateCcw,
    Target,
    Timer,
    Trash2,
} from 'lucide-vue-next'
import { isArchivedTask } from '~/utils/taskArchive'

type ModeIconKey = string

const FOCUS_SLOT_BY_INDEX = ['a', 'c', 'b', 'd'] as const

const BUILTIN_COLORS: Record<'focus' | 'short' | 'long', string> = {
  focus: 'var(--accent)',
  short: 'var(--warning)',
  long: 'var(--success)',
}

const { toast } = useNotification()
const guidedTour = useGuidedTourStore()
const { trigger } = useFeedback()
const tasksStore = useTasksStore()
const uiStore = useUIStore()

const dragWidgetId = ref<FocusWidgetId | null>(null)
const dropTargetId = ref<FocusWidgetId | null>(null)

function widgetOrderIndex(id: FocusWidgetId) {
  return Math.max(0, uiStore.focusWidgetOrder.indexOf(id))
}

function slotClass(id: FocusWidgetId) {
  return `focus-slot--${FOCUS_SLOT_BY_INDEX[widgetOrderIndex(id)] || 'd'}`
}

function tileStyle(id: FocusWidgetId) {
  return {
    '--enter-delay': `${widgetOrderIndex(id) * 55}ms`,
  }
}

function isDragging(id: FocusWidgetId) {
  return dragWidgetId.value === id
}

function isDrop(id: FocusWidgetId) {
  return dropTargetId.value === id && dragWidgetId.value !== id
}

function dragHandlers(id: FocusWidgetId) {
  return {
    onDragstart: (event: DragEvent) => onTileDragStart(id, event),
    onDragend: onTileDragEnd,
    onDragover: () => onTileDragOver(id),
    onDragenter: () => onTileDragEnter(id),
    onDragleave: (event: DragEvent) => onTileDragLeave(id, event),
    onDrop: () => onTileDrop(id),
  }
}

function onTileDragStart(id: FocusWidgetId, event: DragEvent) {
  dragWidgetId.value = id
  dropTargetId.value = null
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', id)
  const tile = (event.currentTarget as HTMLElement | null)?.closest('.widget-shell')
  if (tile instanceof HTMLElement) {
    const rect = tile.getBoundingClientRect()
    event.dataTransfer.setDragImage(tile, Math.min(36, rect.width / 4), 24)
  }
}

function onTileDragOver(id: FocusWidgetId) {
  if (!dragWidgetId.value || dragWidgetId.value === id) return
  dropTargetId.value = id
}

function onTileDragEnter(id: FocusWidgetId) {
  if (!dragWidgetId.value || dragWidgetId.value === id) return
  dropTargetId.value = id
}

function onTileDragLeave(id: FocusWidgetId, event: DragEvent) {
  const related = event.relatedTarget as Node | null
  const current = event.currentTarget as HTMLElement | null
  if (current && related && current.contains(related)) return
  if (dropTargetId.value === id) dropTargetId.value = null
}

function onTileDrop(id: FocusWidgetId) {
  if (dragWidgetId.value) {
    uiStore.swapFocusWidgets(dragWidgetId.value, id)
  }
  dragWidgetId.value = null
  dropTargetId.value = null
}

function onTileDragEnd() {
  dragWidgetId.value = null
  dropTargetId.value = null
}

const customDurations = ref(readFocusDurations())
const customModes = ref<FocusCustomMode[]>(readFocusCustomModes())
const modeStats = ref(readFocusModeStats())
const selectedTaskId = ref(readFocusTaskId())
const selectedTaskIds = computed({
  get: () => (selectedTaskId.value ? [selectedTaskId.value] : []),
  set: (ids: string[]) => {
    selectedTaskId.value = ids[0] || ''
  },
})

const draftMode = reactive({
  label: '',
  minutes: 25,
  colorHex: '#5b8def',
  icon: 'zap' as ModeIconKey,
})

const presets = computed(() => {
  const builtins = [
    {
      key: 'focus' as FocusPresetKey,
      label: 'Фокус',
      minutes: customDurations.value.focus,
      icon: Target,
      color: BUILTIN_COLORS.focus,
      custom: false,
    },
    {
      key: 'short' as FocusPresetKey,
      label: 'Пауза',
      minutes: customDurations.value.short,
      icon: Coffee,
      color: BUILTIN_COLORS.short,
      custom: false,
    },
    {
      key: 'long' as FocusPresetKey,
      label: 'Отдых',
      minutes: customDurations.value.long,
      icon: Timer,
      color: BUILTIN_COLORS.long,
      custom: false,
    },
  ]
  const customs = customModes.value.map((mode) => ({
    key: mode.id as FocusPresetKey,
    label: mode.label,
    minutes: mode.minutes,
    icon: boardIconComponent(mode.icon),
    color: mode.color,
    custom: true,
  }))
  return [...builtins, ...customs]
})

const activePresetKey = ref<FocusPresetKey>('focus')
const remainingSeconds = ref(getFocusPresetSeconds('focus'))
const isRunning = ref(false)
const completedSessions = ref(0)
let intervalId: number | null = null

const activePreset = computed(() =>
  presets.value.find((preset) => preset.key === activePresetKey.value) ?? presets.value[0]
)

const modeStatRows = computed(() => {
  const stats = modeStats.value
  const totalMinutes = Object.values(stats).reduce((sum, row) => sum + row.minutes, 0)
  return presets.value
    .map((preset) => {
      const row = stats[preset.key] || { sessions: 0, minutes: 0 }
      return {
        key: preset.key,
        label: preset.label,
        icon: preset.icon,
        color: preset.color,
        custom: preset.custom,
        sessions: row.sessions,
        minutes: row.minutes,
        share: totalMinutes > 0 ? Math.round((row.minutes / totalMinutes) * 100) : 0,
      }
    })
    .filter((row) => row.sessions > 0 || row.minutes > 0)
})

function sessionWord(count: number) {
  if (count % 10 === 1 && count % 100 !== 11) return 'сессия'
  if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) return 'сессии'
  return 'сессий'
}

function onDraftMinutes(event: Event) {
  const raw = (event.target as HTMLInputElement).value
  draftMode.minutes = Math.min(180, Math.max(1, Math.round(Number(raw) || 1)))
}

function addCustomMode() {
  const label = draftMode.label.trim().slice(0, 24) || 'Режим'
  const id = `custom-${Date.now().toString(36)}`
  const next: FocusCustomMode = {
    id,
    label,
    minutes: draftMode.minutes,
    color: draftMode.colorHex,
    icon: draftMode.icon,
  }
  customModes.value = [...customModes.value, next]
  writeFocusCustomModes(customModes.value)
  draftMode.label = ''
  draftMode.minutes = 25
  setPreset(id)
}

function removeCustomMode(key: FocusPresetKey) {
  customModes.value = customModes.value.filter((mode) => mode.id !== key)
  writeFocusCustomModes(customModes.value)
  if (activePresetKey.value === key) {
    setPreset('focus')
  }
}

const armedDeleteKey = ref<FocusPresetKey | ''>('')
let disarmTimer: ReturnType<typeof setTimeout> | null = null

function clearDisarmTimer() {
  if (!disarmTimer) return
  clearTimeout(disarmTimer)
  disarmTimer = null
}

function cancelDisarm(key: FocusPresetKey) {
  if (armedDeleteKey.value !== key) return
  clearDisarmTimer()
}

function scheduleDisarm(key: FocusPresetKey) {
  if (armedDeleteKey.value !== key) return
  clearDisarmTimer()
  disarmTimer = setTimeout(() => {
    if (armedDeleteKey.value === key) armedDeleteKey.value = ''
    disarmTimer = null
  }, 2000)
}

function onCustomMenuClick(key: FocusPresetKey) {
  if (armedDeleteKey.value === key) {
    clearDisarmTimer()
    armedDeleteKey.value = ''
    removeCustomMode(key)
    return
  }
  clearDisarmTimer()
  armedDeleteKey.value = key
}

const focusTasks = computed(() =>
  tasksStore.tasks.filter(
    (task) => task.type.startsWith('TASK_') && !task.done && !isArchivedTask(task)
  )
)

const selectedTaskTitle = computed(
  () => focusTasks.value.find((task) => task.id === selectedTaskId.value)?.title || ''
)

const sessionSubtitle = computed(() => {
  const mins = `${activePreset.value.minutes} мин`
  if (selectedTaskTitle.value) {
    return isRunning.value
      ? `${selectedTaskTitle.value} · идёт · ${mins}`
      : `${selectedTaskTitle.value} · ${mins}`
  }
  return isRunning.value ? `Идёт · ${mins}` : `Таймер · ${mins}`
})

const totalSeconds = computed(() => activePreset.value.minutes * 60)
const progress = computed(() => {
  if (!totalSeconds.value) return 0
  return 1 - remainingSeconds.value / totalSeconds.value
})
const progressPercent = computed(() => Math.round(progress.value * 100))
const sessionLabel = computed(() => {
  const count = completedSessions.value
  if (count % 10 === 1 && count % 100 !== 11) return 'сессия'
  if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) return 'сессии'
  return 'сессий'
})
const ringTicks = computed(() => {
  const active = Math.round(progress.value * 56)
  return Array.from({ length: 56 }, (_, index) => ({
    index,
    angle: index * (360 / 56),
    active: index < active,
    delay: Math.max(0, 120 + index * 13 - index * index * 0.09),
  }))
})
const formattedTime = computed(() => {
  const minutes = Math.floor(remainingSeconds.value / 60)
  const seconds = remainingSeconds.value % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})

function emitTimerState() {
  emitFocusTimerUpdate({
    preset: activePresetKey.value,
    remainingSeconds: remainingSeconds.value,
    isRunning: isRunning.value,
    endsAt: isRunning.value ? Date.now() + remainingSeconds.value * 1000 : null,
  })
}

function setPreset(key: FocusPresetKey) {
  activePresetKey.value = key
  stopTimer()
  remainingSeconds.value = getFocusPresetSeconds(activePresetKey.value)
  persistState()
}

function activatePreset(key: FocusPresetKey) {
  if (activePresetKey.value === key) return
  setPreset(key)
}

function onPresetMinutes(key: FocusPresetKey, event: Event | string | number | undefined) {
  const raw = event instanceof Event ? (event.target as HTMLInputElement).value : event
  const minutes = Math.min(180, Math.max(1, Math.round(Number(raw) || 1)))
  if (key === 'focus' || key === 'short' || key === 'long') {
    customDurations.value = {
      ...customDurations.value,
      [key]: minutes,
    }
    writeFocusDurations(customDurations.value)
  } else {
    customModes.value = customModes.value.map((mode) =>
      mode.id === key ? { ...mode, minutes } : mode
    )
    writeFocusCustomModes(customModes.value)
  }
  if (activePresetKey.value === key && !isRunning.value) {
    remainingSeconds.value = minutes * 60
  }
  persistState()
}

watch(selectedTaskId, (taskId) => {
  if (taskId && !focusTasks.value.some((task) => task.id === taskId)) {
    selectedTaskId.value = ''
    return
  }
  writeFocusTaskId(taskId)
})

function toggleTimer() {
  if (isRunning.value) {
    stopTimer()
    persistState()
    return
  }

  if (remainingSeconds.value <= 0) {
    remainingSeconds.value = totalSeconds.value
  }

  isRunning.value = true
  guidedTour.handleAction('focus-started')
  intervalId = window.setInterval(tick, 1000)
  persistState()
}

function finishSession(fromAway = false) {
  stopTimer()
  remainingSeconds.value = 0
  // Force overdue so the shared completer records the session once.
  writeFocusTimerState({
    preset: activePresetKey.value,
    remainingSeconds: 0,
    isRunning: true,
    endsAt: Date.now() - 1000,
  })
  const { completed } = completeFocusTimerIfDue()
  if (completed) {
    loadSessions()
    toast({
      type: 'success',
      message: fromAway
        ? `${activePreset.value.label} завершён (пока вас не было)`
        : `${activePreset.value.label} завершён`,
    })
    void trigger('focusComplete')
    return
  }
  loadSessions()
  persistState()
}

function tick() {
  if (remainingSeconds.value > 1) {
    remainingSeconds.value -= 1
    persistState()
    return
  }

  finishSession(false)
}

function resetTimer() {
  stopTimer()
  remainingSeconds.value = totalSeconds.value
  persistState()
}

function stopTimer() {
  isRunning.value = false
  if (intervalId) {
    window.clearInterval(intervalId)
    intervalId = null
  }
}

function loadSessions() {
  completedSessions.value = readFocusSessionsCount()
  modeStats.value = readFocusModeStats()
}

function persistState() {
  accessAwareStorage.setItem(
    FOCUS_STATE_KEY,
    JSON.stringify({
      preset: activePresetKey.value,
      remainingSeconds: remainingSeconds.value,
      isRunning: isRunning.value,
      endsAt: isRunning.value ? Date.now() + remainingSeconds.value * 1000 : null,
    })
  )
  emitTimerState()
}

function applyRestoredState(state: {
  preset?: FocusPresetKey
  remainingSeconds?: number
  isRunning?: boolean
  endsAt?: number | null
}) {
  if (state.preset && presets.value.some((preset) => preset.key === state.preset)) {
    activePresetKey.value = state.preset
  }
  if (Number.isFinite(state.remainingSeconds)) {
    remainingSeconds.value = Math.max(0, Number(state.remainingSeconds))
  }
}

function restoreState() {
  try {
    const due = completeFocusTimerIfDue()
    if (due.completed && due.state) {
      applyRestoredState(due.state)
      loadSessions()
      toast({
        type: 'success',
        message: `${getPresetLabel(due.state.preset)} завершён (пока вас не было)`,
      })
      void trigger('focusComplete')
      return
    }

    const raw = accessAwareStorage.getItem(FOCUS_STATE_KEY)
    if (!raw) return
    const state = JSON.parse(raw) as {
      preset?: FocusPresetKey
      remainingSeconds?: number
      isRunning?: boolean
      endsAt?: number | null
    }
    applyRestoredState(state)

    if (state.isRunning && state.endsAt) {
      remainingSeconds.value = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000))
      if (remainingSeconds.value > 0) {
        isRunning.value = true
        intervalId = window.setInterval(tick, 1000)
      } else {
        finishSession(true)
      }
    }
  } catch {
    accessAwareStorage.removeItem(FOCUS_STATE_KEY)
  }
}

function getPresetLabel(preset: FocusPresetKey) {
  return presets.value.find((item) => item.key === preset)?.label || 'Фокус'
}

function handleFocusTimerAction(event: Event) {
  const detail = (event as CustomEvent<{ action?: 'toggle' | 'reset' }>).detail
  if (!detail?.action) return

  if (detail.action === 'toggle') {
    toggleTimer()
    return
  }

  if (detail.action === 'reset') {
    resetTimer()
  }
}

function handleSessionComplete() {
  loadSessions()
  if (isRunning.value) {
    stopTimer()
    remainingSeconds.value = 0
  }
}

onMounted(() => {
  loadSessions()
  restoreState()
  window.addEventListener('cof:focus-timer-action', handleFocusTimerAction)
  window.addEventListener('cof:focus-session-complete', handleSessionComplete)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  emitTimerState()
})

function handleVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  const due = completeFocusTimerIfDue()
  if (due.completed && due.state) {
    applyRestoredState(due.state)
    stopTimer()
    loadSessions()
    toast({
      type: 'success',
      message: `${getPresetLabel(due.state.preset)} завершён`,
    })
    void trigger('focusComplete')
    return
  }
  if (due.state?.isRunning && due.state.endsAt) {
    remainingSeconds.value = due.state.remainingSeconds
    if (!intervalId && remainingSeconds.value > 0) {
      isRunning.value = true
      intervalId = window.setInterval(tick, 1000)
    }
  }
}

onBeforeUnmount(() => {
  clearDisarmTimer()
  persistState()
  window.removeEventListener('cof:focus-timer-action', handleFocusTimerAction)
  window.removeEventListener('cof:focus-session-complete', handleSessionComplete)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  stopTimer()
})
</script>

<style scoped lang="scss">
.focus-page {
  display: flex;
  flex-direction: column;
  gap: var(--panel-gap);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow: visible;
}

.focus-grid {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: minmax(260px, 0.85fr) minmax(0, 1.35fr);
  grid-template-rows: auto auto auto;
  grid-template-areas:
    'a b'
    'c b'
    'd d';
  grid-auto-flow: dense;
  gap: var(--panel-gap);
  width: 100%;
  min-height: 0;
  align-items: start;

  &.is-reordering {
    :deep(article.widget-shell) {
      transition: opacity var(--transition-standard), transform var(--transition-standard);
    }
  }

  :deep(.widget-shell[class*='enter-']) {
    animation-delay: var(--enter-delay, 0ms);
  }

  :deep(article.widget-shell.span-4),
  :deep(article.widget-shell.span-6),
  :deep(article.widget-shell.span-8),
  :deep(article.widget-shell.span-12) {
    --tile-h: auto;
    height: auto !important;
    min-height: 0;
  }

  :deep(article.focus-slot--a),
  :deep(article.focus-slot--c) {
    height: auto !important;
    overflow: visible;

    .widget-shell__body {
      flex: 0 1 auto;
      min-height: 0;
      overflow: visible;
    }
  }

  :deep(article.focus-slot--a) {
    grid-area: a !important;
    min-width: 0;
  }

  :deep(article.focus-slot--c) {
    grid-area: c !important;
    min-width: 0;
  }

  :deep(article.focus-slot--b) {
    grid-area: b !important;
    align-self: start;
    min-width: 0;
    height: auto !important;
    min-height: 0;
    overflow: visible;

    .widget-shell__body {
      flex: 0 1 auto;
      min-height: 0;
      overflow: visible;
    }
  }

  :deep(article.focus-slot--b.mode-shell) {
    align-self: stretch;
    height: 100% !important;
    overflow: hidden;

    .widget-shell__body {
      flex: 1 1 auto;
      overflow: auto;
    }
  }

  :deep(article.focus-slot--d) {
    grid-area: d !important;
    --tile-h: auto;
    height: auto !important;
    min-height: 0;
    overflow: visible;
  }

  :deep(article.mode-shell) {
    container-type: inline-size;
    container-name: focus-mode;
  }

  :deep(article.session-shell),
  :deep(article.today-shell) {
    container-type: inline-size;
  }
}

.focus-aside {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  white-space: nowrap;
}

.timer-body {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  min-height: 0;
  width: 100%;
}

.timer-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 200px);
  aspect-ratio: 1;
  flex: 0 0 auto;
  margin-inline: auto;
}

.timer-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  transform-origin: 50% 50%;
  overflow: visible;
}

.ring-ticks line {
  stroke: color-mix(in srgb, var(--color-accent) 18%, transparent);
  stroke-dasharray: 14;
  stroke-dashoffset: 14;
  stroke-linecap: round;
  stroke-width: 2.8;
  opacity: 0.7;
  animation: focus-tick-in var(--duration-emphasized) var(--ease-emphasized) var(--tick-delay) both;
  transition:
    stroke var(--transition-standard),
    opacity var(--transition-standard);

  &.active {
    stroke: var(--color-accent);
    opacity: 1;
  }
}

.timer-center {
  position: absolute;
  inset: 0;
  width: min(74%, 280px);
  margin: auto;
  color: var(--color-text-primary);
  opacity: 0;
  transform: scale(0.97);
  animation: focus-value-in var(--duration-emphasized) var(--ease-emphasized) var(--duration-emphasized) both;
  pointer-events: none;

  .timer-center__icon,
  strong {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
  }

  .timer-center__icon {
    top: calc(50% - 64px);
    display: grid;
    place-items: center;
    color: var(--color-accent);
  }

  strong {
    top: 50%;
    width: auto;
    min-width: 5.25ch;
    max-width: 100%;
    font-family: 'Space Grotesk', var(--font-sans);
    font-size: clamp(1.8rem, 4vw, 2.8rem);
    font-weight: var(--weight-bold);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.055em;
    line-height: 0.82;
    text-align: center;
    white-space: nowrap;
    transform: translate(-50%, -50%);
  }

  span {
    position: absolute;
    top: calc(50% + 40px);
    left: 50%;
    transform: translateX(-50%);
    max-width: 100%;
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: 1;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.timer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  max-width: 220px;
}

.mode-body {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--space-3);
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.mode-main {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: var(--space-3);
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.mode-task {
  flex: 0 0 auto;
  min-width: 0;
}

@container focus-mode (max-width: 520px) {
  .mode-main {
    flex-direction: column;
  }

  .preset-seg {
    flex: 1 1 0;
    min-height: calc(var(--space-12) * 3 + var(--space-1) * 2);
    max-height: min(50dvh, calc(var(--space-12) * 6 + var(--space-1) * 5));
  }

  .mode-side {
    flex: 0 0 auto;
  }
}

@container (max-width: 320px) {
  .timer-actions {
    max-width: none;
  }

  .today-body {
    gap: var(--space-2);
  }
}

.mode-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  align-self: stretch;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  width: 100%;
  height: auto;
  overflow: hidden;
}

.preset-seg {
  @include nest-shell(var(--radius-md), var(--space-1));
  @include hide-scrollbar;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 0;
  width: 100%;
  height: auto;
  min-height: calc(var(--space-12) * 3 + var(--space-1) * 2);
  max-height: 100%;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
}

.preset-chip {
  @include nest-item;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
  width: 100%;
  min-height: var(--space-12);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  color: var(--color-text-secondary);
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &.custom {
    grid-template-columns: minmax(0, 1fr) auto auto;

    .preset-chip__index {
      color: var(--mode-color, var(--color-accent));
      background: color-mix(in srgb, var(--mode-color, var(--color-accent)) 14%, transparent);
    }
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active) {
      background: color-mix(in srgb, var(--mode-color, var(--color-accent)) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active {
    background: var(--mode-color, var(--color-accent));
    color: var(--color-bg);

    .preset-chip__index,
    .preset-chip__copy em,
    .preset-chip__value,
    .preset-chip__menu {
      color: inherit;
    }

    .preset-chip__copy em {
      opacity: 0.85;
    }

    .preset-chip__menu {
      background: color-mix(in srgb, var(--color-bg) 18%, transparent);

      &.armed {
        color: var(--color-error);
        background: color-mix(in srgb, var(--color-error) 16%, transparent);
      }
    }
  }
}

.preset-chip__menu {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  flex: 0 0 auto;
  width: var(--touch-target);
  min-width: var(--touch-target);
  height: var(--touch-target);
  margin: 0;
  padding: 0;
  border: none;
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &.armed {
    width: auto;
    padding-inline: var(--space-2);
    color: var(--color-error);
    background: color-mix(in srgb, var(--color-error) 12%, transparent);
  }

  @media (hover: hover) and (pointer: fine) {
    &.armed:hover {
      color: var(--color-error);
      background: color-mix(in srgb, var(--color-error) 22%, transparent);
    }
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 1px;
  }
}

.custom-mode {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: grid;
  gap: var(--space-2);
  flex: 0 0 auto;
  align-content: start;
  width: 100%;
  min-height: 0;
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
}

.custom-mode__title {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.custom-mode__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 4.5ch auto;
  gap: var(--space-2);
  align-items: center;
  min-width: 0;

  :deep(.custom-color-picker) {
    justify-self: end;
  }

  :deep(.color-trigger),
  :deep(.color-preview) {
    width: var(--control-height-sm);
    height: var(--control-height-sm);
    min-width: var(--control-height-sm);
    min-height: var(--control-height-sm);
  }
}

.custom-mode__minutes {
  width: 100%;
  min-width: 0;
  height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-0);
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: center;
  appearance: textfield;
  -webkit-tap-highlight-color: transparent;
  transition:
    border-color var(--transition-standard),
    box-shadow var(--transition-standard),
    background var(--transition-standard);

  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    }
  }

  &:focus,
  &:focus-visible {
    outline: none;
    border-color: var(--color-accent);
    background: var(--color-surface-2);
    box-shadow: var(--shadow-sm);
  }
}

.custom-mode__icons {
  min-width: 0;
}

.mode-stats-shell {
  grid-column: 1 / -1;
}

.mode-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: var(--space-3);
  width: 100%;
  min-width: 0;
}

.mode-stat {
  @include nest-shell(var(--radius-md), var(--space-3));
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  transition:
    transform var(--transition-standard),
    box-shadow var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
  }
}

.mode-stat__head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;

  strong {
    @include text-ellipsis;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  em {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
    font-style: normal;
    font-weight: var(--weight-semibold);
    white-space: nowrap;
  }
}

.mode-stat__icon {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--mode-color, var(--color-accent)) 16%, transparent);
  color: var(--mode-color, var(--color-accent));
}

.mode-stat__track {
  height: 6px;
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.mode-stat__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--mode-color, var(--color-accent));
}

.mode-stat__meta {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
}

.mode-stats__empty {
  @include meta-text;
  grid-column: 1 / -1;
  margin: 0;
}

.preset-chip__select {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: left;

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 1px;
  }
}

.preset-chip__index {
  display: grid;
  place-items: center;
  width: var(--space-8);
  height: var(--space-8);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--color-accent);
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.preset-chip.active .preset-chip__index {
  background: color-mix(in srgb, var(--color-bg) 18%, transparent);
}

.preset-chip__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.preset-chip__label {
  @include text-ellipsis;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  line-height: 1.2;
}

.preset-chip__copy em {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-style: normal;
  font-weight: var(--weight-medium);
}

.preset-chip__value {
  width: 3.4ch;
  min-width: 3.4ch;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font-family: 'Space Grotesk', var(--font-sans);
  font-size: clamp(1.6rem, 2.4vw, 2.1rem);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.04em;
  line-height: 1;
  text-align: right;
  appearance: textfield;

  &:focus-visible {
    outline: none;
    box-shadow: 0 1px 0 currentColor;
  }

  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
  }
}

.today-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
  width: 100%;
}

.today-stat {
  display: flex;
  flex-direction: row;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;

  strong {
    color: var(--color-text-primary);
    font-family: 'Space Grotesk', var(--font-sans);
    font-size: clamp(2rem, 6vw, 2.8rem);
    font-weight: var(--weight-bold);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.06em;
    line-height: 0.9;
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
}

.today-progress {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  width: 100%;
}

.today-progress__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
}

.today-progress__track {
  height: 8px;
  overflow: hidden;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.today-progress__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--color-accent);
  transition: width var(--transition-standard);
}

.today-tip {
  @include meta-text;
  @include text-clamp(2);
}

@keyframes focus-tick-in {
  from {
    opacity: 0;
    stroke-dashoffset: 14;
  }

  to {
    opacity: 0.7;
    stroke-dashoffset: 0;
  }
}

@keyframes focus-value-in {
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ring-ticks line,
  .timer-center {
    animation: none;
    opacity: 1;
    transform: none;
    stroke-dashoffset: 0;
  }
}

@include tablet {
  .focus-grid {
    gap: var(--space-3);
    grid-template-columns: minmax(220px, 0.9fr) minmax(0, 1.2fr);
    grid-template-rows: auto auto auto;
    grid-template-areas:
      'a b'
      'c b'
      'd d';
    align-items: start;

    :deep(article.focus-slot--a),
    :deep(article.focus-slot--c),
    :deep(article.focus-slot--d) {
      height: auto !important;
    }

    :deep(article.focus-slot--b) {
      height: 100% !important;
    }
  }

  .today-body {
    gap: var(--space-3);
  }
}

@include mobile {
  .focus-page {
    gap: var(--space-3);
  }

  .focus-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
    grid-template-areas:
      'a'
      'c'
      'b'
      'd';
    gap: var(--space-3);
    align-items: stretch;

    :deep(article.focus-slot--a),
    :deep(article.focus-slot--b),
    :deep(article.focus-slot--c),
    :deep(article.focus-slot--d),
    :deep(article.widget-shell.span-4),
    :deep(article.widget-shell.span-6),
    :deep(article.widget-shell.span-8),
    :deep(article.widget-shell.span-12) {
      --tile-h: auto;
      min-height: 0;
      height: auto !important;
      width: 100%;
      max-width: none;
    }
  }

  .today-body {
    gap: var(--space-3);
  }

  .mode-main {
    flex-direction: column;
  }

  .preset-chip {
    min-height: var(--space-12);
    flex: 0 0 auto;
  }

  .preset-seg {
    min-height: calc(var(--space-12) * 3 + var(--space-1) * 2);
    max-height: min(42dvh, calc(var(--space-12) * 5 + var(--space-1) * 4));
  }

  .custom-mode__row {
    grid-template-columns: minmax(0, 1fr) 4.5ch auto;
  }

  .timer-stage {
    width: min(100%, 220px);
  }

  .timer-center {
    width: min(76%, 220px);

    .timer-center__icon {
      top: calc(50% - 54px);
    }

    strong {
      font-size: clamp(2.4rem, 12vw, 3.4rem);
    }

    span {
      top: calc(50% + 34px);
      font-size: var(--text-xs);
    }
  }

  .timer-actions {
    max-width: none;

    :deep(.app-button) {
      flex: 1 1 140px;
      min-height: var(--space-11);
    }
  }

  .timer-body {
    gap: var(--space-4);
  }
}

@include narrow {
  .focus-page,
  .focus-grid {
    gap: var(--space-2);
  }
}

/* Тач-устройства: цель чипа пресета 48px, сам чип и текст не сдвигаются. */
@media (pointer: coarse), (max-width: 767px) {
  .preset-chip__select {
    padding-block: var(--space-2);
    margin-block: calc(var(--space-2) / -1);
  }
}

</style>
