<template>
  <div class="hour-bars">
    <div v-if="empty || !items.length" class="hour-bars__empty">
      <p>{{ emptyTitle }}</p>
      <span>{{ emptyHint }}</span>
    </div>
    <template v-else>
      <ClientOnly>
        <VChart
          class="hour-bars__chart"
          :option="chartOption"
          autoresize
          role="img"
          :aria-label="ariaLabel"
        />
      </ClientOnly>
      <p class="hour-bars__hint">Пик активности: <strong>{{ topLabel }}</strong></p>
    </template>
  </div>
</template>

<script setup lang="ts">
import VChart from 'vue-echarts'
import { useEchartsTheme, type AppChartOption } from '~/composables/useEchartsTheme'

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
    emptyTitle: 'Нет данных',
    emptyHint: 'Отмечайте задачи — здесь появятся активные часы',
    ariaLabel: 'Столбчатая диаграмма активности по часам',
  }
)

const theme = useEchartsTheme()

const topLabel = computed(() => {
  if (!props.items.length) return '—'
  return [...props.items].sort((a, b) => b.value - a.value)[0].label
})

const chartOption = computed<AppChartOption>(() => {
  const t = theme.value
  return {
    animationDuration: t.animationDuration,
    animationEasing: t.animationEasing,
    grid: { left: 8, right: 8, top: 28, bottom: 28 },
    tooltip: {
      ...t.tooltip,
      trigger: 'axis',
    },
    xAxis: {
      type: 'category',
      data: props.items.map((item) => item.label),
      ...t.axis,
      splitLine: { show: false },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      ...t.axis,
      axisLine: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: props.items.map((item) => item.value),
        barMaxWidth: 22,
        itemStyle: {
          color: t.accent,
          borderRadius: [6, 6, 2, 2],
        },
        label: {
          show: true,
          position: 'top',
          color: t.muted,
          fontSize: 10,
        },
        emphasis: {
          itemStyle: { color: t.text },
        },
      },
    ],
  }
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
  flex: 1;
  width: 100%;
  min-height: 160px;
}

.hour-bars__hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);

  strong {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }
}
</style>
