<template>
  <section v-if="actions.length" class="timi-action-summary" :aria-label="heading">
    <header>
      <h3>{{ heading }}</h3>
      <p>{{ [presentation.confirmed ? 'Подтверждено: ' + presentation.confirmed : '', presentation.local ? 'Локально: ' + presentation.local : '', presentation.warnings ? 'Предупреждения: ' + presentation.warnings : ''].filter(Boolean).join(' · ') }}</p>
    </header>
    <ul>
      <li v-for="action in actions" :key="action.id" :class="{ 'is-warning': action.kind === 'warn' }">
        <component :is="action.kind === 'warn' ? ShieldAlert : presentation.serverVerified ? CheckCircle : Clock3" :size="17" aria-hidden="true" />
        <span>{{ action.text }}</span>
      </li>
    </ul>
    <p v-if="mobileWorkspace && actions.some(action => action.boardChange && action.kind !== 'warn')">Откройте нужную доску, чтобы увидеть изменения.</p>
  </section>
</template>
<script setup lang="ts">
import ShieldAlert from 'lucide-vue-next/dist/esm/icons/shield-alert.js'
import CheckCircle from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import Clock3 from 'lucide-vue-next/dist/esm/icons/clock-3.js'
import { timiActionPresentation, type TimiActionReceiptStatus } from '~/utils/timiActionStatus'
import type { TimiActionReport } from '~/composables/useTimi'
const props = defineProps<{ actions: TimiActionReport[]; mobileWorkspace?: boolean; receiptStatus?: TimiActionReceiptStatus }>()
const presentation = computed(() => timiActionPresentation(props.actions, props.receiptStatus))
const heading = computed(() => presentation.value.heading)
</script>
<style scoped lang="scss">
.timi-action-summary {
  @include card-surface-surface;
  display: grid;
  min-inline-size: 0;
  inline-size: 100%;
  gap: var(--space-2);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  color: var(--color-text-primary);
  h3 {
    margin: 0;
    font-size: var(--text-md);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }
  p {
    margin: var(--space-1) 0 0;
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
  }
  ul {
    margin: 0;
    padding: 0;
    display: grid;
    gap: var(--space-1);
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: var(--space-2);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    overflow-wrap: anywhere;
  }
  li svg { color: var(--color-success); }
  li.is-warning svg { color: var(--color-warning); }
}
</style>
