<template>
  <section class="focus-page" aria-label="Фокус" data-tour="focus-page">
    <div class="focus-grid page-enter-stack">
      <AnalyticsWidgetShell
        class="today-shell"
        title="Сегодня"
        :subtitle="sessionStatusLabel"
        :icon="Flame"
        :span="4"
        enter="bounce-in"
        :draggable="false"
      >
        <div class="today-body">
          <div class="today-stat">
            <strong>{{ completedSessions }}</strong>
            <span>{{ sessionLabel }}</span>
          </div>

          <div class="today-progress" aria-label="Прогресс текущей сессии">
            <div class="today-progress__meta">
              <span>Сессия</span>
              <span>{{ progressPercent }}%</span>
            </div>
            <div class="today-progress__track" role="progressbar" :aria-valuenow="progressPercent" aria-valuemin="0" aria-valuemax="100">
              <span class="today-progress__fill" :style="{ width: `${progressPercent}%` }" />
            </div>
            <p class="today-tip">
              Задайте минуты в режиме, затем стартуйте. Счётчик дня сохраняется сам.
            </p>
          </div>
        </div>
      </AnalyticsWidgetShell>

      <AnalyticsWidgetShell
        title="Сессия"
        :subtitle="sessionSubtitle"
        :icon="Target"
        :span="4"
        enter="fade-up"
        :draggable="false"
      >
        <template #aside>
          <span class="focus-aside">{{ activePreset.minutes }} мин</span>
        </template>

        <div class="timer-body">
          <div class="timer-stage" :class="{ running: isRunning }">
            <svg viewBox="0 0 220 220" class="timer-ring" aria-label="Таймер фокуса">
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
        title="Режим"
        :subtitle="`${activePreset.minutes} мин`"
        :icon="Timer"
        :span="4"
        enter="slide-left"
        :draggable="false"
      >
        <div class="mode-body">
          <div class="preset-seg" data-tour="focus-presets" role="radiogroup" aria-label="Пресеты фокуса">
            <div
              v-for="preset in presets"
              :key="preset.key"
              class="preset-chip"
              :class="{ active: activePreset.key === preset.key }"
            >
              <button
                type="button"
                class="preset-chip__select"
                role="radio"
                :aria-checked="activePreset.key === preset.key"
                @click="setPreset(preset.key)"
              >
                <span class="preset-chip__icon" aria-hidden="true">
                  <component :is="preset.icon" :size="20" />
                </span>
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
            </div>
          </div>
          <AppFormField label="Задача сессии">
            <BoardTaskPicker
              v-model="selectedTaskIds"
              :tasks="focusTasks"
              single
              hide-create
              allow-empty
              empty-label="Без задачи"
              label="Задача сессии"
              show-type
            />
          </AppFormField>
        </div>
      </AnalyticsWidgetShell>
    </div>
  </section>
</template>

<script setup lang="ts">
import {
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Target,
  Timer,
} from 'lucide-vue-next'
import { accessAwareStorage } from '~/utils/accessStorage'
import {
  FOCUS_STATE_KEY,
  completeFocusTimerIfDue,
  emitFocusTimerUpdate,
  getFocusPresetSeconds,
  readFocusDurations,
  readFocusSessionsCount,
  readFocusTaskId,
  writeFocusDurations,
  writeFocusTaskId,
  writeFocusTimerState,
  type FocusPresetKey,
} from '~/utils/focusTimer'
import { isArchivedTask } from '~/utils/taskArchive'

const { toast } = useNotification()
const guidedTour = useGuidedTourStore()
const { trigger } = useFeedback()
const tasksStore = useTasksStore()

const customDurations = ref(readFocusDurations())
const selectedTaskId = ref(readFocusTaskId())
const selectedTaskIds = computed({
  get: () => (selectedTaskId.value ? [selectedTaskId.value] : []),
  set: (ids: string[]) => {
    selectedTaskId.value = ids[0] || ''
  },
})

const presets = computed(() => [
  { key: 'focus' as const, label: 'Фокус', minutes: customDurations.value.focus, icon: Target },
  { key: 'short' as const, label: 'Пауза', minutes: customDurations.value.short, icon: Coffee },
  { key: 'long' as const, label: 'Отдых', minutes: customDurations.value.long, icon: Timer },
])

