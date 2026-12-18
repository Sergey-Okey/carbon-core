<template>
  <fieldset class="choice-cards" :aria-label="label">
    <legend class="choice-cards__legend">{{ label }}</legend>
    <label v-for="(option, index) in options" :key="option.value" :for="`${name}-${index}`"
      class="choice-card" :class="{ 'is-selected': modelValue === option.value }">
      <input :id="`${name}-${index}`" type="radio" class="choice-card__input" :name="name" :value="option.value"
        :checked="modelValue === option.value" @change="$emit('update:modelValue', option.value)" />
      <span class="choice-card__preview" aria-hidden="true">
        <slot name="preview" :option="option" />
        <span class="choice-card__indicator"><Check :size="14" :stroke-width="2.5" /></span>
      </span>
      <span class="choice-card__title">{{ option.label }}</span>
    </label>
  </fieldset>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'

defineProps<{
  label: string
  modelValue?: string
  options: { value: string; label: string }[]
}>()
defineEmits<{ 'update:modelValue': [value: string] }>()
const name = useId()
</script>

<style scoped lang="scss">
.choice-cards {
  container-type: inline-size;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 4.5rem), 1fr));
  gap: var(--space-2);
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.choice-card {
  @include ui-matte-inset;
  position: relative;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--space-1) var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  cursor: pointer;

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(.is-selected) {
      background-color: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }
  &:has(:focus-visible) { @include focus-ring; }

  &.is-selected {
    border-color: var(--color-accent);
    background-color: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  @media (prefers-reduced-motion: no-preference) {
    transition: background-color var(--transition-standard), border-color var(--transition-standard);
  }
}

.choice-cards__legend,
.choice-card__input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip-path: inset(50%);
}

.choice-card__preview {
  position: relative;
  min-inline-size: 0;
  border-radius: max(0px, calc(var(--radius-md) - var(--space-1)));
  overflow: hidden;
}

.choice-card__indicator {
  position: absolute;
  inset-block-start: var(--space-1);
  inset-inline-end: var(--space-1);
  display: grid;
  place-items: center;
  inline-size: var(--control-glyph);
  block-size: var(--control-glyph);
  border-radius: var(--radius-full);
  background-color: var(--color-accent);
  color: var(--color-accent-ink);
  box-shadow: var(--shadow-xs);
  opacity: 0;

  .is-selected & { opacity: 1; }

  @media (prefers-reduced-motion: no-preference) {
    transition: opacity var(--duration-fast) var(--ease-standard);
  }
}

.choice-card__title {
  display: grid;
  place-items: center;
  min-inline-size: 0;
  text-align: center;
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
  font-weight: var(--weight-medium);
  overflow-wrap: anywhere;
}

@container (max-width: 18rem) {
  .choice-card__title { font-size: var(--text-xs); }
}
</style>
