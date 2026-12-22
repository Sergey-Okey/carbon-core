<template>
  <div
    class="timi-panel__choices"
    :class="{ 'is-mobile': mobile }"
    role="group"
    aria-label="Варианты ответа"
  >
    <div class="timi-panel__choices-head">
      <p v-if="question" class="timi-panel__choices-question">{{ question }}</p>
      <span class="timi-panel__choices-hint">Выберите вариант или напишите свой</span>
    </div>
    <button
      v-for="(option, index) in options"
      :key="option.label"
      type="button"
      class="timi-panel__choice"
      :disabled="disabled"
      @click.stop="emit('choose', option.label)"
    >
      <span class="timi-panel__choice-icon" :data-icon="resolvedIcons[index]" aria-hidden="true">
        <component :is="timiIcon(resolvedIcons[index])" :size="16" />
      </span>
      <span class="timi-panel__choice-label">{{ option.label }}</span>
      <ChevronRight class="timi-panel__choice-arrow" :size="16" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { timiIcon } from '~/utils/timiIcons'
import { resolveTimiChoiceIcons } from '~/shared/timiOptionIcons'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import type { TimiOption } from '~/composables/useTimi'

const props = defineProps<{ question: string; options: TimiOption[]; mobile?: boolean; disabled?: boolean }>()
const resolvedIcons = computed(() => resolveTimiChoiceIcons(props.options))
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
  overflow-wrap: anywhere;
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
  border: 0;
  border-block-end: var(--ui-border);
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--timi-ink, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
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

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-surface-2);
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
  color: var(--color-text-secondary);
}

.timi-panel__choice-label {
  flex: 1;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.timi-panel__choice-arrow {
  flex: 0 0 auto;
  color: var(--color-text-secondary);
}

.timi-panel__choice:last-child {
  border-block-end: 0;
}

.is-mobile {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 32%, transparent);

  .timi-panel__choices-head { text-align: center; }
  .timi-panel__choices-question { line-height: var(--space-5); }
  .timi-panel__choices-hint {
    font-size: var(--text-xs);
    line-height: 1.25;
  }
  .timi-panel__choice {
    min-block-size: var(--space-11);
    border-radius: var(--radius-xs);
  }
}

@media (prefers-reduced-motion: reduce) {
  .timi-panel__choice {
    transition: none;
  }
}
</style>
