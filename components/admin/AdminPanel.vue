<template>
  <article class="admin-panel" :class="{ 'is-dense': dense }">
    <header class="admin-panel__head">
      <div class="admin-panel__copy">
        <h2 class="admin-panel__title">{{ title }}</h2>
        <p v-if="subtitle" class="admin-panel__subtitle">{{ subtitle }}</p>
      </div>
      <div class="admin-panel__meta">
        <span v-if="tone" class="admin-panel__tone" :class="`is-${tone}`">{{ toneLabels[tone] }}</span>
        <slot name="actions" />
      </div>
    </header>

    <div class="admin-panel__body">
      <slot />
    </div>

    <footer v-if="$slots.footer" class="admin-panel__foot">
      <slot name="footer" />
    </footer>
  </article>
</template>

<script setup lang="ts">
import type { AdminTone } from '~/composables/useAdminConsole'

withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    tone?: AdminTone
    dense?: boolean
  }>(),
  { subtitle: undefined, tone: undefined, dense: false }
)

const toneLabels: Record<AdminTone, string> = {
  ok: 'норма',
  warn: 'внимание',
  bad: 'критично',
  idle: 'нет данных',
}
</script>

<style scoped lang="scss">
.admin-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--admin-glow) 12%, var(--ui-border-color));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--admin-surface-raised) 94%, transparent);
  transition:
    border-color var(--transition-standard),
    box-shadow var(--transition-standard);

  &:hover {
    border-color: color-mix(in srgb, var(--admin-glow) 32%, var(--ui-border-color));
    box-shadow: 0 28px 70px -52px var(--admin-glow);
  }

  &.is-dense {
    gap: var(--space-2);
    padding: var(--space-3);
  }
}

.admin-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  min-width: 0;
}

.admin-panel__copy {
  min-width: 0;
}

.admin-panel__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  overflow-wrap: break-word;
}

.admin-panel__subtitle {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
}

.admin-panel__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
}

.admin-panel__tone {
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.admin-panel__tone.is-ok {
  background: color-mix(in srgb, var(--color-success) 14%, transparent);
  color: var(--color-success);
}

.admin-panel__tone.is-warn {
  background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  color: var(--color-warning);
}

.admin-panel__tone.is-bad {
  background: color-mix(in srgb, var(--color-error) 14%, transparent);
  color: var(--color-error);
}

.admin-panel__tone.is-idle {
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  color: var(--color-text-muted);
}

.admin-panel__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.admin-panel__foot {
  padding-block-start: var(--space-2);
  border-block-start: 1px solid var(--ui-border-color);
}

@include mobile {
  .admin-panel {
    padding: var(--space-3);
  }
}
</style>
