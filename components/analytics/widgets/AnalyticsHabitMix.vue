<template>
  <div class="habit-mix">
    <div v-if="empty || !items.length" class="habit-mix__empty">
      <p>Нет отметок за период</p>
      <span>Отмечайте привычки — состав появится здесь</span>
    </div>
    <template v-else>
      <div class="habit-mix__chart" aria-hidden="true">
        <svg viewBox="0 0 120 120" class="habit-mix__svg">
          <path
            v-for="seg in arcs"
            :key="seg.key"
            class="ring-seg"
            :class="{ hot: hoverKey === seg.key }"
            :d="seg.d"
            :stroke="seg.tone"
            :stroke-width="STROKE"
            stroke-linecap="round"
            stroke-linejoin="round"
            fill="none"
            @pointerenter="hoverKey = seg.key"
            @pointerleave="hoverKey = ''"
          />
        </svg>
        <div class="habit-mix__score">
          <strong>{{ activePct }}%</strong>
          <span>{{ activeLabel }}</span>
        </div>
      </div>

      <p class="habit-mix__detail">{{ detail }}</p>

      <ul
        class="habit-mix__legend"
        @wheel.stop
      >
        <li
          v-for="seg in segments"
          :key="`l-${seg.key}`"
          :class="{ hot: hoverKey === seg.key }"
          @pointerenter="hoverKey = seg.key"
          @pointerleave="hoverKey = ''"
        >
          <span class="swatch" :style="{ '--tone': seg.tone }" />
          <span class="name">{{ seg.label }}</span>
          <strong>{{ seg.pct }}%</strong>
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
export type HabitMixItem = {
  key: string
  label: string
  value: number
  color?: string
}

const props = withDefaults(
  defineProps<{
    items: HabitMixItem[]
    empty?: boolean
  }>(),
  { empty: false }
)

const hoverKey = ref('')
const CX = 60
const CY = 60
const R = 48

const STROKE = 12

const GAP_DEG = 24

const shown = computed(() => props.items.slice(0, 6))

const total = computed(() =>
  shown.value.reduce((sum, item) => sum + item.value, 0)
)

const allTotal = computed(() =>
  props.items.reduce((sum, item) => sum + item.value, 0)
)

const fallbackTones = [
  'var(--success)',
  'var(--warning)',
  'var(--gold)',
  'var(--bronze)',
  'var(--error)',
  'var(--accent)',
]

const segments = computed(() =>
  shown.value.map((item, index) => ({
    ...item,
    tone: item.color || fallbackTones[index % fallbackTones.length],
    pct: total.value ? Math.round((item.value / total.value) * 100) : 0,
  }))
)

function polar(deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180
  return {
    x: CX + R * Math.cos(rad),
    y: CY + R * Math.sin(rad),
  }
}

function arcPath(a0: number, a1: number) {
  const start = polar(a0)
  const end = polar(a1)
  const span = a1 - a0
  if (span <= 0.05) return ''
  const large = span > 180 ? 1 : 0
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
}

const arcs = computed(() => {
  let angle = 0
  return segments.value.map((seg) => {
    const span = total.value ? (seg.value / total.value) * 360 : 0
    const pad = Math.min(GAP_DEG / 2, Math.max(span / 2 - 0.2, 0))
    const a0 = angle + pad
    const a1 = angle + span - pad
    angle += span
    return {
      ...seg,
      d: a1 > a0 ? arcPath(a0, a1) : '',
    }
  })
})

const activeSeg = computed(() =>
  segments.value.find((item) => item.key === hoverKey.value) ?? segments.value[0]
)

const activePct = computed(() => activeSeg.value?.pct ?? 0)
const activeLabel = computed(() => {
  const label = activeSeg.value?.label ?? ''
  if (label.length <= 10) return label
  return `${label.slice(0, 9)}…`
})

const detail = computed(() => {
  const seg = segments.value.find((item) => item.key === hoverKey.value)
  if (!seg) {
    const extra = props.items.length > shown.value.length
      ? ` · топ ${shown.value.length}`
      : ''
    return `${shown.value.length} привычек · ${allTotal.value} отметок${extra}`
  }
  return `${seg.label} · ${seg.value} · ${seg.pct}%`
})
</script>

<style scoped lang="scss">
.habit-mix {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}

.habit-mix__empty {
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

.habit-mix__chart {
  position: relative;
  container-type: size;
  display: grid;
  place-items: center;
  flex: 1 1 auto;
  width: 100%;
  min-height: var(--space-16);
  min-width: 0;
}

.habit-mix__svg {
  width: 100%;
  height: 100%;
  max-width: min(100%, 100cqh);
  max-height: 100%;
  aspect-ratio: 1;
  justify-self: center;
  overflow: visible;
}

.ring-seg {
  cursor: default;
  transition: filter var(--transition-standard);

  &.hot {
    filter: brightness(1.15);
  }
}

.habit-mix__score {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0;
  pointer-events: none;

  strong {
    color: var(--color-text-primary);
    font-size: clamp(1.25rem, 3vw, 1.75rem);
    font-weight: var(--weight-bold);
    line-height: var(--metric-leading);
    font-variant-numeric: tabular-nums;
  }

  span {
    max-width: 8ch;
    overflow: hidden;
    color: var(--color-text-muted);
    font-size: var(--text-2xs);
    font-weight: var(--weight-medium);
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.habit-mix__detail {
  margin: 0;
  min-height: 1.2em;
  overflow: hidden;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.habit-mix__legend {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  flex: 0 1 auto;
  min-height: 0;
  
  max-height: calc(var(--space-7) * 4);
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
    min-height: var(--space-7);
    min-width: 0;
    cursor: default;

    &.hot .name {
      color: var(--color-text-primary);
    }
  }
}

.swatch {
  width: var(--space-3);
  height: var(--space-3);
  border-radius: var(--radius-full);
  background: var(--tone);
}

.name {
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

strong {
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  font-variant-numeric: tabular-nums;
}

@include mobile {
  .habit-mix__chart {
    container-type: normal;
    flex: 0 0 auto;
    inline-size: min(100%, 280px);
    block-size: auto;
    aspect-ratio: 1;
    margin-inline: auto;
    min-block-size: 0;
  }

  .habit-mix__svg {
    inline-size: 100%;
    block-size: 100%;
    max-inline-size: none;
    max-block-size: none;
  }

  .habit-mix__legend {
    max-block-size: none;
    overflow: visible;
  }

  .habit-mix__legend .name {
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
</style>
