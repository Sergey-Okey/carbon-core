<template>
  <div class="radar">
    <div v-if="empty || !items.length" class="radar__empty">
      <p>{{ emptyTitle }}</p>
      <span>{{ emptyHint }}</span>
    </div>
    <template v-else>
      <ClientOnly>
        <VChart
          class="radar__chart"
          :option="chartOption"
          autoresize
          role="img"
          :aria-label="ariaLabel"
        />
      </ClientOnly>
      <p class="radar__avg">Среднее: {{ average }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import VChart from 'vue-echarts'
import { useEchartsTheme, type AppChartOption } from '~/composables/useEchartsTheme'

export type RadarItem = {
  key: string
  label: string
  value: number
}

const props = withDefaults(
  defineProps<{
    items: RadarItem[]
    empty?: boolean
    emptyTitle?: string
    emptyHint?: string
    ariaLabel?: string
  }>(),
  {
    empty: false,
    emptyTitle: 'Мало данных',
    emptyHint: 'Баланс появится после активности',
    ariaLabel: 'Радар метрик',
  }
)

const theme = useEchartsTheme()

const average = computed(() => {
  if (!props.items.length) return 0
  return Math.round(
    props.items.reduce((sum, item) => sum + item.value, 0) / props.items.length
  )
})

const chartOption = computed<AppChartOption>(() => {
  const t = theme.value
  const indicators = props.items.map((item) => ({
    name: item.label,
    max: 100,
  }))
  const values = props.items.map((item) => Math.min(100, Math.max(0, item.value)))

  return {
    animationDuration: t.animationDuration,
    animationEasing: t.animationEasing,
    tooltip: {
      trigger: 'item',
      backgroundColor: t.surface,
      borderColor: t.border,
      borderWidth: 1,
      textStyle: { color: t.text, fontSize: 12 },
      extraCssText: 'border-radius: 10px; box-shadow: none;',
    },
    radar: {
      indicator: indicators,
      center: ['50%', '52%'],
      radius: '68%',
      axisName: {
        color: t.muted,
        fontSize: 11,
      },
      splitLine: {
        lineStyle: { color: t.border },
      },
      splitArea: {
        show: true,
        areaStyle: {
          color: [t.bg, t.surface],
        },
      },
      axisLine: {
        lineStyle: { color: t.border },
      },
    },
    series: [
      {
        type: 'radar',
        data: [
          {
            value: values,
            name: 'Баланс',
            areaStyle: {
              color: t.accent,
              opacity: 0.28,
            },
            lineStyle: { color: t.accent, width: 2 },
            itemStyle: { color: t.accent },
            symbolSize: 6,
          },
        ],
      },
    ],
  }
})
</script>

<style scoped lang="scss">
.radar {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.radar__empty {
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

.radar__chart {
  width: 100%;
  flex: 1;
  min-height: 200px;
}

.radar__avg {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}
</style>
