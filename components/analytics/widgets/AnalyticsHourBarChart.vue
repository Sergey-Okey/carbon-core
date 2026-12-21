<template>
  <div class="hour-bars">
    <div v-if="empty || !items.length" class="hour-bars__empty">
      <p>{{ emptyTitle }}</p>
      <span>{{ emptyHint }}</span>
    </div>
    <template v-else>
      <div
        ref="chart"
        class="hour-bars__chart"
        role="group"
        :aria-label="ariaLabel"
        :tabindex="hasOverflow ? 0 : undefined"
      >
        <div
          v-for="(item, index) in items"
          :key="item.key"
          class="bar"
          :class="{ hot: active === item.key }"
          :style="{ '--i': index }"
          role="img"
          :aria-label="`${item.label}: ${item.value}`"
          @pointerenter="active = item.key"
          @pointerleave="active = null"
        >
          <span class="bar__value">{{ item.value }}</span>
          <span class="bar__track">
            <span class="bar__fill" :style="{ height: `${item.percent}%` }" />
          </span>
          <span class="bar__label">{{ item.label }}</span>
        </div>
      </div>
      <p v-if="hasOverflow" class="hour-bars__scroll-hint">Прокрутите график в сторону</p>
      <p class="hour-bars__hint">Пик активности: <strong>{{ topLabel }}</strong></p>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useResizeObserver } from '@vueuse/core'

export type HourBarItem = {
  key: string
  label: string
  value: number
  percent: number
}

const props = withDefaults(
  defineProps<{
    items: HourBarItem[]
    empty?: boolean
    emptyTitle?: string
    emptyHint?: string
    ariaLabel?: string
  }>(),
  {
    empty: false,
    emptyTitle: 'Пока пусто',
    emptyHint: 'Отмечайте задачи — здесь появятся активные часы',
    ariaLabel: 'Столбчатая диаграмма активности по часам',
  }
)

const active = ref<string | null>(null)
const chart = ref<HTMLElement | null>(null)
const hasOverflow = ref(false)

function syncOverflow() {
  const element = chart.value
  hasOverflow.value = Boolean(element && element.scrollWidth > element.clientWidth + 1)
}

useResizeObserver(chart, syncOverflow)
watch([chart, () => props.items.length], syncOverflow, { flush: 'post', immediate: true })

const topLabel = computed(() => {
  if (!props.items.length) return '—'
  return [...props.items].sort((a, b) => b.value - a.value)[0].label
})
</script>

<style scoped lang="scss">
.hour-bars {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex: 1;
  min-height: 0;
}

.hour-bars__empty {
  display: grid;
  place-content: center;
  gap: var(--space-1);
  flex: 1;
  min-height: 0;
  text-align: center;

  p {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }
}

.hour-bars__chart {
  display: grid;
  grid-auto-columns: minmax(var(--touch-target), var(--space-14));
  justify-content: safe center;
  grid-auto-flow: column;
  align-items: end;
  gap: var(--space-2);
  flex: 1;
  min-height: calc(var(--space-16) * 2);
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding-bottom: var(--space-1);
  scrollbar-width: thin;
  scrollbar-color: var(--color-text-muted) transparent;
}

.bar {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  justify-items: center;
  gap: var(--space-1);
  height: 100%;
  min-width: 0;
  cursor: default;
}

.bar__value {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
  transition: color var(--transition-standard);
}

.bar.hot .bar__value {
  color: var(--color-text-primary);
}

.bar__track {
  display: flex;
  align-items: end;
  width: 100%;
  height: 100%;
  min-height: 0;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  overflow: hidden;
}

.bar__fill {
  display: block;
  width: 100%;
  min-height: var(--space-1);
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  background: color-mix(in srgb, var(--accent) 55%, transparent);
  transform-origin: bottom center;
  transition:
    height 0.55s cubic-bezier(0.16, 1, 0.3, 1),
    background var(--transition-standard);
  animation: hour-bar-rise 0.7s cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(var(--i, 0) * 45ms);
}

@keyframes hour-bar-rise {
  from {
    transform: scaleY(0);
  }
  to {
    transform: scaleY(1);
  }
}

.bar.hot .bar__fill {
  background: var(--accent);
}

.bar__label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
}

.hour-bars__scroll-hint {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.hour-bars__hint {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }
}

@media (max-width: 767px) {
  .hour-bars__chart {
    gap: var(--space-1);
  }

  .bar__value,
  .bar__label {
    font-size: var(--text-xs);
  }
}

</style>
