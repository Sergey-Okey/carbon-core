<template>
  <div
    class="timi-panel__choices"
    role="group"
    aria-label="Варианты ответа"
  >
    <div class="timi-panel__choices-head">
      <p v-if="question" class="timi-panel__choices-question">{{ question }}</p>
      <span class="timi-panel__choices-hint">Выберите вариант или напишите свой</span>
    </div>
    <button
      v-for="option in options"
      :key="option.label"
      type="button"
      class="timi-panel__choice"
      @click.stop="emit('choose', option.label)"
    >
      <span class="timi-panel__choice-icon" aria-hidden="true">
        <component :is="timiIcon(option.icon)" :size="16" />
      </span>
      <span class="timi-panel__choice-label">{{ option.label }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { timiIcon } from '~/utils/timiIcons'
import type { TimiOption } from '~/composables/useTimi'

defineProps<{ question: string; options: TimiOption[] }>()
const emit = defineEmits<{ choose: [label: string] }>()
</script>

<style scoped lang="scss">
.timi-panel__choices-head {
  display: grid;
  gap: var(--space-1);
  padding: 0 var(--space-1) var(--space-1);
}

.timi-panel__choices-question {
  min-inline-size: 0;
  margin: 0;
  overflow-wrap: break-word;
  color: var(--input-text-ink);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.timi-panel__choices-hint {
  @include caption-text;
  color: var(--color-text-secondary);
}

.timi-panel__choice {
  @include glass;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-1) 78%, var(--base-accent));
  color: var(--timi-ink, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
  text-align: start;
  white-space: normal;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:active {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--adaptive-icon-color);
      background: color-mix(in srgb, var(--color-surface-2) 72%, var(--base-accent));
    }
  }
}

.timi-panel__choice-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--timi-accent, var(--color-accent)) 18%, transparent);
  color: var(--timi-accent, var(--color-accent));
}

.timi-panel__choice-label {
  min-inline-size: 0;
  overflow-wrap: break-word;
}

@media (prefers-reduced-motion: reduce) {
  .timi-panel__choice {
    transition: none;
  }
}
</style>