const activePresetKey = ref<FocusPresetKey>('focus')
const remainingSeconds = ref(getFocusPresetSeconds('focus'))
const isRunning = ref(false)
const completedSessions = ref(0)
let intervalId: number | null = null

const activePreset = computed(() =>
  presets.value.find((preset) => preset.key === activePresetKey.value) ?? presets.value[0]
)

const focusTasks = computed(() =>
  tasksStore.tasks.filter(
    (task) => task.type.startsWith('TASK_') && !task.done && !isArchivedTask(task)
  )
)

const selectedTaskTitle = computed(
  () => focusTasks.value.find((task) => task.id === selectedTaskId.value)?.title || ''
)

const sessionSubtitle = computed(() => {
  const taskPart = selectedTaskTitle.value ? ` · ${selectedTaskTitle.value}` : ''
  return isRunning.value
    ? `${activePreset.value.label}${taskPart} · идёт`
    : `${activePreset.value.label}${taskPart} · готов`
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
const sessionStatusLabel = computed(() =>
  isRunning.value ? 'сессия идёт' : 'ожидание старта'
)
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
  customDurations.value = {
    ...customDurations.value,
    [key]: minutes,
  }
  writeFocusDurations(customDurations.value)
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
  flex: 1;
  gap: var(--space-4);
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
}

.focus-grid {
  display: grid;
  flex: 1;
  grid-template-columns: 300px minmax(0, 1fr) minmax(0, 1fr);
  grid-auto-flow: dense;
  gap: var(--space-4);
  width: 100%;
  min-height: 0;
  align-items: stretch;

  :deep(.widget-shell[class*='enter-']) {
    animation-delay: var(--enter-delay, 0ms);
  }

  :deep(.widget-shell.span-4) {
    grid-column: auto;
    --tile-h: 100%;
    height: 100%;
    min-height: var(--space-16);
  }

  :deep(.today-shell) {
    width: 300px;
    max-width: 300px;

    .widget-shell__body {
      flex: 1 1 auto;
      min-height: 0;
    }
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
  flex: 1 1 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-5);
  min-height: 0;
  width: 100%;
}

.timer-stage {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 220px);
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
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  width: 100%;
  gap: var(--space-3);
}

.preset-seg {
  @include nest-shell(var(--radius-md), var(--space-1));
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-1);
  width: 100%;
  min-height: 0;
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
  flex: 1 1 0;
  width: 100%;
  min-height: var(--space-14);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  color: var(--color-text-secondary);
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active) {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active {
    background: var(--color-accent);
    color: var(--color-bg);

    .preset-chip__icon,
    .preset-chip__copy em,
    .preset-chip__value {
      color: inherit;
    }

    .preset-chip__copy em {
      opacity: 0.85;
    }
  }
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

.preset-chip__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  color: var(--color-accent);
}

.preset-chip.active .preset-chip__icon {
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
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-4);
  min-height: 0;
  height: 100%;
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
    font-size: clamp(3.2rem, 22vw, 4.4rem);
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
  margin-top: auto;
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
  @include text-clamp(3);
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
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);

    :deep(.widget-shell.span-4) {
      grid-column: auto;
      --tile-h: auto;
      height: auto;
      min-height: 0;
    }

    :deep(.widget-shell.today-shell) {
      grid-column: 1 / -1;
      width: 100%;
      max-width: none;
    }
  }
}

@include mobile {
  .focus-page {
    gap: var(--space-3);
  }

  .focus-grid {
    grid-template-columns: 1fr;
    gap: var(--space-3);

    :deep(.widget-shell.span-4) {
      grid-column: span 1;
      --tile-h: auto;
      min-height: 0;
      height: auto;
    }

    :deep(.today-shell) {
      width: 100%;
      max-width: none;
    }
  }

  .preset-chip {
    min-height: var(--space-14);
    flex: 0 0 auto;
  }

  .timer-stage {
    width: min(100%, 240px);
  }

  .timer-center {
    width: min(76%, 240px);

    .timer-center__icon {
      top: calc(50% - 54px);
    }

    strong {
      font-size: clamp(2.6rem, 14vw, 3.8rem);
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
</style>
