<template>
  <div class="form-details">
    <button
      type="button"
      class="form-details__trigger"
      :aria-expanded="expanded"
      :aria-controls="id"
      @click="expanded = !expanded"
    >
      <SlidersHorizontal :size="18" aria-hidden="true" />
      <span>{{ label }}</span>
      <ChevronDown :size="16" aria-hidden="true" />
    </button>
    <div v-show="expanded" :id="id" class="form-details__content">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import SlidersHorizontal from 'lucide-vue-next/dist/esm/icons/sliders-horizontal.js'

const props = defineProps<{ label: string; initiallyOpen?: boolean }>()
const expanded = ref(Boolean(props.initiallyOpen))
const id = useId()
</script>

<style scoped lang="scss">
.form-details {
  display: grid;
  gap: var(--space-3);
  min-inline-size: 0;
}

.form-details__trigger {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--control-height-lg);
  padding: 0 var(--control-inset-lg);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 55%, transparent);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--control-font-lg);
  font-weight: var(--weight-medium);
  text-align: start;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  span {
    margin-inline-end: auto;
  }

  svg:last-child {
    transition: transform var(--transition-standard);
  }

  &:hover,
  &[aria-expanded='true'] {
    color: var(--color-text-primary);
  }

  &:hover {
    border-color: color-mix(in srgb, var(--color-accent) 35%, var(--ui-border-color));
  }

  &[aria-expanded='true'] svg:last-child {
    transform: rotate(180deg);
  }

  &:focus-visible {
    @include focus-ring;
  }
}

.form-details__content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--form-field-gap);
}
</style>
