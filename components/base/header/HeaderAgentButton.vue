<template>
  <div class="header-agent-button">
    <AppButton
      class="header-agent-trigger"
      variant="ghost"
      icon-only
      aria-label="Тими"
      data-tour="board-timi"
      :aria-expanded="expanded"
      :title="expanded ? 'Закрыть Тими' : 'Спросить Тими'"
      @click.stop="emit('toggle')"
    >
      <TimiAvatar class="header-agent-glyph" :size="28" spin :thinking="thinking" />
    </AppButton>
  </div>
</template>

<script setup lang="ts">
import { useTimiThinking } from '~/composables/useTimi'

defineProps<{
  expanded?: boolean
}>()

const thinking = useTimiThinking()
const emit = defineEmits<{
  (e: 'toggle'): void
}>()
</script>

<style scoped lang="scss">
.header-agent-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @include mobile {
    display: none;
  }
}

.header-agent-trigger {
  @include board-toolbar-control;
  @include nest-item;
  &[aria-expanded="true"] {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }
}

.header-agent-glyph {
  --timi-avatar-token-size: calc(var(--control-glyph) + var(--space-2));
}
</style>
