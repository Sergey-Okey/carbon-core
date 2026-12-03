<template>
  <header class="admin-topbar">
    <div class="admin-topbar__brand">
      <img class="admin-topbar__mark" src="/favicon.svg" alt="" aria-hidden="true" />
      <span class="admin-topbar__name">COF Board</span>
      <span class="admin-topbar__tag">центр управления</span>
    </div>

    <div class="admin-topbar__side">
      <button
        class="admin-topbar__icon"
        type="button"
        :disabled="busy"
        aria-label="Обновить данные"
        title="Обновить данные"
        @click="emit('refresh')"
      >
        <RefreshCw :size="16" :class="{ 'is-spinning': busy }" />
      </button>
      <span class="admin-topbar__user">
        <span class="admin-topbar__dot" aria-hidden="true" />
        {{ login || 'владелец' }}
      </span>
      <button class="admin-topbar__logout" type="button" :disabled="busy" @click="emit('logout')">
        Выйти
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import { RefreshCw } from 'lucide-vue-next'

defineProps<{
  login?: string
  busy?: boolean
}>()

const emit = defineEmits<{
  (e: 'refresh'): void
  (e: 'logout'): void
}>()
</script>

<style scoped lang="scss">
.admin-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  max-width: 100%;
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface-1);
}

.admin-topbar__brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  padding-inline-end: var(--space-2);
}

.admin-topbar__mark {
  width: var(--space-8);
  height: var(--space-8);
  flex: 0 0 auto;
  border-radius: var(--radius-full);
}

.admin-topbar__name {
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  white-space: nowrap;
}

.admin-topbar__tag {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;

  @include mobile {
    display: none;
  }
}

.admin-topbar__side {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin-inline-start: auto;
}

.admin-topbar__icon {
  display: inline-grid;
  place-items: center;
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;

  &:hover {
    color: var(--color-text-primary);
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }

  :deep(.is-spinning) {
    animation: admin-spin 900ms linear infinite;
  }
}

.admin-topbar__user {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.admin-topbar__dot {
  width: var(--space-2);
  height: var(--space-2);
  border-radius: var(--radius-full);
  background: var(--success);
}

.admin-topbar__logout {
  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  cursor: pointer;

  &:hover {
    color: var(--color-text-primary);
  }
}

@keyframes admin-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-topbar__icon :deep(.is-spinning) {
    animation: none;
  }
}

@include mobile {
  .admin-topbar {
    border-radius: var(--radius-lg);
  }

  .admin-topbar__logout {
    min-height: var(--touch-target);
  }
}
</style>