<template>
  <div class="header-agent-button">
    <AppButton
      class="header-agent-trigger"
      variant="ghost"
      icon-only
      aria-label="Тими"
      :aria-expanded="expanded"
      :title="expanded ? 'Закрыть Тими' : 'Спросить Тими'"
      @click.stop="emit('toggle')"
    >
      <TimiAvatar :size="32" />
    </AppButton>
  </div>
</template>

<script setup lang="ts">

defineProps<{
  expanded?: boolean
}>()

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
  inline-size: var(--control-icon-size);
  block-size: var(--control-icon-size);
  border-radius: var(--radius-full);
  padding: 0;
  &:focus-visible, &[aria-expanded='true'] {
    background: var(--color-surface-2);
  }
}
</style>
