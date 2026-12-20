<template>
  <div class="header-quick-actions">
    <slot name="leading" />

    <button
      v-if="isDemo"
      class="demo-access"
      type="button"
      aria-label="Открыть демо-режим"
      @click="emit('demo')"
    >
      <span class="demo-dot" aria-hidden="true" />
      Демо
    </button>

    <slot />
  </div>
</template>

<script setup lang="ts">
defineProps<{
  isDemo?: boolean
}>()

const emit = defineEmits<{
  (e: 'demo'): void
}>()
</script>

<style scoped lang="scss">
.header-quick-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  justify-self: end;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-9);
  flex-wrap: nowrap;
  color: var(--header-icon, var(--color-text-primary));

  @include mobile {
    gap: var(--space-1);
  }
}

.demo-access {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: var(--space-9);
  padding-inline: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-bold);
  letter-spacing: 0.01em;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    box-shadow var(--transition-standard),
    transform var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: var(--color-surface-3);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @include mobile {
    min-height: var(--space-8);
    padding-inline: var(--space-2);
  }
}

.demo-dot {
  flex: 0 0 auto;
  inline-size: var(--space-2);
  block-size: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--color-error);
}

.header-quick-actions :deep(.notification-trigger),
.header-quick-actions :deep(.header-agent-trigger),
.header-quick-actions :deep(.profile-btn) {
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  min-height: var(--control-icon-size);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  @include mobile {
    width: var(--space-11);
    height: var(--space-11);
    min-height: var(--space-11);
  }
}

.header-quick-actions :deep(.notification-trigger),
.header-quick-actions :deep(.notification-trigger.variant-ghost),
.header-quick-actions :deep(.profile-btn) {
  color: var(--header-icon, var(--color-text-primary));

  &:hover,
  &:focus-visible {
    color: var(--header-icon, var(--color-text-primary));
  }
}


@media (pointer: coarse), (max-width: 767px) {
  .demo-access {
    position: relative;

    &::after {
      position: absolute;
      
      inset: calc((var(--touch-target) - 100%) / -2);
      content: '';
    }
  }
}


@media (pointer: coarse) and (min-width: 768px) {
  .header-quick-actions :deep(.notification-trigger),
  .header-quick-actions :deep(.header-agent-trigger),
  .header-quick-actions :deep(.profile-btn) {
    position: relative;

    &::after {
      position: absolute;
      inset: calc((var(--touch-target) - 100%) / -2);
      content: '';
    }
  }
}
</style>
