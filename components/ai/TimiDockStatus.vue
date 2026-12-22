<template>
  <div class="dock-status">
    <div class="dock-status__result" :class="{ 'is-busy': busy, 'is-error': failed }" role="status">
      <i aria-hidden="true" />
      <div class="dock-status__text">
        <TimiResponseText :text="result" />
        <ul v-if="sources?.length" class="dock-status__sources" aria-label="Источники">
          <li v-for="source in sources" :key="source.url">
            <a :href="source.url" target="_blank" rel="noopener noreferrer">{{ source.title }}</a>
            <a v-if="source.imageUrl" :href="source.imageUrl" target="_blank" rel="noopener noreferrer">Изображение на источнике</a>
          </li>
        </ul>
      </div>
    </div>
    <TimiWidget v-if="widget" :widget="widget" @action="emit('widget-action', $event)" />
  </div>
</template>

<script setup lang="ts">
import TimiResponseText from './TimiResponseText.vue'

import type { TimiSource, TimiWidget, TimiWidgetActionKind } from '~/composables/useTimi'

defineProps<{ result: string; busy: boolean; failed: boolean; widget?: TimiWidget | null; sources?: TimiSource[] }>()
const emit = defineEmits<{ 'widget-action': [payload: { index: number; action: TimiWidgetActionKind }] }>()
</script>

<style scoped lang="scss">
.dock-status {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-1);
  padding: var(--space-2);
  border-block-end: var(--ui-border);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  color: var(--color-text-primary);
  max-block-size: min(45dvh, 360px);
  overflow-y: auto;
}

.dock-status__result {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-inline: var(--space-2);
}

.dock-status__result {
  gap: var(--space-3);
  padding-block: var(--space-2);
  align-items: flex-start;

  i {
    flex: none;
    margin-block-start: var(--space-2);
    inline-size: var(--space-2);
    block-size: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--color-agent-gradient-core);
  }

  .dock-status__text {
    max-block-size: min(28dvh, 12em);
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  &.is-error i { background: var(--color-error); }
}
.dock-status__sources {
  padding-inline-start: var(--space-4);
  overflow-wrap: anywhere;

  li a {
    display: block;
    text-decoration: underline;
    color: var(--color-text-primary);
  }
}
</style>
