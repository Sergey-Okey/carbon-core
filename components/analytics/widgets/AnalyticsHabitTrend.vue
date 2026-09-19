<template>
  <div class="habit-trend">
    <div v-if="empty || !series.length" class="habit-trend__empty">
      <p>Нет динамики</p>
      <span>Отметки привычек за период появятся здесь</span>
    </div>
    <template v-else>
      <div class="habit-trend__value">
        <strong>{{ total }}</strong>
        <span>отметок</span>
      </div>

      <div
        class="habit-trend__chart"
        role="img"
        :aria-label="`${total} отметок`"
        @pointerleave="hover = -1"
      >
        <svg
          class="habit-trend__svg"
          :viewBox="`0 0 ${W} ${H}`"
          preserveAspectRatio="xMidYMid meet"
        >
          <path class="area" :d="areaPath" />
          <path class="line" :d="linePath" />
          <circle
            v-for="(pt, index) in points"
            :key="pt.key"
            class="node"
            :class="{ hot: hover === index, today: pt.isToday }"
            :cx="pt.x"
            :cy="pt.y"
            r="2"
            @pointerenter="hover = index"
          />
        </svg>
        <div class="habit-trend__x" aria-hidden="true">
          <span>{{ series[0]?.shortLabel }}</span>
          <span>{{ series[series.length - 1]?.shortLabel }}</span>
        </div>
      </div>

      <p class="habit-trend__detail">{{ detail }}</p>

      <div class="habit-trend__metrics">
        <span class="metric">
          <strong>{{ average }}</strong>
          ср. /день
        </span>
        <span class="metric">
          <strong>{{ peak }}</strong>
          пик
        </span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { ActivityDayPoint } from '~/composables/useAnalyticsMetrics'

const props = withDefaults(
  defineProps<{
    series: ActivityDayPoint[]
    empty?: boolean
  }>(),
  { empty: false }
)

const W = 280
const H = 120
const PAD = 8

const hover = ref(-1)

const total = computed(() =>
  props.series.reduce((sum, day) => sum + day.count, 0)
)

const average = computed(() => {
  if (!props.series.length) return '0'
  return (total.value / props.series.length).toFixed(1)
})

const peak = computed(() =>
  Math.max(...props.series.map((day) => day.count), 0)
)

const maxCount = computed(() => Math.max(peak.value, 1))

const points = computed(() => {
  const n = props.series.length
  if (!n) return []
  return props.series.map((day, index) => {
    const x = n === 1 ? W / 2 : PAD + (index / (n - 1)) * (W - PAD * 2)
    const y = H - PAD - (day.count / maxCount.value) * (H - PAD * 2)
    return {
      key: day.date,
      x,
      y,
      count: day.count,
      label: day.shortLabel,
      isToday: day.isToday,
    }
  })
})

const linePath = computed(() => {
  if (!points.value.length) return ''
  return points.value
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ')
})

const areaPath = computed(() => {
  if (!points.value.length) return ''
  const first = points.value[0]
  const last = points.value[points.value.length - 1]
  return `${linePath.value} L ${last.x.toFixed(1)} ${H - PAD} L ${first.x.toFixed(1)} ${H - PAD} Z`
})

const detail = computed(() => {
  if (hover.value >= 0) {
    const pt = points.value[hover.value]
    return `${pt.label} · ${pt.count}`
  }
  return `${props.series[0]?.shortLabel ?? ''} — ${props.series[props.series.length - 1]?.shortLabel ?? ''}`
})
</script>

<style scoped lang="scss">
.habit-trend {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.habit-trend__empty {
  display: grid;
  place-content: center;
  gap: var(--space-1);
  flex: 1;
  text-align: center;

  p {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-xs);
  }
}

.habit-trend__value {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-width: 0;

  strong {
    color: var(--color-text-primary);
    font-size: clamp(2rem, 4vw, 2.75rem);
    font-weight: var(--weight-bold);
    line-height: 1;
    letter-spacing: -0.04em;
    font-variant-numeric: tabular-nums;
  }

  span {
    color: var(--color-text-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
}

.habit-trend__chart {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.habit-trend__svg {
  width: 100%;
  height: 100%;
  min-height: var(--space-16);
  flex: 1 1 auto;
  overflow: visible;
}

.area {
  fill: color-mix(in srgb, var(--accent) 18%, transparent);
  stroke: none;
}

.line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.node {
  fill: var(--color-surface-1);
  stroke: color-mix(in srgb, var(--accent) 55%, transparent);
  stroke-width: 1.5;
  vector-effect: non-scaling-stroke;
  cursor: pointer;
  transition: fill var(--transition-standard), stroke var(--transition-standard);

  &.today,
  &.hot {
    fill: var(--accent);
    stroke: var(--accent);
  }
}

.habit-trend__x {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
}

.habit-trend__detail {
  margin: 0;
  min-height: 1.2em;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.habit-trend__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  margin-top: auto;
}

.metric {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
  }
}
</style>
