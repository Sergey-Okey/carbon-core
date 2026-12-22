<template>
  <div ref="scrollRoot" class="dock-status">
    <div class="dock-status__result" :class="{ 'is-busy': busy, 'is-error': failed }" role="status">
      <span class="dock-status__avatar" aria-hidden="true"><TimiAvatar :size="20" :thinking="busy" /></span>
      <div class="dock-status__text">
        <TimiResponseText :text="result" :sources="sources" />
      </div>
    </div>
    <TimiLiveWidgets v-if="liveWidget && !liveClosed" :kind="liveWidget" @close="liveClosed = true" />
    <TimiWidget v-else-if="widget" :widget="widget" @action="emit('widget-action', $event)" />
  </div>
</template>

<script setup lang="ts">
import TimiResponseText from './TimiResponseText.vue'
import TimiLiveWidgets from './TimiLiveWidgets.vue'

import type { TimiLiveWidgetKind, TimiSource, TimiWidget, TimiWidgetActionKind } from '~/composables/useTimi'

const props = defineProps<{ result: string; busy: boolean; failed: boolean; widget?: TimiWidget | null; sources?: TimiSource[]; liveWidget?: TimiLiveWidgetKind }>()
const liveClosed = ref(false)
const scrollRoot = ref<HTMLElement>()
watch(() => props.result, () => {
  liveClosed.value = false
  // Replacement answers begin at their opening, not the old scroll offset.
  if (scrollRoot.value) scrollRoot.value.scrollTop = 0
}, { flush: 'post' })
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
  display: grid;
  grid-template-columns: var(--space-6) minmax(0, 1fr);
  align-items: start;
  padding-inline: var(--space-2);
  gap: var(--space-2);
  padding-block: var(--space-2);

  .dock-status__avatar {
    display: grid;
    place-items: center;
    inline-size: var(--space-6);
    block-size: var(--space-6);
  }

  .dock-status__text {
    display: grid;
    min-inline-size: 0;
    gap: var(--space-3);
    flex: 1;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  &.is-error .dock-status__avatar { color: var(--color-error); }
}
</style>
