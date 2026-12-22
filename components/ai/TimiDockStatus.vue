<template>
  <div class="dock-status">
    <div class="dock-status__result" :class="{ 'is-busy': busy, 'is-error': failed }" role="status">
      <i aria-hidden="true" />
      <div class="dock-status__text">
        <TimiResponseText :text="result" :sources="sources" />
        <TimiSources v-if="sources?.length" :items="sources" />
      </div>
    </div>
    <TimiLiveWidgets v-if="liveWidget && !liveClosed" :kind="liveWidget" @close="liveClosed = true" />
    <TimiWidget v-else-if="widget" :widget="widget" @action="emit('widget-action', $event)" />
  </div>
</template>

<script setup lang="ts">
import TimiResponseText from './TimiResponseText.vue'
import TimiSources from './TimiSources.vue'
import TimiLiveWidgets from './TimiLiveWidgets.vue'

import type { TimiLiveWidgetKind, TimiSource, TimiWidget, TimiWidgetActionKind } from '~/composables/useTimi'

const props = defineProps<{ result: string; busy: boolean; failed: boolean; widget?: TimiWidget | null; sources?: TimiSource[]; liveWidget?: TimiLiveWidgetKind }>()
const liveClosed = ref(false)
watch(() => props.result, () => { liveClosed.value = false })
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
  min-block-size: 0;
  max-block-size: min(36dvh, 360px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.dock-status__result {
  display: flex;
  align-items: center;
  padding-inline: var(--space-2);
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
    display: grid;
    min-inline-size: 0;
    gap: var(--space-3);
    flex: 1;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  &.is-error i { background: var(--color-error); }
}
</style>
