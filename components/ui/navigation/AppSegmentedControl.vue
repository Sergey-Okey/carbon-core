<template>
  <div ref="tray" class="app-segmented" :class="`size-${size}`" role="radiogroup"
    :aria-label="label" :aria-disabled="disabled || undefined">
    <div ref="track" class="segment-track" :style="{ '--count': options.length, '--selected': selectedIndex }">
      <span v-if="selectedIndex >= 0" class="segment-indicator" aria-hidden="true" />
      <button v-for="(option, index) in options" :key="option.value" type="button" class="segment-option"
        :class="{ active: index === selectedIndex, 'has-short': Boolean(option.shortLabel) }"
        role="radio" :aria-checked="index === selectedIndex" :title="option.label"
        :disabled="disabled || option.disabled" :tabindex="index === tabIndex ? 0 : -1"
        @click="emit('update:modelValue', option.value)" @keydown="handleKeydown($event, index)">
        <span class="segment-option__full">{{ option.label }}</span>
        <span v-if="option.shortLabel" class="segment-option__short">{{ option.shortLabel }}</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'

export type SegmentOption = {
  label: string
  shortLabel?: string
  value: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SegmentOption[]
    label?: string
    size?: 'sm' | 'md'
    disabled?: boolean
  }>(),
  {
    label: 'Сортировка',
    size: 'md',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const tray = ref<HTMLElement>()
const track = ref<HTMLElement>()
const selectedIndex = computed(() => props.options.findIndex(option => option.value === props.modelValue))
const enabled = computed(() => props.disabled ? [] : props.options.flatMap((option, i) => option.disabled ? [] : [i]))
const tabIndex = computed(() => enabled.value.includes(selectedIndex.value) ? selectedIndex.value : enabled.value[0] ?? -1)

function handleKeydown(event: KeyboardEvent, index: number) {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!keys.includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return
  event.preventDefault()
  const indices = enabled.value
  const position = indices.indexOf(index)
  if (position < 0) return

  const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1
  let next = (position + step + indices.length) % indices.length
  if (event.key === 'Home') next = 0
  if (event.key === 'End') next = indices.length - 1
  const target = indices[next]
  track.value?.querySelectorAll<HTMLButtonElement>('button')[target]?.focus({ preventScroll: true })
  if (target !== selectedIndex.value) emit('update:modelValue', props.options[target].value)
}

// Keep the checked option in view without scrolling the surrounding page or modal.
function revealSelection() {
  const parent = tray.value
  if (!parent || parent.scrollWidth <= parent.clientWidth) return
  const option = track.value?.querySelector<HTMLButtonElement>('[aria-checked=true]')
  if (!option) return
  const bounds = parent.getBoundingClientRect()
  const rect = option.getBoundingClientRect()
  if (rect.left < bounds.left || rect.right > bounds.right) {
    parent.scrollLeft += rect.left - bounds.left + (rect.width - bounds.width) / 2
  }
}

watch(selectedIndex, revealSelection, { flush: 'post' })
useResizeObserver([tray, track], revealSelection)
</script>

<style scoped lang="scss">
.app-segmented {
  @include nest-shell(var(--radius-md), var(--space-1), var(--ui-border-width));
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  overflow-x: auto;
  scrollbar-width: none;
  min-inline-size: 0;
  width: 100%;
  min-height: var(--control-height-md);
  border: var(--ui-border);
  background: var(--color-surface-2);

  &.size-sm {
    --nest-pad: calc(var(--space-1) / 2);
    min-height: var(--control-height-sm);
    padding: var(--nest-pad);
  }
}

.segment-track {
  position: relative;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(max-content, 1fr);
  gap: var(--space-1);
  inline-size: max-content;
  min-inline-size: 100%;
}

.segment-indicator {
  @include nest-item;
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  inline-size: calc((100% + var(--space-1)) / var(--count) - var(--space-1));
  transform: translateX(calc(var(--selected) * (100% + var(--space-1))));
  background-color: var(--color-accent);
  box-shadow: var(--shadow-xs);
  pointer-events: none;
}

.segment-option {
  @include nest-item;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: 0;
  margin: 0;
  padding-inline: var(--space-2);
  overflow: hidden;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;

  .segment-option__full,
  .segment-option__short {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .segment-option__short {
    display: none;
  }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: calc(-1 * var(--focus-ring-width));
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active, :disabled) {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active {
    color: var(--color-accent-ink, var(--color-bg));

    &:focus-visible { outline-color: currentColor; }
  }

  &:disabled { cursor: not-allowed; }
  &:disabled:not(.active) { color: var(--color-text-muted); }
}

@media (forced-colors: active) {
  .segment-option.active { border: var(--focus-ring-width) solid currentColor; }
  .segment-option:focus-visible { outline-offset: calc(-1 * var(--space-1)); }
}

@media (prefers-reduced-motion: no-preference) {
  .segment-indicator { transition: transform var(--transition-standard); }
  .segment-option { transition: color var(--transition-standard), background-color var(--transition-standard); }
}

@media (pointer: coarse),
(max-width: 767px) {

  .segment-option {
    min-height: var(--touch-target);
    padding-inline: var(--space-1);
  }
}

@container (max-width: 260px) {
  .segment-option {
    padding-inline: var(--space-1);
    font-size: var(--text-xs);
  }
}

@container (max-width: 560px) {
  .segment-option.has-short .segment-option__full {
    display: none;
  }

  .segment-option.has-short .segment-option__short {
    display: inline;
  }
}
</style>
