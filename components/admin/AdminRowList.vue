<template>
  <ul class="admin-rows">
    <li v-for="item in items" :key="item.id">
      <component
        :is="item.action ? 'button' : 'div'"
        :type="item.action ? 'button' : undefined"
        class="admin-rows__row"
        :class="{ 'is-action': item.action }"
        @click="item.action ? emit('select', item) : undefined"
      >
        <span class="admin-rows__dot" :class="`is-${item.tone ?? 'idle'}`" aria-hidden="true" />
        <span class="admin-rows__copy">
          <span class="admin-rows__label">{{ item.label }}</span>
          <span v-if="item.tone" class="admin-rows__tone" :class="`is-${item.tone}`">
            {{ toneLabels[item.tone ?? 'idle'] }}
          </span>
          <span v-if="item.note" class="admin-rows__note">{{ item.note }}</span>
          <span v-if="item.progress !== undefined" class="admin-rows__bar" aria-hidden="true">
            <span
              class="admin-rows__bar-fill"
              :class="`is-${item.tone ?? 'idle'}`"
              :style="{ width: `${item.progress}%` }"
            />
          </span>
        </span>
        <strong class="admin-rows__value">{{ item.value }}</strong>
        <ChevronRight v-if="item.action" class="admin-rows__chevron" :size="14" aria-hidden="true" />
      </component>
    </li>
  </ul>
</template>

<script setup lang="ts">
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import type { AdminTone, RowItem } from '~/composables/useAdminConsole'

defineProps<{
  items: RowItem[]
}>()

const emit = defineEmits<{ (e: 'select', item: RowItem): void }>()

const toneLabels: Record<AdminTone, string> = {
  ok: 'норма',
  warn: 'внимание',
  bad: 'критично',
  idle: 'нет данных',
}
</script>

<style scoped lang="scss">
.admin-rows {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-rows__row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  gap: var(--space-1) var(--space-2);
  align-items: baseline;
  inline-size: 100%;
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  text-align: start;

  &.is-action {
    cursor: pointer;
    transition: background var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--admin-glow) 10%, transparent);
    }

    &:focus-visible {
      outline: 2px solid var(--admin-glow-strong);
      outline-offset: 2px;
    }
  }
}

.admin-rows__dot {
  inline-size: 6px;
  block-size: 6px;
  align-self: center;
  border-radius: var(--radius-full);
  background: var(--color-text-muted);
}

.admin-rows__dot.is-ok {
  background: var(--color-success);
}

.admin-rows__dot.is-warn {
  background: var(--color-warning);
}

.admin-rows__dot.is-bad {
  background: var(--color-error);
}

.admin-rows__dot.is-idle {
  background: var(--color-text-muted);
}

.admin-rows__copy {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-2);
  min-width: 0;
}

.admin-rows__label {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  overflow-wrap: break-word;
}

.admin-rows__tone {
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.admin-rows__tone.is-ok {
  color: var(--color-success);
}

.admin-rows__tone.is-warn {
  color: var(--color-warning);
}

.admin-rows__tone.is-bad {
  color: var(--color-error);
}

.admin-rows__tone.is-idle {
  color: var(--color-text-muted);
}

.admin-rows__note {
  flex-basis: 100%;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-snug);
  overflow-wrap: break-word;
}

.admin-rows__bar {
  flex-basis: 100%;
  inline-size: 100%;
  block-size: var(--space-1);
  margin-block-start: var(--space-1);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  overflow: hidden;
}

.admin-rows__bar-fill {
  display: block;
  block-size: 100%;
  border-radius: inherit;
  background: var(--color-success);
}

.admin-rows__bar-fill.is-warn {
  background: var(--color-warning);
}

.admin-rows__bar-fill.is-bad {
  background: var(--color-error);
}

.admin-rows__value {
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  text-align: end;
  white-space: nowrap;
}

.admin-rows__chevron {
  align-self: center;
  color: var(--color-text-muted);
}
</style>
