<template>
  <div class="habit-trend">
    <div v-if="empty || !series.length" class="habit-trend__empty">
      <p>Нет динамики</p>
      <span>Отметки привычек за период появятся здесь</span>
    </div>
    <template v-else>
      <div
        class="habit-trend__chart"
        role="img"
        :aria-label="`${total} отметок`"
        @pointerleave="hover = -1"
      >
        <div class="habit-trend__value">
          <strong>{{ total }}</strong>
          <span>отметок</span>
        </div>
        <svg
          class="habit-trend__svg"
          :viewBox="`0 0 ${W} ${H}`"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient :id="fillId" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stop-color="var(--accent)"
                stop-opacity="0.22"
              />
              <stop
                offset="100%"
                stop-color="var(--accent)"
                stop-opacity="0.02"
              />
            </linearGradient>
          </defs>
          <path class="area" :d="areaPath" :fill="`url(#${fillId})`" />
          <path class="line line--glow" :d="linePath" />
          <path class="line line--flow" :d="linePath" />
          <path class="line" :d="linePath" />
          <g class="nodes">
            <circle
              v-for="(pt, index) in points"
              :key="pt.key"
              class="node"
              :class="{ hot: hover === index, today: pt.isToday }"
              :cx="pt.x"
              :cy="pt.y"
              r="2.1"
              :style="{ '--i': index }"
              @pointerenter="hover = index"
            />
          </g>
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

const W = 320
const H = 110
const PAD_X = 0
const PAD_Y = 10

const fillId = `habit-trend-fill-${useId().replace(/\W/g, '')}`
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
    const x = n === 1 ? W / 2 : PAD_X + (index / (n - 1)) * (W - PAD_X * 2)
    const y = H - PAD_Y - (day.count / maxCount.value) * (H - PAD_Y * 2)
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
  return `${linePath.value} L ${last.x.toFixed(1)} ${H} L ${first.x.toFixed(1)} ${H} Z`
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
  gap: var(--space-2);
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

.habit-trend__chart {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  min-width: 0;
}

.habit-trend__value {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  pointer-events: none;

  strong {
    color: var(--color-text-primary);
    font-size: clamp(1.5rem, 3vw, 2.25rem);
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

.habit-trend__svg {
  display: block;
  width: 100%;
  height: 100%;
  min-height: var(--space-16);
  flex: 1 1 auto;
  overflow: visible;
}

.area {
  stroke: none;
  animation: trend-area 3.6s ease-in-out infinite;
}

.line {
  fill: none;
  stroke: color-mix(in srgb, var(--accent) 68%, transparent);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;

  &--glow {
    stroke: color-mix(in srgb, var(--accent) 28%, transparent);
    stroke-width: 5;
    opacity: 0.55;
  }

  &--flow {
    stroke: color-mix(in srgb, var(--accent) 48%, transparent);
    stroke-width: 2.4;
    stroke-dasharray: 5 16;
    animation: trend-flow 2.4s linear infinite;
    opacity: 0.9;
  }
}

.node {
  fill: color-mix(in srgb, var(--accent) 58%, transparent);
  stroke: color-mix(in srgb, var(--accent) 32%, var(--color-surface-1) 40%);
  stroke-width: 1.25;
  vector-effect: non-scaling-stroke;
  cursor: pointer;
  transform-box: fill-box;
  transform-origin: center;
  animation: neuron-pulse 2.8s ease-in-out infinite;
  animation-delay: calc(var(--i, 0) * 0.12s);
  transition:
    fill var(--transition-standard),
    stroke var(--transition-standard);

  &.today,
  &.hot {
    fill: var(--accent);
    stroke: color-mix(in srgb, var(--accent) 70%, transparent);
    animation: neuron-hot 1.6s ease-in-out infinite;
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

@keyframes trend-flow {
  to {
    stroke-dashoffset: -42;
  }
}

@keyframes trend-area {
  0%,
  100% {
    opacity: 0.72;
  }

  50% {
    opacity: 1;
  }
}

@keyframes neuron-pulse {
  0%,
  100% {
    opacity: 0.55;
    filter: drop-shadow(0 0 0 transparent);
  }

  45% {
    opacity: 1;
    filter: drop-shadow(0 0 3px color-mix(in srgb, var(--accent) 45%, transparent));
  }
}

@keyframes neuron-hot {
  0%,
  100% {
    opacity: 0.85;
    filter: drop-shadow(0 0 2px color-mix(in srgb, var(--accent) 40%, transparent));
  }

  50% {
    opacity: 1;
    filter: drop-shadow(0 0 5px color-mix(in srgb, var(--accent) 70%, transparent));
  }
}

@media (prefers-reduced-motion: reduce) {
  .area,
  .line--flow,
  .node {
    animation: none;
  }
}
</style>
