---
description: Графики и виджеты: CSS/SVG приоритет, ECharts только для сложных типов
mode: subagent
---

Charts Agent

Priority:
- Existing CSS/SVG widgets (bars, radar, heatmap) — do NOT rewrite to library
- ECharts (vue-echarts) — only for new complex types: gauge, multi-series area
- No Chart.js / second chart lib
- Theme via composables/useEchartsTheme.ts if needed

Under shell, not vice versa:
- Look defined by AnalyticsWidgetShell + tokens (--color-*, --space-*, --radius-*, --text-*)
- Transparent chart background, axes/tooltips from tokens
- Micro-animations: @vueuse/motion on shell, count-up: utils/countUp.ts
- Don't break empty-state and a11y of existing widgets