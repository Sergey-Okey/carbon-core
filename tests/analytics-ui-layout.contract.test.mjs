import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const read = f => readFile(new URL('../' + f, import.meta.url), 'utf8')

test('empty analytics cards reserve less only where grid row permits; filled tiles keep standard height', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  const shell = await read('components/analytics/AnalyticsWidgetShell.vue')
  assert.match(panel, /widgetLabel\('activity'\)[\s\S]*?:compact-empty="!hasActivityData"/)
  assert.match(panel, /widgetLabel\('hours'\)[\s\S]*?:compact-empty="!hourBarStats.length"/)
  assert.match(shell, /\.widget-shell \{\s*height: var\(--tile-h\)/)
  assert.match(shell, /\.widget-shell\.is-compact-empty:not\(\.is-fluid\) \{[\s\S]*?height: auto;[\s\S]*?align-self: stretch/)
  assert.match(panel, /MOBILE_VIEWPORT_MEDIA/)
  assert.match(shell, /\.card-shell__copy h2\)[\s\S]*?white-space: normal/)
})

test('chart text uses a readable neutral surface and category legend is not hidden on desktop', async () => {
  const heat = await read('components/analytics/widgets/AnalyticsHeatmap.vue')
  const categories = await read('components/analytics/widgets/AnalyticsCategoryDistribution.vue')
  assert.match(heat, /\.cell__value \{[\s\S]*?background: var\(--color-bg\);[\s\S]*?color: var\(--color-text-primary\)/)
  assert.match(categories, /\.category-chart__legend \{\s*display: grid/)
  assert.doesNotMatch(categories, /\.category-chart__legend \{\s*display: none/)
  assert.doesNotMatch(categories, /class="segment__value"/)
})

test('weighted direction progress is explicitly distinct from completed counts and fallback score', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  const arcs = await read('components/analytics/widgets/AnalyticsDirectionProgress.vue')
  assert.match(panel, /percent: branch.progress,\s*done: branch.done/)
  assert.match(panel, /countKind: 'score' as const/)
  assert.match(arcs, /arc.done[^\n]+arc.total[^\n]+завершено/)
  assert.match(arcs, /'оценка' : 'прогресс'/)
})
