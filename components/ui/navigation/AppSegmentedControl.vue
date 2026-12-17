<template>
  <div class="app-segmented" :class="[`size-${size}`]" role="radiogroup" :aria-label="label">
    <button v-for="option in options" :key="option.value" type="button" class="segment-option" :class="{
      active: modelValue === option.value,
      'has-short': Boolean(option.shortLabel),
    }" role="radio" :aria-checked="modelValue === option.value" :title="option.label"
      :tabindex="modelValue === option.value ? 0 : -1" @click="emit('update:modelValue', option.value)"
      @keydown="handleKeydown">
      <span class="segment-option__full">{{ option.label }}</span>
      <span v-if="option.shortLabel" class="segment-option__short">{{ option.shortLabel }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
export type SegmentOption = {
  label: string
  shortLabel?: string
  value: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: SegmentOption[]
    label?: string
    size?: 'sm' | 'md'
  }>(),
  {
    label: 'Сортировка',
    size: 'md',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
  event.preventDefault()

  const currentIndex = props.options.findIndex((option) => option.value === props.modelValue)
  if (currentIndex < 0 || props.options.length < 2) return

  const direction = event.key === 'ArrowRight' ? 1 : -1
  const nextIndex = (currentIndex + direction + props.options.length) % props.options.length
  const radios = event.currentTarget instanceof HTMLElement
    ? event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
    : undefined

  radios?.[nextIndex]?.focus()
  emit('update:modelValue', props.options[nextIndex].value)
}
</script>

<style scoped lang="scss">
.app-segmented {
  @include nest-shell(var(--radius-md), var(--space-1));
  container-type: inline-size;
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: var(--space-1);
  min-inline-size: 0;
  width: 100%;
  min-height: var(--control-height-md);
  border: var(--ui-border);
  background: var(--color-surface-1);

  &.size-sm {
    --nest-pad: 2px;
    min-height: var(--control-height-sm);
    padding: var(--nest-pad);
  }
}

.segment-option {
  @include nest-item;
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
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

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
    outline-offset: 1px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.active) {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  &.active {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
    box-shadow: inset 0 0 0 1px var(--ui-border-color), var(--shadow-xs);
  }
}

@media (pointer: coarse),
(max-width: 767px) {

  .app-segmented,
  .segment-option {
    min-height: var(--space-11);
  }

  .segment-option {
    padding-inline: var(--space-1);
    font-size: var(--text-xs);
  }
}

@media (max-width: 420px) {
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
