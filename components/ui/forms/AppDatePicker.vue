<template>
  <div class="date-picker" :class="[`size-${size}`, { 'date-picker--inline': inline }]" ref="rootEl">
    <button
      v-if="!inline"
      :id="id"
      type="button"
      class="date-trigger"
      :aria-label="triggerLabel"
      :class="{ 'has-value': modelValue }"
      :aria-expanded="isOpen"
      :aria-invalid="invalid || undefined"
      :data-invalid="invalid ? '' : undefined"
      aria-haspopup="dialog"
      @click="toggleOpen"
      @keydown.esc="handleRootEsc"
    >
      <Calendar v-if="compact" :size="18" aria-hidden="true" />
      <span>{{ displayValue }}</span>
      <Calendar v-if="!compact" :size="16" aria-hidden="true" />
    </button>

    <Teleport to="body" :disabled="inline">
      <Transition name="date-pop" :css="!inline">
        <div
          v-if="isOpen || inline"
          ref="popoverEl"
          @keydown.tab="cyclePickerFocus($event)"
          class="date-popover"
          :class="{ 'date-popover--inline': inline, 'is-field-width': matchFieldWidth && !inline }"
          :role="inline ? 'group' : 'dialog'"
          :aria-label="label || 'Выбор даты'"
          :style="inline ? undefined : popoverStyle"
        >
          <div class="date-head">
            <button type="button" @click="shiftMonth(-1)" aria-label="Предыдущий месяц">
              <ChevronLeft :size="16" />
            </button>
          <strong>{{ monthLabel }}</strong>
          <button type="button" @click="shiftMonth(1)" aria-label="Следующий месяц">
            <ChevronRight :size="16" />
          </button>
        </div>

        <div class="weekdays">
          <span v-for="day in weekdays" :key="day">{{ day }}</span>
        </div>

        <div class="days-grid">
          <button
            v-for="day in calendarDays"
            :key="day.key"
            type="button"
            class="day-btn"
            :class="{ muted: !day.currentMonth, today: day.isToday, active: day.value === modelValue }"
            :disabled="day.disabled"
            :aria-label="day.value"
            :aria-pressed="day.value === modelValue"
            @click="selectDate(day.value)"
          >
            {{ day.label }}
          </button>
        </div>

        <div v-if="!inline" class="date-actions">
          <button type="button" @click="selectDate(todayValue)">Сегодня</button>
          <button type="button" @click="clearDate">Очистить</button>
        </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { cyclePickerFocus } from './pickerFocus'
import { placeFieldPopover } from './pickerPopover'
import Calendar from 'lucide-vue-next/dist/esm/icons/calendar.js'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    
    id?: string
    
    label?: string
    
    maxDate?: string
    
    autoOpen?: boolean
    inline?: boolean
    compact?: boolean
    matchFieldWidth?: boolean
    invalid?: boolean
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    modelValue: '',
    placeholder: 'Выберите дату',
    id: undefined,
    label: undefined,
    maxDate: undefined,
    autoOpen: false,
    inline: false,
    compact: false,
    matchFieldWidth: false,
    invalid: false,
    size: 'lg',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const popoverEl = ref<HTMLElement | null>(null)
const popoverStyle = ref<Record<string, string>>({
  top: '0px',
  left: '0px',
  width: '284px',
  maxHeight: '332px',
})
const isOpen = ref(false)
const viewDate = ref(createDateFromValue(props.modelValue) || new Date())
const weekdays = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС']

const todayValue = computed(() => toDateValue(new Date()))
const displayValue = computed(() => {
  if (!props.modelValue) return props.placeholder
  return new Date(`${props.modelValue}T00:00:00`).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
})
const monthLabel = computed(() =>
  viewDate.value.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
)
const triggerLabel = computed(() => {
  const name = props.label?.trim()
  if (!props.modelValue && props.compact) return name
  return name ? `${name}: ${displayValue.value}` : undefined
})
const calendarDays = computed(() => {
  const year = viewDate.value.getFullYear()
  const month = viewDate.value.getMonth()
  const first = new Date(year, month, 1)
  const start = new Date(first)
  const offset = (first.getDay() + 6) % 7
  start.setDate(first.getDate() - offset)

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const value = toDateValue(date)
    return {
      key: value,
      value,
      label: date.getDate(),
      currentMonth: date.getMonth() === month,
      isToday: value === todayValue.value,
      disabled: isAfterMax(value),
    }
  })
})

watch(
  () => props.modelValue,
  (value) => {
    const date = createDateFromValue(value)
    if (date) viewDate.value = date
  }
)

