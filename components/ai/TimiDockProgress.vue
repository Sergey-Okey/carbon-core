<template>
  <section class="dock-progress" aria-label="Ход выполнения">
    <div class="dock-progress__head">
      <TimiAvatar :size="24" :thinking="animated" />
      <span>Тими работает</span>
      <span v-if="animated" class="dock-progress__pulse" aria-hidden="true" />
    </div>
    <ol class="dock-progress__steps">
      <li v-for="step in previous" :key="step.phase" class="dock-progress__step is-done">
        <Check :size="15" aria-hidden="true" />
        <span>{{ step.label }}</span>
      </li>
      <li class="dock-progress__step is-current">
        <component :is="icon" :size="16" aria-hidden="true" />
        <span role="status" aria-live="polite">{{ label }}</span>
      </li>
    </ol>
  </section>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import TimiAvatar from './TimiAvatar.vue'

const props = defineProps<{ phase: string; label: string; icon: Component; animated?: boolean }>()
const previous = ref<{ phase: string; label: string }[]>([])
let last = { phase: props.phase, label: props.label }

watch(() => [props.phase, props.label] as const, ([phase, label]) => {
  if (phase !== last.phase) {
    previous.value = [...previous.value.filter(step => step.phase !== phase && step.phase !== last.phase), last].slice(-3)
  }
  last = { phase, label }
})
</script>

<style scoped lang="scss">
.dock-progress {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--space-1) var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.dock-progress__head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
}

.dock-progress__pulse {
  inline-size: var(--space-2);
  block-size: var(--space-2);
  margin-inline-start: auto;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  animation: dock-pulse 1.6s ease-in-out infinite;
}

.dock-progress__steps {
  display: grid;
  gap: var(--space-1);
  margin: 0 0 0 var(--space-3);
  padding: 0 0 0 var(--space-3);
  border-inline-start: var(--ui-border);
  list-style: none;
}

.dock-progress__step {
  display: grid;
  grid-template-columns: var(--space-5) minmax(0, 1fr);
  align-items: start;
  gap: var(--space-2);
  min-block-size: var(--space-7);
  padding-block: var(--space-1);
  overflow-wrap: anywhere;

  > svg { align-self: center; }

  &.is-current { color: var(--color-text-primary); }
}

@keyframes dock-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .dock-progress__pulse { animation: none; }
}
</style>
