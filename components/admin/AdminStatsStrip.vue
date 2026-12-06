<template>
  <div class="admin-summary" :style="gridStyle">
    <dl class="admin-summary__grid">
      <div v-for="item in items" :key="item.id" class="admin-summary__cell">
        <dt class="admin-summary__label">
          <span
            v-if="item.tone"
            class="admin-summary__dot"
            :class="`is-${item.tone}`"
            aria-hidden="true"
          />
          {{ item.label }}
        </dt>
        <dd class="admin-summary__value">{{ item.value }}</dd>
        <dd v-if="item.note || item.tone" class="admin-summary__note">
          <span v-if="item.note">{{ item.note }}</span>
          <span v-if="item.tone" class="admin-summary__tone" :class="`is-${item.tone}`">
            · {{ toneText[item.tone] }}
          </span>
        </dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
type SummaryTone = 'ok' | 'warn' | 'bad' | 'idle'

export type AdminSummaryItem = {
  id: string
  label: string
  value: string | number
  note?: string
  tone?: SummaryTone
}

const props = withDefaults(
  defineProps<{
    items: AdminSummaryItem[]
    columns?: number
  }>(),
  { columns: 4 }
)

const toneText: Record<SummaryTone, string> = {
  ok: 'норма',
  warn: 'внимание',
  bad: 'критично',
  idle: 'нет данных',
}

const gridStyle = computed<Record<string, string>>(() => ({
  '--admin-summary-cols': String(props.columns),
}))
</script>

<style scoped lang="scss">
.admin-summary {
  border: 1px solid color-mix(in srgb, var(--admin-glow) 14%, var(--ui-border-color));
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--admin-surface-raised) 92%, transparent);
  padding: var(--space-3) var(--space-4);
}

.admin-summary__grid {
  display: grid;
  grid-template-columns: repeat(var(--admin-summary-cols, 4), minmax(0, 1fr));
  gap: var(--space-3);
  margin: 0;
}

.admin-summary__cell {
  display: grid;
  gap: var(--space-1);
  align-content: start;
  min-width: 0;
}

.admin-summary__cell:not(:first-child) {
  border-inline-start: 1px solid var(--ui-border);
  padding-inline-start: var(--space-3);
}

.admin-summary__label {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.admin-summary__dot {
  inline-size: 6px;
  block-size: 6px;
  flex: 0 0 auto;
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
}

.admin-summary__dot.is-ok {
  background: var(--color-success);
}

.admin-summary__dot.is-warn {
  background: var(--color-warning);
}

.admin-summary__dot.is-bad {
  background: var(--color-error);
}

.admin-summary__dot.is-idle {
  background: var(--color-text-muted);
}

.admin-summary__value {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-2xl);
  font-weight: var(--weight-bold);
  line-height: var(--leading-tight);
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  overflow-wrap: break-word;
}

.admin-summary__note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
  overflow-wrap: break-word;
}

.admin-summary__tone {
  white-space: nowrap;
}

.admin-summary__tone.is-ok {
  color: var(--color-success);
}

.admin-summary__tone.is-warn {
  color: var(--color-warning);
}

.admin-summary__tone.is-bad {
  color: var(--color-error);
}

.admin-summary__tone.is-idle {
  color: var(--color-text-muted);
}

@include mobile {
  .admin-summary__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .admin-summary__cell:not(:first-child) {
    border-inline-start: 0;
    padding-inline-start: 0;
  }
}
</style>