function toggleOpen() {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    nextTick(() => {
      updatePopoverPosition()
      const panel = popoverEl.value
      const current = panel?.querySelector<HTMLButtonElement>('.day-btn.active, .day-btn.today:not(:disabled)')
      ;(current ?? panel?.querySelector('button'))?.focus({ preventScroll: true })
      requestAnimationFrame(updatePopoverPosition)
    })
  }
}

function close() {
  if (!isOpen.value) return
  isOpen.value = false
  rootEl.value?.querySelector('button')?.focus({ preventScroll: true })
}

function handleRootEsc(event: KeyboardEvent) {
  if (!isOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !isOpen.value) return
  event.stopPropagation()
  close()
}

function updatePopoverPosition() {
  if (props.inline || !rootEl.value || !isOpen.value) return

  const viewportPadding = 12
  const isMobilePopover = window.matchMedia('(pointer: coarse), (max-width: 767px)').matches

  if (isMobilePopover) {
    popoverStyle.value = {
      top: 'auto',
      left: `${viewportPadding}px`,
      right: `${viewportPadding}px`,
      bottom: `${Math.max(10, viewportPadding)}px`,
      width: 'auto',
      maxHeight: `${window.innerHeight - viewportPadding * 2}px`,
    }
    return
  }

  const rect = rootEl.value.getBoundingClientRect()
  if (props.matchFieldWidth) {
    const group = rootEl.value.closest('[data-picker-width-anchor]')?.getBoundingClientRect()
    const anchor = group ? { left: group.left, width: group.width, top: rect.top, bottom: rect.bottom } : rect
    popoverStyle.value = placeFieldPopover(
      anchor, { width: window.innerWidth, height: window.innerHeight }, (popoverEl.value?.scrollHeight || 320) + 2, true,
    )
    return
  }
  const gap = 8
  const width = Math.min(Math.max(308, rect.width), window.innerWidth - viewportPadding * 2)
  const expectedHeight = popoverEl.value?.scrollHeight || 348
  const availableBelow = window.innerHeight - rect.bottom - viewportPadding
  const availableAbove = rect.top - viewportPadding
  const openUp = availableBelow < expectedHeight && availableAbove > availableBelow
  const maxHeight = Math.min(window.innerHeight - viewportPadding * 2, expectedHeight + 2)
  let left = rect.left

  left = Math.min(left, window.innerWidth - width - viewportPadding)
  left = Math.max(viewportPadding, left)

  popoverStyle.value = {
    top: openUp
      ? `${Math.max(viewportPadding, rect.top - gap - maxHeight)}px`
      : `${Math.min(rect.bottom + gap, window.innerHeight - viewportPadding - maxHeight)}px`,
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
  }
}

function shiftMonth(delta: number) {
  const next = new Date(viewDate.value)
  next.setMonth(next.getMonth() + delta, 1)
  const monthStart = new Date(next.getFullYear(), next.getMonth(), 1)
  if (isAfterMax(toDateValue(monthStart))) return
  viewDate.value = next
  nextTick(updatePopoverPosition)
}

function selectDate(value: string) {
  if (isAfterMax(value)) return
  emit('update:modelValue', value)
  close()
}

function clearDate() {
  emit('update:modelValue', '')
  close()
}

function handleClickOutside(event: MouseEvent) {
  const target = event.target as Node
  if (
    !rootEl.value?.contains(target) &&
    !popoverEl.value?.contains(target)
  ) {
    isOpen.value = false
  }
}

function toDateValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function createDateFromValue(value?: string) {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

function isAfterMax(value: string) {
  return !!props.maxDate && value > props.maxDate
}

onMounted(() => {
  document.addEventListener('mousedown', handleClickOutside)
  document.addEventListener('keydown', handleDocumentKeydown)
  window.addEventListener('resize', updatePopoverPosition)
  window.addEventListener('scroll', updatePopoverPosition, true)
  if (props.autoOpen) {
    isOpen.value = true
    nextTick(() => {
      updatePopoverPosition()
      requestAnimationFrame(updatePopoverPosition)
    })
  }
})
onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
  document.removeEventListener('keydown', handleDocumentKeydown)
  window.removeEventListener('resize', updatePopoverPosition)
  window.removeEventListener('scroll', updatePopoverPosition, true)
})
</script>

<style scoped lang="scss">
.date-picker {
  position: relative;
}

