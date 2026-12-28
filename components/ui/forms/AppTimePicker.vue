<template>
  <div
    ref="rootRef"
    class="app-time-picker"
    :class="`size-${size}`"
    @keydown.esc="handleRootEsc"
  >
    <button
      :id="id"
      type="button"
      class="time-trigger"
      :aria-label="modelValue ? `${label}: ${modelValue}` : label"
      :class="{ 'has-value': modelValue }"
      :aria-expanded="isOpen"
      :aria-invalid="invalid || undefined"
      :data-invalid="invalid ? '' : undefined"
      aria-haspopup="dialog"
      @click="toggle"
    >
      <Clock3 :size="compact ? 18 : 15" aria-hidden="true" />
      <span>{{ modelValue || placeholder }}</span>
      <ChevronDown v-if="!compact" :size="14" class="trigger-arrow" />
    </button>

    <Teleport to="body">
      <Transition name="time-pop">
        <div
          v-if="isOpen"
          ref="popoverRef"
          @keydown.tab="cyclePickerFocus($event)"
          class="time-popover"
          :class="[popoverPlacement, { 'is-field-width': matchFieldWidth }]"
          :style="popoverStyle"
          role="dialog"
          :aria-label="label"
        >
          <div class="time-preview">
            <Clock3 :size="16" />
            <span>{{ draftTime }}</span>
          </div>

          <div class="time-columns">
            <div class="time-column">
              <span class="column-label">Часы</span>
              <div ref="hoursRef" class="time-options">
                <button
                  v-for="hour in hours"
                  :key="hour"
                  type="button"
                  class="time-option"
                  :class="{ active: draftHour === hour }"
                  :aria-pressed="draftHour === hour"
                  @click="selectHour(hour)"
                >
                  {{ hour }}
                </button>
              </div>
            </div>

            <span class="time-separator">:</span>

            <div class="time-column">
              <span class="column-label">Минуты</span>
              <div ref="minutesRef" class="time-options">
                <button
                  v-for="minute in minutes"
                  :key="minute"
                  type="button"
                  class="time-option"
                  :class="{ active: draftMinute === minute }"
                  :aria-pressed="draftMinute === minute"
                  @click="selectMinute(minute)"
                >
                  {{ minute }}
                </button>
              </div>
            </div>
          </div>

          <div class="time-actions">
            <button
              v-if="clearable && modelValue"
              type="button"
              class="done-button time-clear"
              @click="clearTime"
            >
              Очистить
            </button>
            <button type="button" class="done-button" @click="close">Готово</button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { cyclePickerFocus } from './pickerFocus'
import { placeFieldPopover, placeMobilePopover } from './pickerPopover'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Clock3 from 'lucide-vue-next/dist/esm/icons/clock-3.js'

