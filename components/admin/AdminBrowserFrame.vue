<template>
  <div class="admin-browser">
    <div class="admin-browser__pills">
      <span class="admin-browser__pill">COF Studio</span>
      <span class="admin-browser__pill admin-browser__pill--muted">центр управления · 2026</span>
    </div>

    <div class="admin-browser__frame">
      <div class="admin-browser__bar">
        <span class="admin-browser__address">
          <Lock :size="12" aria-hidden="true" />
          <span class="admin-browser__url">{{ address }}</span>
        </span>

        <div class="admin-browser__actions">
          <button
            type="button"
            class="admin-browser__icon"
            :disabled="busy"
            aria-label="Обновить"
            title="Обновить"
            @click="emit('refresh')"
          >
            <RotateCw :size="14" :class="{ 'is-spinning': busy }" />
          </button>
          <button
            type="button"
            class="admin-browser__icon"
            :aria-label="copied ? 'Адрес скопирован' : 'Скопировать адрес'"
            :title="copied ? 'Адрес скопирован' : 'Скопировать адрес'"
            @click="copyAddress"
          >
            <Check v-if="copied" :size="14" />
            <Copy v-else :size="14" />
          </button>
          <button
            type="button"
            class="admin-browser__icon"
            :disabled="busy"
            aria-label="Выйти"
            title="Выйти"
            @click="emit('logout')"
          >
            <LogOut :size="14" />
          </button>
        </div>
      </div>

      <div class="admin-browser__body">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import Lock from 'lucide-vue-next/dist/esm/icons/lock.js'
import LogOut from 'lucide-vue-next/dist/esm/icons/log-out.js'
import RotateCw from 'lucide-vue-next/dist/esm/icons/rotate-cw.js'

const props = withDefaults(
  defineProps<{
    busy?: boolean
    address?: string
  }>(),
  { busy: false, address: 'cof-board.com/admin' }
)

const emit = defineEmits<{
  (e: 'refresh' | 'logout'): void
}>()

const copied = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

async function copyAddress() {
  try {
    await navigator.clipboard.writeText(props.address)
  } catch {
    return
  }
  copied.value = true
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copied.value = false
  }, 1500)
}

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})
</script>

<style scoped lang="scss">
.admin-browser {
  inline-size: min(1180px, 100%);
  margin-inline: auto;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.admin-browser__pills {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding-inline: var(--space-1);
}

.admin-browser__pill {
  padding: var(--space-1) var(--space-3);
  border: 1px solid color-mix(in srgb, var(--admin-glow) 18%, var(--ui-border-color));
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.admin-browser__pill--muted {
  color: var(--color-text-muted);
  font-weight: var(--weight-normal);
}

.admin-browser__frame {
  min-width: 0;
  border: 1px solid var(--admin-line);
  border-radius: var(--radius-xl);
  background: var(--admin-surface-raised);
  box-shadow: 0 50px 140px -70px var(--admin-glow);
}

.admin-browser__bar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-block-end: 1px solid var(--admin-line);
  border-radius: inherit;
  border-end-start-radius: 0;
  border-end-end-radius: 0;
  background: color-mix(in srgb, var(--admin-surface-raised) 92%, transparent);
}

.admin-browser__address {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  color: var(--color-text-muted);
}

.admin-browser__url {
  overflow: hidden;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-browser__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: auto;
}

.admin-browser__icon {
  display: inline-grid;
  place-items: center;
  inline-size: var(--control-icon-size);
  block-size: var(--control-icon-size);
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--admin-glow) 12%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--admin-glow-strong);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.6;
    cursor: default;
  }

  :deep(.is-spinning) {
    animation: admin-frame-spin 900ms linear infinite;
  }
}

.admin-browser__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
  padding: var(--space-4);
}

@keyframes admin-frame-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-browser__icon :deep(.is-spinning) {
    animation: none;
  }
}

@include mobile {
  .admin-browser__frame {
    border-radius: var(--radius-lg);
  }

  .admin-browser__body {
    gap: var(--space-3);
    padding: var(--space-3);
  }

  .admin-browser__pill--muted {
    display: none;
  }
}
</style>