.date-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  inline-size: 100%;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  @include form-control(lg);
  height: var(--control-height-lg);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    box-shadow var(--transition-standard);

  .date-picker.size-md & {
    @include form-control(md);
    height: var(--control-height-md);
  }

  .date-picker.size-sm & {
    @include form-control(sm);
    height: var(--control-height-sm);
  }

  &:focus-visible {
    border-color: var(--color-accent);
    @include focus-ring;
  }

  &[data-invalid] {
    border-color: var(--color-error);

    &:focus-visible {
      border-color: var(--color-error);
      @include focus-ring(var(--focus-ring-shadow-error));
    }
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 7%, var(--color-surface-1));
    }
  }
}

.date-popover {
  @include glass;
  @include nest-shell(var(--radius-md), var(--space-2));
  position: fixed;
  display: grid;
  gap: var(--space-3);
  z-index: var(--z-dropdown);
  inline-size: min(284px, calc(100dvw - var(--space-6) - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)));
  max-height: min(332px, calc(100dvh - var(--space-6)));
  @include hide-scrollbar;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: var(--ui-border);
  background: var(--glass-surface);
  box-shadow: var(--shadow-md);
  -webkit-backdrop-filter: var(--glass-strong-filter);
  backdrop-filter: var(--glass-strong-filter);
}

@media (min-width: 768px) and (pointer: fine) {
  .date-popover.is-field-width {
    box-sizing: border-box;
    gap: var(--space-2);
    padding: var(--space-3);
    border-radius: var(--radius-sm);

    .weekdays { margin: 0; }

    .day-btn {
      max-inline-size: var(--space-10);
      border-color: transparent;

      &.today:not(.active) { border-color: var(--ui-border-color); }
    }

    .date-head button {
      flex-basis: var(--space-8);
      min-width: var(--space-8);
    }

    .date-actions button {
      padding-inline: var(--space-1);
      font-size: var(--text-xs);
    }
  }
}

.date-picker--inline .date-popover--inline {
  position: static;
  inset: auto;
  inline-size: 100%;
  max-height: none;
  overflow: visible;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}

.date-head,
.date-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);

  button {
    @include nest-item;
    min-height: var(--space-7);
    padding-inline: var(--space-2);
    border: none;
    background: transparent;
    color: var(--color-text-primary);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: 1px;
    }

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      }
    }
  }
}

.date-head {
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 var(--space-8);
    min-width: var(--space-8);
    padding-inline: 0;
  }
}

.date-head strong {
  flex: 1;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-align: center;
  text-transform: capitalize;
}

.weekdays,
.days-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--space-1);
}

.weekdays {
  margin: var(--space-3) 0 var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  text-align: center;
}

.day-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 100%;
  max-inline-size: var(--touch-target);
  justify-self: center;
  aspect-ratio: 1;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-xs);

  &.muted {
    color: var(--color-text-muted);
    opacity: 0.5;
  }

  &.today {
    border-color: var(--ui-border-color);
  }

  &.active,
  &:hover {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-bg);
  }

  &.active:hover {
    border-color: var(--color-accent);
    background: var(--color-accent);
    color: var(--color-bg);
  }

  &:disabled {
    border-color: var(--ui-border-color);
    background: transparent;
    color: var(--color-text-muted);
    opacity: 0.4;
    cursor: default;
  }
}

.date-actions {
  margin-top: 0;
  position: sticky;
  inset-block-end: 0;
  background: var(--glass-surface);
  border-radius: var(--radius-sm);
}

@media (pointer: coarse), (max-width: 767px) {
  .date-trigger,
  .date-head button,
  .date-actions button {
    min-height: var(--space-11);
  }

  .date-popover {
    inset-block-start: auto !important;
    inset-block-end: max(var(--space-2), env(safe-area-inset-bottom, 0px));
    inset-inline: max(var(--space-2), env(safe-area-inset-left, 0px)) max(var(--space-2), env(safe-area-inset-right, 0px));
    left: max(var(--space-2), env(safe-area-inset-left, 0px)) !important;
    right: max(var(--space-2), env(safe-area-inset-right, 0px)) !important;
    width: auto !important;
    max-height: calc(100dvh - var(--space-5) - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)) !important;
    padding: var(--space-3);
    border-radius: var(--radius-md);
  }

  .date-head {
    display: grid;
    grid-template-columns: var(--space-11) minmax(0, 1fr) var(--space-11);

    strong {
      font-size: var(--text-md);
    }
  }

  .days-grid {
    gap: var(--space-1);
  }

  .day-btn {
    min-width: 0;
    min-height: var(--touch-target);
    aspect-ratio: auto;
  }

  .date-actions {
    gap: var(--space-2);
    margin-top: var(--space-1);

    button {
      flex: 1;
    }
  }
}
@include ui-surface-motion(date-pop);
</style>