const props = withDefaults(
  defineProps<{
    modelValue: string
    id?: string
    label?: string
    placeholder?: string
    compact?: boolean
    matchFieldWidth?: boolean
    invalid?: boolean
    clearable?: boolean
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    id: undefined,
    label: 'Выбор времени',
    placeholder: 'Выберите время',
    compact: false,
    matchFieldWidth: false,
    invalid: false,
    clearable: false,
    size: 'lg',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const rootRef = ref<HTMLElement | null>(null)
const popoverRef = ref<HTMLElement | null>(null)
const hoursRef = ref<HTMLElement | null>(null)
const minutesRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const draftHour = ref('00')
const draftMinute = ref('00')
const popoverPlacement = ref<'top' | 'bottom' | 'sheet'>('bottom')
const popoverStyle = ref<Record<string, string>>({})

const hours = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
const minutes = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'))
const draftTime = computed(() => `${draftHour.value}:${draftMinute.value}`)

function clearTime() {
  emit('update:modelValue', '')
  close()
  rootRef.value?.querySelector('button')?.focus()
}

function syncDraft(value = props.modelValue) {
  const [hour = '00', minute = '00'] = value.split(':')
  draftHour.value = hours.includes(hour) ? hour : '00'
  draftMinute.value = minutes.includes(minute) ? minute : '00'
}

function scrollToSelected(container: HTMLElement | null) {
  container?.querySelector<HTMLElement>('.time-option.active')?.scrollIntoView({ block: 'center' })
}

function updatePopoverPosition() {
  const root = rootRef.value
  if (!root || !isOpen.value) return

  if (window.matchMedia('(pointer: coarse), (max-width: 767px)').matches) {
    popoverPlacement.value = 'sheet'
    popoverStyle.value = placeMobilePopover(window.innerHeight, window.visualViewport, 'min(72dvh, 420px)')
    return
  }

  const rect = root.getBoundingClientRect()
  if (props.matchFieldWidth) {
    popoverPlacement.value = 'bottom'
    popoverStyle.value = placeFieldPopover(
      rect, { width: window.innerWidth, height: window.innerHeight }, (popoverRef.value?.scrollHeight || 242) + 2,
    )
    return
  }
  const gap = 8
  const width = Math.min(292, window.innerWidth - 24)
  const estimatedHeight = Math.min(window.innerHeight - 24, 360)
  const openUp = window.innerHeight - rect.bottom < estimatedHeight && rect.top > estimatedHeight
  const left = Math.min(Math.max(12, rect.right - width), window.innerWidth - width - 12)

  popoverPlacement.value = openUp ? 'top' : 'bottom'
  popoverStyle.value = {
    left: `${left}px`,
    top: openUp ? `${rect.top - gap}px` : `${Math.min(rect.bottom + gap, window.innerHeight - estimatedHeight - 12)}px`,
    maxHeight: `${estimatedHeight}px`,
    width: `${width}px`,
  }
}

function open() {
  syncDraft()
  isOpen.value = true
  nextTick(() => {
    updatePopoverPosition()
    hoursRef.value?.querySelector<HTMLButtonElement>('.active')?.focus({ preventScroll: true })
    scrollToSelected(hoursRef.value)
    scrollToSelected(minutesRef.value)
    if (props.matchFieldWidth) requestAnimationFrame(updatePopoverPosition)
  })
}

function close() {
  if (!isOpen.value) return
  isOpen.value = false
  rootRef.value?.querySelector('button')?.focus({ preventScroll: true })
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

function toggle() {
  if (isOpen.value) close()
  else open()
}

function updateValue() {
  emit('update:modelValue', draftTime.value)
}

function selectHour(hour: string) {
  draftHour.value = hour
  updateValue()
}

function selectMinute(minute: string) {
  draftMinute.value = minute
  updateValue()
}

function handleDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (rootRef.value?.contains(target) || popoverRef.value?.contains(target)) return
  close()
}

watch(() => props.modelValue, (value) => {
  if (!isOpen.value) syncDraft(value)
})

onMounted(() => {
  syncDraft()
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleDocumentKeydown)
  window.addEventListener('resize', updatePopoverPosition)
  window.visualViewport?.addEventListener('resize', updatePopoverPosition)
  window.visualViewport?.addEventListener('scroll', updatePopoverPosition)
  window.addEventListener('scroll', updatePopoverPosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleDocumentKeydown)
  window.removeEventListener('resize', updatePopoverPosition)
  window.visualViewport?.removeEventListener('resize', updatePopoverPosition)
  window.visualViewport?.removeEventListener('scroll', updatePopoverPosition)
  window.removeEventListener('scroll', updatePopoverPosition, true)
})
</script>

<style scoped lang="scss">
.app-time-picker {
  position: relative;
  min-width: 112px;
}

.time-trigger {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  color: var(--color-text-primary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  @include form-control(lg);
  height: var(--control-height-lg);
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    box-shadow var(--transition-standard);

  .app-time-picker.size-md & {
    @include form-control(md);
    height: var(--control-height-md);
  }

  .app-time-picker.size-sm & {
    @include form-control(sm);
    height: var(--control-height-sm);
  }

  &:hover,
  &[aria-expanded='true'] {
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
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

  > svg:first-child {
    color: var(--color-text-secondary);
  }

  span {
    flex: 1;
    text-align: left;
  }
}

.trigger-arrow {
  color: var(--color-text-secondary);
  transition: transform var(--transition-standard);

  [aria-expanded='true'] & {
    transform: rotate(180deg);
  }
}

.time-popover {
  @include glass;
  position: fixed;
  overflow-y: auto;
  z-index: var(--z-dropdown);
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);

  &.top {
    transform: translateY(-100%);
  }

  &.sheet {
    inset: auto var(--space-3) var(--space-3);
    width: auto;
    max-height: min(72dvh, 420px);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    overflow-y: auto;
  }
}

.time-preview {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: calc(var(--space-11) + var(--space-1));
  margin-bottom: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-accent) 6%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-lg);
  font-weight: var(--weight-bold);
  font-variant-numeric: tabular-nums;

  svg {
    color: var(--color-text-secondary);
  }
}

