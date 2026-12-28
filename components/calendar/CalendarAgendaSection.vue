<template>
  <section class="calendar-agenda-section" :aria-labelledby="`${sectionId}-heading`">
    <div class="calendar-agenda-section__header">
      <component :is="heading" :id="`${sectionId}-heading`" class="calendar-agenda-section__heading">
        <button
          type="button"
          class="calendar-agenda-section__trigger"
          :class="triggerClass"
          :aria-expanded="open"
          :aria-controls="`${sectionId}-body`"
          @click="open = !open"
        >
          <span class="calendar-agenda-section__title"><slot name="title">{{ title }}</slot></span>
          <ChevronDown :size="16" class="calendar-agenda-section__chevron" aria-hidden="true" />
        </button>
      </component>
      <div v-if="$slots.action" class="calendar-agenda-section__action">
        <slot name="action" />
      </div>
    </div>
    <div v-show="open" :id="`${sectionId}-body`" class="calendar-agenda-section__body" :class="bodyClass">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, useId, watch } from 'vue'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'

const props = withDefaults(defineProps<{
  title: string
  heading?: 'h3' | 'h4'
  defaultOpen?: boolean
  openRequest?: number
  triggerClass?: string
  bodyClass?: string
}>(), {
  heading: 'h3',
  defaultOpen: false,
  triggerClass: undefined,
  bodyClass: undefined,
})

const sectionId = useId()
const open = ref(props.defaultOpen)
watch(() => props.openRequest, (request, previous) => {
  if (typeof request === 'number' && request !== previous) open.value = true
})
</script>

<style scoped lang="scss">
.calendar-agenda-section {
  @include surface-panel;
  min-inline-size: 0;
  padding: var(--space-2);
  border-radius: var(--radius-lg);
}

.calendar-agenda-section__header {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.calendar-agenda-section__heading {
  flex: 1;
  min-inline-size: 0;
  margin: 0;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.calendar-agenda-section__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--touch-target);
  padding: var(--space-1) var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  text-align: start;
  cursor: pointer;

  @media (hover: hover) and (pointer: fine) {
    &:hover { background: var(--color-surface-2); }
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 var(--focus-ring-width) var(--color-text-secondary);
  }

  &[aria-expanded='true'] .calendar-agenda-section__chevron {
    transform: rotate(180deg);
  }
}

.calendar-agenda-section__title { overflow-wrap: anywhere; }

.calendar-agenda-section__chevron {
  flex: none;
  color: var(--color-text-secondary);
  transition: transform var(--transition-standard);
}

.calendar-agenda-section__action { flex: none; }

.calendar-agenda-section__body {
  display: grid;
  min-inline-size: 0;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-2) var(--space-1);
}

@media (prefers-reduced-motion: reduce) {
  .calendar-agenda-section__chevron { transition: none; }
}
</style>
