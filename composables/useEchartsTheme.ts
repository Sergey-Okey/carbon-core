import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, GaugeChart, LineChart, PieChart, RadarChart } from 'echarts/charts'
import {
  GridComponent,
  LegendComponent,
  RadarComponent,
  TooltipComponent,
} from 'echarts/components'
import type { ComposeOption } from 'echarts/core'
import type {
  BarSeriesOption,
  GaugeSeriesOption,
  GridComponentOption,
  LegendComponentOption,
  LineSeriesOption,
  PieSeriesOption,
  RadarComponentOption,
  RadarSeriesOption,
  TooltipComponentOption,
} from 'echarts'

export type AppChartOption = ComposeOption<
  | BarSeriesOption
  | LineSeriesOption
  | PieSeriesOption
  | RadarSeriesOption
  | GaugeSeriesOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | RadarComponentOption
>

let registered = false

export function ensureEcharts() {
  if (registered || !import.meta.client) return
  use([
    CanvasRenderer,
    BarChart,
    LineChart,
    PieChart,
    RadarChart,
    GaugeChart,
    GridComponent,
    TooltipComponent,
    LegendComponent,
    RadarComponent,
  ])
  registered = true
}

function cssVar(name: string, fallback: string) {
  if (!import.meta.client) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

/** Token-driven ECharts chrome. Call inside computed/onMounted so theme flips apply. */
export function useEchartsTheme() {
  ensureEcharts()

  return computed(() => {
    const text = cssVar('--color-text-primary', '#f5f5f5')
    const muted = cssVar('--color-text-muted', '#9a9a9a')
    const accent = cssVar('--color-accent', '#6ee7b7')
    const border = cssVar('--ui-border-color', 'rgba(255,255,255,0.12)')
    const surface = cssVar('--color-surface-2', '#252525')
    const bg = cssVar('--color-bg', '#0b0b0b')

    return {
      text,
      muted,
      accent,
      border,
      surface,
      bg,
      tooltip: {
        trigger: 'axis' as const,
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        textStyle: { color: text, fontSize: 12 },
        padding: [8, 10],
        extraCssText: 'border-radius: 10px; box-shadow: none;',
      },
      axis: {
        axisLine: { lineStyle: { color: border } },
        axisTick: { show: false },
        axisLabel: { color: muted, fontSize: 11 },
        splitLine: { lineStyle: { color: border, type: 'dashed' as const, opacity: 0.55 } },
      },
      animationDuration: 420,
      animationEasing: 'cubicOut' as const,
    }
  })
}
