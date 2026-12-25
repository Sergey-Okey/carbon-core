<template>
  <div
    class="timi-panel__choices"
    :class="{ 'is-mobile': mobile, 'is-flat': flat }"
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
    </button>
  </div>
</template>

<script setup lang="ts">
import { timiIcon } from '~/utils/timiIcons'
import { resolveTimiChoiceIcons } from '~/shared/timiOptionIcons'
import type { TimiOption } from '~/composables/useTimi'

const props = defineProps<{ question: string; options: TimiOption[]; mobile?: boolean; flat?: boolean; disabled?: boolean }>()
const resolvedIcons = computed(() => resolveTimiChoiceIcons(props.options))
const emit = defineEmits<{ choose: [label: string] }>()
</script>

<style scoped lang="scss">
.timi-panel__choices {
  @include card-surface-surface;
  display: grid;
  min-inline-size: 0;
  gap: 0;
  padding: var(--space-2);
  border-radius: var(--radius-lg);
}

.timi-panel__choices-head {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2) var(--space-3);
}

.timi-panel__choices-question {
  min-inline-size: 0;
  margin: 0;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.timi-panel__choices-hint {
  @include caption-text;
  color: var(--color-text-secondary);
}

.timi-panel__choice {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--touch-target);
  padding: var(--space-2);
  border: 0;
  border-block-start: var(--ui-border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  line-height: var(--leading-normal);
  text-align: start;
  white-space: normal;
  cursor: pointer;
  touch-action: manipulation;
  transition: background-color var(--transition-standard), transform var(--transition-standard);

  &:active { transform: scale(0.985); }

  &:disabled {
    cursor: default;
    opacity: 0.6;
  }

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 var(--focus-ring-width) var(--color-text-secondary);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover { background: var(--color-surface-2); }
  }
}

.timi-panel__choice-icon {
  @include card-head-icon;
  color: var(--color-text-secondary);
}

.timi-panel__choice-label {
  flex: 1;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.is-mobile {
  .timi-panel__choice { min-block-size: var(--space-11); }
}


.timi-panel__choices.is-flat {
  display: grid;
  flex: 0 0 auto;
  max-block-size: none;
  overflow: visible;
  gap: var(--space-1);
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;

  .timi-panel__choices-head {
    padding: var(--space-1) var(--space-2) var(--space-2);
  }

  .timi-panel__choices-question {
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  .timi-panel__choice {
    min-block-size: var(--touch-target);
    padding: var(--space-2);
    gap: var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }

  .timi-panel__choice-icon {
    inline-size: var(--space-6);
    block-size: var(--space-6);
    border-radius: 0;
    border: 0;
    background: transparent;
    box-shadow: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .timi-panel__choice {
    transition: none;
  }
}
</style>
