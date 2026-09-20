<template>
  <div class="bar-chart">
    <div class="bar-chart__controls">
      <div class="period" role="group" aria-label="Период">
        <button
          v-for="option in periodOptions"
          :key="option.days"
          type="button"
          class="period__btn"
          :class="{ active: modelValue === option.days }"
          @click="$emit('update:modelValue', option.days)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <div v-if="!series.length || empty" class="bar-chart__empty">
      <p>Нет выполнений за период</p>
      <span>Закройте задачи — динамика появится здесь</span>
    </div>

    <ClientOnly v-else>
      <VChart
        class="bar-chart__frame"
        :option="chartOption"
        autoresize
        role="img"
        :aria-label="`Столбчатый график выполнений за ${modelValue} дней`"
      />
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import VChart from 'vue-echarts'
import type { ActivityDayPoint, AnalyticsRangeDays } from '~/composables/useAnalyticsMetrics'
import { useEchartsTheme, type AppChartOption } from '~/composables/useEchartsTheme'

const props = defineProps<{
  series: ActivityDayPoint[]
  modelValue: AnalyticsRangeDays
  empty?: boolean
}>()

defineEmits<{
  'update:modelValue': [value: AnalyticsRangeDays]
}>()

const periodOptions = [
  { days: 7 as const, label: '7д' },
  { days: 14 as const, label: '14д' },
  { days: 30 as const, label: '30д' },
]

const theme = useEchartsTheme()

const chartOption = computed<AppChartOption>(() => {
  const t = theme.value
  const labels = props.series.map((d) => d.shortLabel)
  const values = props.series.map((d) => d.count)

  return {
    animationDuration: t.animationDuration,
    animationEasing: t.animationEasing,
    grid: { left: 28, right: 8, top: 16, bottom: 28 },
    tooltip: {
      ...t.tooltip,
      valueFormatter: (value) => `${value}`,
    },
    xAxis: {
      type: 'category',
      data: labels,
      ...t.axis,
      splitLine: { show: false },
      axisLabel: {
        ...t.axis.axisLabel,
        interval: labels.length > 10 ? Math.ceil(labels.length / 4) - 1 : 0,
      },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      ...t.axis,
      axisLine: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: values,
        barMaxWidth: 18,
        itemStyle: {
          color: t.accent,
          borderRadius: [6, 6, 2, 2],
        },
        emphasis: {
          itemStyle: {
            color: t.text,
          },
        },
      },
    ],
  }
})
</script>

<style scoped lang="scss">
.bar-chart {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex: 1;
  min-height: 0;
}

.bar-chart__controls {
  display: flex;
  justify-content: flex-end;
}

.period {
  --nest-radius: var(--radius-full);
  --nest-pad: 3px;
  display: inline-flex;
  gap: var(--space-1);
  padding: var(--nest-pad);
  border-radius: var(--nest-radius);
  background: color-mix(in srgb, var(--color-bg) 65%, transparent);
}

.period__btn {
  @include nest-item;
  min-height: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  cursor: pointer;

  &.active {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }
}

.bar-chart__empty {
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

.bar-chart__frame {
  flex: 1;
  width: 100%;
  min-height: 160px;
}
</style>