.time-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: var(--space-2);
  align-items: center;
}

.time-column {
  min-width: 0;
}

.column-label {
  display: block;
  margin: 0 0 var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  text-align: center;
}

.time-options {
  @include nest-shell(var(--radius-md), var(--space-1), var(--ui-border-width));
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-1);
  height: 194px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: var(--ui-border);
  scroll-snap-type: y proximity;
}

.time-option {
  @include nest-item;
  min-height: var(--space-9);
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  scroll-snap-align: center;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active {
    background: var(--color-accent);
    color: var(--color-accent-ink, var(--color-bg));
    font-weight: var(--weight-bold);
  }
}

.time-separator {
  margin-top: var(--space-5);
  color: var(--color-text-muted);
  font-weight: var(--weight-bold);
}

.time-actions {
  display: flex;
  gap: var(--space-2);
}

.done-button.time-clear {
  color: var(--color-text-primary);
  background: var(--color-surface-2);
}

.done-button {
  width: 100%;
  min-height: calc(var(--space-9) + var(--space-1));
  margin-top: var(--space-2);
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-accent);
  color: var(--color-accent-ink, var(--color-bg));
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-bold);
  cursor: pointer;
}

@media (min-width: 768px) and (pointer: fine) {
  .time-popover.is-field-width {
    box-sizing: border-box;
    border-radius: var(--radius-sm);
    @include hide-scrollbar;

    .time-preview {
      min-height: var(--space-7);
      border: 0;
      background: transparent;
      font-size: var(--text-md);
    }

    .time-columns { gap: var(--space-1); }
    .time-options { height: calc(var(--space-16) + var(--space-16)); }
    .time-option { min-height: var(--space-7); }

    .done-button {
      min-height: var(--space-8);
      border-radius: var(--radius-xs);
      font-size: var(--text-xs);
    }
  }
}

.time-pop.top {
  --ui-motion-offset: 0 var(--motion-offset-popover);
}

@include ui-surface-motion(time-pop, 0 calc(-1 * var(--motion-offset-popover)));

@media (pointer: coarse), (max-width: 767px) {
  .time-trigger,
  .time-option,
  .done-button {
    min-height: var(--space-11);
  }

  .time-popover.sheet {
    padding: var(--space-3);
    border-radius: var(--radius-md);
  }

  .time-preview {
    min-height: var(--space-12);
    margin-bottom: var(--space-2);
    font-size: var(--text-md);
  }

  .time-columns {
    gap: var(--space-2);
  }

  .time-options {
    height: min(232px, 34dvh);
  }

  .done-button {
    margin-top: var(--space-2);
  }
}

@include narrow {
  .time-columns {
    grid-template-columns: minmax(0, 1fr) var(--control-glyph) minmax(0, 1fr);
    gap: var(--space-2);
  }

  .time-separator {
    margin-top: calc(var(--space-5) + var(--space-1));
    text-align: center;
  }

  .column-label {
    margin-bottom: var(--space-2);
  }

  .time-option {
    font-size: var(--text-sm);
  }
}

@media (max-width: 420px) {
  .time-trigger .trigger-arrow { display: none; }
}
</style>
