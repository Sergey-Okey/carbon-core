<template>
  <div class="admin-line">
    <p v-if="!series.length" class="admin-line__empty">Нет данных за период</p>
    <template v-else>
      <div
        ref="frame"
        class="admin-line__frame"
        role="img"
        :aria-label="ariaLabel"
        @pointermove="onPointerMove"
        @pointerleave="hover = -1"
      >
        <svg class="admin-line__svg" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient :id="fillId" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.28" />
              <stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          <path class="admin-line__area" :d="areaPath" :fill="`url(#${fillId})`" />
          <path class="admin-line__glow" :d="linePath" />
          <path class="admin-line__stroke" :d="linePath" />
          <line
            v-if="hoverPoint"
            class="admin-line__guide"
            :x1="hoverPoint.x"
            :x2="hoverPoint.x"
            :y1="PAD_Y"
            :y2="H - PAD_Y"
          />
          <circle
            v-if="hoverPoint"
            class="admin-line__dot"
            :cx="hoverPoint.x"
            :cy="hoverPoint.y"
            r="4"
          />
        </svg>

        <span v-if="hoverPoint" class="admin-line__tip" :style="tipStyle">
          <strong>{{ hoverPoint.count }}</strong>
          <span>{{ hoverPoint.label }}</span>
        </span>
      </div>

      <div class="admin-line__axis" aria-hidden="true">
        <span>{{ firstLabel }}</span>
        <span>{{ lastLabel }}</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
export type LinePoint = { date: string; count: number }

const props = withDefaults(
  defineProps<{
    series: LinePoint[]
    label: string
    unit?: string
  }>(),
  { unit: '' }
)

const W = 600
const H = 150
const PAD_X = 2
const PAD_Y = 10

const fillId = `admin-line-${useId().replace(/\W/g, '')}`
const frame = ref<HTMLElement | null>(null)
const hover = ref(-1)

const maxValue = computed(() => Math.max(...props.series.map((day) => day.count), 1))

function shortDate(value: string) {
  const parsed = new Date(`${value}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return value
  return parsed.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
}

const points = computed(() =>
  props.series.map((day, index) => {
    const count = props.series.length
    const x = count === 1 ? W / 2 : PAD_X + (index / (count - 1)) * (W - PAD_X * 2)
    const y = H - PAD_Y - (day.count / maxValue.value) * (H - PAD_Y * 2)
    return { x, y, count: day.count, label: shortDate(day.date), date: day.date }
  })
)

// Повторяет сглаживание виджета привычек: Catmull-Rom в кубические Безье,
// контрольные точки держатся в полосе своего отрезка.
function clampToSegment(value: number, a: number, b: number) {
  return Math.min(Math.max(a, b), Math.max(Math.min(a, b), value))
}

const linePath = computed(() => {
  const pts = points.value
  if (!pts.length) return ''
  const head = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
  if (pts.length === 1) return head
  const at = (index: number) => pts[Math.max(0, Math.min(pts.length - 1, index))]
  const parts = [head]
  for (let index = 0; index < pts.length - 1; index += 1) {
    const p0 = at(index - 1)
    const p1 = at(index)
    const p2 = at(index + 1)
    const p3 = at(index + 2)
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = clampToSegment(p1.y + (p2.y - p0.y) / 6, p1.y, p2.y)
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = clampToSegment(p2.y - (p3.y - p1.y) / 6, p1.y, p2.y)
    parts.push(
      `C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    )
  }
  return parts.join(' ')
})

const areaPath = computed(() => {
  const pts = points.value
  if (!pts.length) return ''
  const first = pts[0]
  const last = pts[pts.length - 1]
  return `${linePath.value} L ${last.x.toFixed(1)} ${H} L ${first.x.toFixed(1)} ${H} Z`
})

const hoverPoint = computed(() => (hover.value >= 0 ? points.value[hover.value] ?? null : null))

const tipStyle = computed(() => {
  const point = hoverPoint.value
  if (!point) return {}
  const percent = Math.min(92, Math.max(8, (point.x / W) * 100))
  return { left: `${percent}%`, top: `${Math.max(0, (point.y / H) * 100 - 42)}%` }
})

const firstLabel = computed(() => (props.series[0] ? shortDate(props.series[0].date) : ''))
const lastLabel = computed(() => {
  const last = props.series[props.series.length - 1]
  return last ? shortDate(last.date) : ''
})

const total = computed(() => props.series.reduce((sum, day) => sum + day.count, 0))

const ariaLabel = computed(() =>
  `${props.label}: ${total.value}${props.unit ? ` ${props.unit}` : ''} за ${props.series.length} дн.`
)

function onPointerMove(event: PointerEvent) {
  const element = frame.value
  if (!element) return
  const bounds = element.getBoundingClientRect()
  if (!bounds.width) return
  const ratio = (event.clientX - bounds.left) / bounds.width
  const index = Math.round(ratio * (points.value.length - 1))
  hover.value = Math.max(0, Math.min(points.value.length - 1, index))
}
</script>

<style scoped lang="scss">
.admin-line {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.admin-line__empty {
  margin: 0;
  padding-block: var(--space-6);
  color: var(--color-text-muted);
  font-size: var(--text-sm);
  text-align: center;
}

.admin-line__frame {
  position: relative;
  min-height: var(--space-16);
}

.admin-line__svg {
  display: block;
  width: 100%;
  height: var(--space-16);
  overflow: visible;
}

.admin-line__area {
  animation: admin-line-fade 3.6s ease-in-out infinite;
}

.admin-line__stroke {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.admin-line__glow {
  fill: none;
  stroke: color-mix(in srgb, var(--accent) 30%, transparent);
  stroke-width: 7;
  stroke-linecap: round;
  stroke-linejoin: round;
  opacity: 0.4;
  vector-effect: non-scaling-stroke;
}

.admin-line__guide {
  stroke: color-mix(in srgb, var(--color-text-primary) 22%, transparent);
  stroke-width: 1;
  stroke-dasharray: 3 4;
  vector-effect: non-scaling-stroke;
}

.admin-line__dot {
  fill: var(--accent);
  stroke: color-mix(in srgb, var(--color-surface-1) 70%, transparent);
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.admin-line__tip {
  position: absolute;
  display: inline-flex;
  align-items: baseline;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  white-space: nowrap;
  transform: translateX(-50%);
  pointer-events: none;

  strong {
    color: var(--color-text-primary);
    font-variant-numeric: tabular-nums;
  }
}

.admin-line__axis {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
}

@keyframes admin-line-fade {
  0%,
  100% {
    opacity: 0.75;
  }

  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .admin-line__area {
    animation: none;
  }
}
</style>