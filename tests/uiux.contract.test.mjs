import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('launch and toast surfaces expose polite live regions', async () => {
  const launch = await read('components/base/AppLaunchScreen.vue')
  const toast = await read('components/base/ToastContainer.vue')
  const pageLoading = await read('components/base/PageLoadingOverlay.vue')

  for (const source of [launch, toast, pageLoading]) {
    assert.match(source, /aria-live="polite"/)
    assert.match(source, /role="status"/)
  }
})

test('segmented control and color picker keep radiogroup semantics', async () => {
  const segmented = await read('components/ui/navigation/AppSegmentedControl.vue')
  const colorPicker = await read('components/ui/forms/AppColorPicker.vue')
  const tooltip = await read('plugins/tooltip.client.ts')

  assert.match(segmented, /role="radiogroup"/)
  assert.match(segmented, /aria-checked/)
  assert.match(segmented, /:tabindex="index === tabIndex \? 0 : -1"/)
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End']) {
    assert.ok(segmented.includes(key), key)
  }
  assert.match(colorPicker, /role="radiogroup"/)
  assert.match(colorPicker, /:aria-label="label"/)
  assert.match(tooltip, /visible === text/)
})

test('analytics widgets preserve interactive controls and panel labeling', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  const radar = await read('components/analytics/widgets/AnalyticsRadarChart.vue')
  const heatmap = await read('components/analytics/widgets/AnalyticsHeatmap.vue')
  const hourBars = await read('components/analytics/widgets/AnalyticsHourBarChart.vue')
  const line = await read('components/analytics/widgets/AnalyticsLineChart.vue')

  assert.match(panel, /aria-label="Аналитика"/)
  for (const source of [radar, hourBars]) {
    assert.match(source, /role="img"/)
    assert.match(source, /aria-label/)
  }
  for (const source of [heatmap, line]) {
    assert.match(source, /role="group"/)
    assert.match(source, /aria-label/)
  }
})

test('analytics widget catalog uses the shared modal and accessible trigger', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  assert.match(panel, /<AppModal v-if="menuOpen" title="Виджеты" size="sm"/)
  assert.match(panel, /<AppButton\s+class="analytics__add"\s+aria-label="Управление виджетами"\s+aria-haspopup="dialog"/)
  assert.match(panel, /@click="toggleWidget\(widget.id\)"/)
  assert.doesNotMatch(panel, /role="menu"|<Teleport/)
})

test('nested radius tokens and mixins stay concentric', async () => {
  const radius = await read('assets/styles/tokens/_radius.scss')
  const mixins = await read('assets/styles/mixins.scss')

  assert.match(radius, /--radius-nested:\s*max\(0px,\s*calc\(var\(--nest-radius\) - var\(--nest-pad\) - var\(--nest-stroke\)\)\)/)
  assert.match(mixins, /@mixin nest-shell/)
  assert.match(mixins, /@mixin nest-item/)
  assert.match(mixins, /@include nest-geometry\(\$radius, \$pad, \$stroke\)/)
  assert.match(mixins, /@mixin island-shell/)
  assert.match(mixins, /@mixin island-control/)
  assert.match(
    mixins,
    /@mixin nest-geometry\([\s\S]*?--radius-nested:\s*max\(0px,\s*calc\(var\(--nest-radius\) - var\(--nest-pad\) - var\(--nest-stroke\)\)\)/
  )
  assert.match(mixins, /@mixin island-shell \{[\s\S]*?@include nest-shell\(var\(--radius-full\)/)
  assert.match(mixins, /@mixin collapse-panel/)
  assert.match(mixins, /@mixin collapse-toggle/)
  assert.match(mixins, /border-radius:\s*var\(--radius-nested\)/)
  assert.match(mixins, /@mixin tablet/)
  assert.match(mixins, /@mixin narrow/)
  assert.match(mixins, /min-width:\s*768px/)
  assert.match(mixins, /max-width:\s*767px/)
})

test('compiled inset surfaces bind radius to the real padding and stroke', async () => {
  const { compileString } = await import('sass')
  const { parse } = await import('postcss')
  const mixins = await read('assets/styles/mixins.scss')
  const pairs = [
    ['components/base/SubscriptionPlans.vue', '.pricing-grid > .plan', '.plan-hero', '--radius-xl', '--space-2'],
    ['components/base/header/HeaderUserMenu.vue', '.profile-panel', '.panel-actions :deep(.app-button)', '--radius-lg', '--space-3'],
    ['components/base/header/NotificationCenter.vue', '.notification-panel', '.history-item', '--radius-lg', '--space-3'],
    ['components/ui/forms/AppChoiceCards.vue', '.choice-card', '.choice-card__preview', '--radius-md', '--space-1'],
    ['components/task/TasksBoardIsland.vue', '.tasks-board-island__rail', '.tasks-board-island__icon', '--radius-lg', '--space-1'],
    ['components/ui/navigation/AppSegmentedControl.vue', '.app-segmented', '.segment-indicator', '--radius-md', '--space-1'],
  ]
  for (const [file, shell, item, radius, pad] of pairs) {
    const source = (await read(file)).match(/<style[^>]*>([\s\S]*?)<\/style>/)?.[1]
    assert.ok(source, file)
    const ast = parse(compileString(mixins + '\n' + source).css)
    function values(selector) {
      const out = {}
      ast.walkRules(rule => {
        if (rule.selector.split(',').map(value => value.trim()).includes(selector) && rule.parent.type === 'root') {
          rule.walkDecls(declaration => { out[declaration.prop] = declaration.value })
        }
      })
      return out
    }
    const outer = values(shell)
    assert.equal(outer['--nest-radius'], 'var(' + radius + ')', file)
    assert.equal(outer['--nest-pad'], 'var(' + pad + ')', file)
    assert.equal(outer['--nest-stroke'], 'var(--ui-border-width)', file)
    assert.equal(outer['--radius-nested'], 'max(0px, calc(var(--nest-radius) - var(--nest-pad) - var(--nest-stroke)))', file)
    if (file !== 'components/base/header/NotificationCenter.vue') assert.equal(outer.padding, 'var(--nest-pad)', file)
    assert.equal(values(item)['border-radius'], 'var(--radius-nested)', file)
  }
  const tokens = await read('assets/styles/tokens/_colors.scss')
  assert.match(tokens, /--ui-border-width: 1px;/)
  assert.match(tokens, /--ui-border: var\(--ui-border-width\) solid var\(--ui-border-color\)/)
})

test('board nodes keep equal padding via shared --node-pad', async () => {
  const branch = await read('components/branch/BranchNode.vue')
  const milestone = await read('components/branch/MilestoneNode.vue')

  const card = await read('components/branch/BoardNodeCard.vue')

  assert.match(card, /--node-pad: var\(--space-3\)/)
  assert.match(card, /padding:\s*var\(--node-pad\)/)
  for (const source of [branch, milestone]) {
    assert.match(source, /<BoardNodeCard /)
    assert.match(source, /\.node-details \{[^}]*max-block-size:/)
    assert.doesNotMatch(source, /--node-pad:/)
  }
})

test('form shells reuse nest-shell for nested corners', async () => {
  for (const path of [
    'components/ui/navigation/AppSegmentedControl.vue',
    'components/ui/forms/AppSelect.vue',
    'components/ui/forms/AppTimePicker.vue',
    'components/ui/forms/AppDatePicker.vue',
  ]) {
    const source = await read(path)
    assert.match(source, /@include nest-shell/, `${path} should use nest-shell`)
  }
})

test('GlassCard no-padding remains an explicit opt-in', async () => {
  const glass = await read('components/base/GlassCard.vue')
  assert.match(glass, /noPadding/)
  assert.match(glass, /&\.no-padding/)
})

test('spacing and typography tokens keep a 4px scale and heading roles', async () => {
  const spacing = await read('assets/styles/tokens/_spacing.scss')
  const type = await read('assets/styles/tokens/_typography.scss')
  const mixins = await read('assets/styles/mixins.scss')
  const reset = await read('assets/styles/reset.scss')

  assert.match(spacing, /--space-1:\s*4px/)
  assert.match(spacing, /--space-16:\s*64px/)
  assert.match(spacing, /--touch-target:\s*var\(--space-11\)/)
  assert.match(type, /--heading-1-size:\s*var\(--text-2xl\)/)
  assert.match(type, /--heading-2-size:\s*var\(--text-xl\)/)
  assert.match(type, /--heading-3-size:\s*var\(--text-md\)/)
  assert.match(type, /--body-size:\s*var\(--text-sm\)/)
  assert.match(mixins, /@mixin heading-1/)
  assert.match(mixins, /@mixin heading-2/)
  assert.match(mixins, /@mixin heading-3/)
  assert.match(mixins, /@mixin meta-text/)
  assert.match(mixins, /@mixin inline-link/)
  assert.match(mixins, /@mixin form-control/)
  assert.match(spacing, /--control-height:\s*var\(--space-12\)/)
  assert.match(spacing, /--control-height-lg:\s*var\(--control-height\)/)
  assert.match(spacing, /--control-height-md:\s*var\(--control-height\)/)
  assert.match(spacing, /--island-item:\s*var\(--space-12\)/)
  assert.match(spacing, /--board-island-width:/)
  assert.match(reset, /font-size:\s*16px/)
  assert.match(reset, /font-size:\s*var\(--body-size\)/)
})

test('keyboard inset under islands is painted with the page background', async () => {
  const reset = await read('assets/styles/reset.scss')
  const global = await read('assets/styles/global.scss')
  const nav = await read('components/base/TheNavbar.vue')

  assert.match(reset, /html\s*\{[\s\S]*background-color:\s*var\(--color-bg/)
  assert.match(global, /height:\s*calc\(100lvh \+ 40vh\)/)
  assert.doesNotMatch(nav, /keyboard-gap-fill/)
})

test('header icons stay readable in the light theme', async () => {
  const colors = await read('assets/styles/tokens/_colors.scss')
  const header = await read('components/base/TheHeader.vue')
  const actions = await read('components/base/header/HeaderQuickActions.vue')

  assert.match(header, /color:\s*var\(--color-text-primary\)|--header-icon/)
  assert.match(actions, /--header-icon|color-text-primary/)
  assert.match(await read('assets/styles/tokens/_spacing.scss'), /--board-island-height:/)
  assert.match(colors, /\.light-theme[\s\S]*--glass-surface:\s*color-mix\(in srgb, var\(--surface\) var\(--ui-matte-opacity\)/)
  assert.match(colors, /\.light-theme[\s\S]*--island-surface:\s*var\(--glass-surface\)/)
  assert.match(colors, /\.light-theme[\s\S]*--glass-strong-border:\s*rgba\(0, 0, 0/)
})

test('navbar waits for launch gate', async () => {
  const nav = await read('components/base/TheNavbar.vue')
  const launch = await read('components/base/AppLaunchScreen.vue')
  const gate = await read('composables/useLaunchGate.ts')
  const index = await read('pages/app.vue')

  assert.match(gate, /cof:launch-complete/)
  assert.match(launch, /dataset\.launchComplete/)
  assert.match(nav, /v-if="launchReady"/)
  assert.match(index, /LazyBranchFlow|LazyAnalyticsPanel|LazySettingsPanel/)
})

test('stage picker options expose selection and stay within the form focus trap', async () => {
  const picker = await read('components/branch/BoardTaskPicker.vue')

  assert.doesNotMatch(picker, /<Teleport/)
  assert.match(picker, /<AppButton/)
  assert.match(picker, /@click="toggleTask\(task\.id, \$event\)"/)
  assert.match(picker, /:aria-pressed="modelValue\.includes\(task\.id\)"/)
  assert.match(picker, /&\.selected\s*\{\s*background:/)
})

test('teleported dropdowns stay under dialogs unless opened inside one', async () => {
  for (const path of [
    'components/ui/forms/AppSelect.vue',
  ]) {
    const source = await read(path)
    assert.match(source, /closest\('\.app-modal-overlay'\)/, `${path} should detect modal context`)
    assert.match(source, /closest\('\.app-modal-body'\)/, `${path} should respect modal bounds`)
    assert.match(source, /calc\(var\(--z-modal\) - 1\)/, `${path} should stay behind unrelated modals`)
  }

  const friendsPanel = await read('components/friends/FriendsPanel.vue')
  assert.match(friendsPanel, /zIndex: 'calc\(var\(--z-modal\) - 1\)'/)
})

test('dashboard omits the stats strip and keeps its scroll gutter stable', async () => {
  const index = await read('pages/app.vue')
  const layout = await read('layouts/default.vue')

  assert.doesNotMatch(index, /StatsOverview|dashboard-section stats/)
  assert.match(layout, /scrollbar-gutter:\s*stable/)
})

test('select size modifiers do not inherit AppModal size-sm', async () => {
  const select = await read('components/ui/forms/AppSelect.vue')
  const search = await read('components/ui/forms/AppSearch.vue')

  assert.match(select, /\.app-select\.size-sm/)
  assert.doesNotMatch(select, /\n\s+\.size-sm\s+&/)
  assert.match(search, /\.app-search-root\.size-sm/)
  assert.doesNotMatch(search, /\n\s+\.size-sm\s+&/)
})

test('compact board search centers legible text next to the magnifier', async () => {
  const search = await read('components/ui/forms/AppSearch.vue')
  assert.match(search, /\.app-search \{[^}]*align-items: center;/)
  assert.match(search, /width: var\(--compact-search-field-size, 132px\);\s*block-size: auto;\s*font-size: var\(--text-sm\);\s*line-height: var\(--leading-normal\)/)
  assert.match(search, /line-height: var\(--leading-normal\);\s*&::placeholder \{\s*color: var\(--color-text-secondary\)/)
})

test('inbox keeps only important notices and opens a detail modal', async () => {
  const store = await read('stores/notifications.store.ts')
  const center = await read('components/base/header/NotificationCenter.vue')
  const composable = await read('composables/useNotification.ts')

  assert.match(store, /important: true/)
  assert.match(store, /toast === true/)
  assert.doesNotMatch(store, /type === 'warning' \|\| type === 'error'/)
  assert.match(store, /filter\(\(item\) => item\.important\)/)
  assert.match(composable, /toast: false/)
  assert.match(center, /openDetail\(item\)/)
  assert.match(center, /<AppModal/)
  assert.match(center, /notice-detail__body/)
  assert.match(center, /actionKind === 'accept-friend'/)
  assert.match(center, /actionKind === 'open-board'/)
  assert.match(center, /acceptFromNotice/)
  assert.match(center, /openBoardFromNotice/)
})

test('desktop grid setting controls the Vue Flow backdrop without changing mobile', async () => {
  const board = await read('components/branch/BranchFlow.vue')
  const store = await read('stores/settings.store.ts')
  const settings = await read('components/settings/SettingsPanel.vue')
  assert.match(board, /<Background v-if="isMobile \|\| settingsStore\.boardShowGrid"/)
  assert.match(store, /boardShowGrid = ref<boolean>\(true\)/)
  assert.match(settings, /@update:model-value="settingsStore.setBoardShowGrid"/)
})

test('settings accent colors split into system and custom without a wrapping shell', async () => {
  const settings = await read('components/settings/SettingsPanel.vue')
  assert.match(settings, />Системные</)
  assert.match(settings, />Свои</)
  assert.match(settings, /class="accent-group"/)
  assert.doesNotMatch(settings, /color-block/)
  assert.doesNotMatch(settings, /accent-controls[\s\S]{0,280}@include nest-shell/)
  assert.match(settings, /border-inline-start/)
})



test('пinned-сцены онбординга не рендерят текст ниже 8 px', async () => {
  const onboarding = await read('pages/index.vue')

  assert.match(onboarding, /const FIT_FLOOR = 0\.8/, 'пол коэффициента сжатия — 0.8')
  assert.match(
    onboarding,
    /Math\.min\(1, Math\.max\(FIT_FLOOR, needed\)\)/,
    'fit отсекается полом, а не уезжает ниже',
  )
  assert.doesNotMatch(onboarding, /Math\.max\(0\.6,/, 'старый пол 0.6 возвращён в код')
  assert.match(onboarding, /const wantPin = needed >= FIT_FLOOR/)
  assert.match(onboarding, /cleanup = config\.staticFallback\(\)/)
  assert.match(onboarding, /\.flow__inner\.is-fit-compact \.fnode__detail-label \{\s*display: none/)
  assert.match(onboarding, /\.rule__inner\.is-fit-compact \{\s*\.rule-col__hint,\s*\.rule-tag \{\s*display: none/)
  assert.match(onboarding, /\.rule__inner\.is-fit-compact-2 \.rule-card__badge \{\s*display: none/)
  assert.match(
    onboarding,
    /\.showcase__inner\.is-fit-axis-sparse \.sc-chart__x span:nth-child\(even\)[\s\S]*visibility: hidden/,
  )
  assert.match(onboarding, /\.showcase__inner\.is-fit-axis-bare \.sc-chart__x \{\s*display: none/)
  const queries = [...onboarding.matchAll(/matchMediaController\.add\(\s*'([^']*height[^']*)'/g)].map((m) => m[1])
  assert.ok(queries.length >= 12, 'пороги заданы для всех трёх сцен во всех band-ах')
  for (const query of queries) {
    if (query.includes('min-height')) {
      assert.match(query, /min-height: 520px/, `порог пина должен быть 520: ${query}`)
    }
    if (query.includes('max-height')) {
      assert.match(query, /max-height: 519px/, `порог fallback должен быть 519: ${query}`)
    }
  }
  assert.match(
    onboarding,
    /\.fnode__chev \{[\s\S]*?inset: calc\(\(var\(--space-5\) - \(var\(--touch-target\) \+ var\(--space-1\) \* \(1 - var\(--scene-fit, 1\)\)\) \/ var\(--scene-fit, 1\)\) \/ 2\)/,
    'зона касания шеврона не компенсируется зумом',
  )
  assert.match(
    onboarding,
    /\.fnode__title-row \{[\s\S]*?gap: calc\(var\(--space-3\) \/ var\(--scene-fit, 1\)\)/,
    'зазор title-row не компенсируется зумом',
  )
})

test('пин оставляет резерв под баннер: пересечение с [data-flow-note] и шевронами строго 0', async () => {
  const onboarding = await read('pages/index.vue')

  assert.match(onboarding, /function consentReserve\(\): number \{[\s\S]*?\.consent__panel[\s\S]*?getBoundingClientRect\(\)/)
  assert.match(onboarding, /section\.style\.setProperty\('--scene-bottom-reserve'/)
  for (const selector of ['.flow', '.rule', '.showcase']) {
    const escaped = selector.replace('.', '\\.')
    assert.match(
      onboarding,
      new RegExp(
        `${escaped} \\{[\\s\\S]*?padding-block-end: calc\\(var\\(--section-pad-block\\) \\+ var\\(--scene-bottom-reserve, 0px\\)\\)`,
      ),
      `${selector} не оставляет резерв под баннер`,
    )
  }
  assert.match(onboarding, /const onResize = \(\): void => apply\(true\)/)
  assert.match(onboarding, /onRefresh: \(\) => \{\s*layoutFlowWire\(\)\s*onSceneRefresh\(\)/)
  assert.match(onboarding, /onRefresh: \(self\) => \{\s*syncRuleScene\(self\.progress\)\s*onSceneRefresh\(\)/)
  assert.match(onboarding, /onRefresh: \(\) => onSceneRefresh\(\)/)
  assert.match(onboarding, /x \+= node\.offsetLeft \+ \(parent\?\.clientLeft \?\? 0\)/)
})

test('fallback-сцены онбординга играют time-based хореографию, а не статик-фейд', async () => {
  const onboarding = await read('pages/index.vue')

  assert.doesNotMatch(onboarding, /revealOnce/, 'статик-фейд revealOnce вернулся')

  const slice = (startMark, endMark) =>
    onboarding.slice(onboarding.indexOf(startMark), onboarding.indexOf(endMark))
  const ordered = (source, marks, label) => {
    let cursor = -1
    for (const mark of marks) {
      const at = source.indexOf(mark, cursor + 1)
      assert.ok(at > cursor, `${label}: фаза «${mark}» не по порядку`)
      cursor = at
    }
  }

  const flowFallback = slice('function registerFlowFallback', 'function registerRulePinned')
  assert.match(
    flowFallback,
    /scrollTrigger: \{ trigger: flow, start: 'top 88%', once: true \}/,
    'хореография «потока» не на одном входе с once: true',
  )
  assert.doesNotMatch(flowFallback, /pin: true|scrub:/, 'fallback «потока» пинит или скрабит')
  assert.match(
    flowFallback,
    /fromTo\(wire, \{ drawSVG: '0%' \}, \{ drawSVG: '100%'/,
    'дуги «потока» не прорисовываются',
  )
  assert.match(
    flowFallback,
    /motionPath: \{ \.\.\.path, start: 0, end: 1 \}/,
    'головы «потока» не идут по маршруту',
  )
  assert.match(flowFallback, /layoutFlowWire\(\)/, 'fallback «потока» не перемеряет дуги')
  ordered(
    flowFallback,
    ['[data-flow-title]', "drawSVG: '0%'", 'motionPath', 'data-flow-stage', '[data-flow-note]'],
    'фазы «потока»',
  )

  const ruleFallback = slice('function registerRuleFallback', 'function registerShowcaseCompact')
  assert.match(
    ruleFallback,
    /scrollTrigger: \{ trigger: rule, start: 'top 88%', once: true \}/,
    'хореография «правила» не на одном входе с once: true',
  )
  assert.doesNotMatch(ruleFallback, /pin: true|scrub:/, 'fallback «правила» пинит или скрабит')
  assert.match(ruleFallback, /timeScale: 1 \/ 3/, 'таймлайн «правила» не растянут до ~3 с')
  assert.match(ruleFallback, /onUpdate\(\) \{\s*syncRuleScene\(this\.progress\(\)\)/)
  ordered(
    ruleFallback,
    [
      '[data-rule-title]',
      '[data-rule-slot] .rule-card',
      '[data-rule-halo]',
      '[data-rule-shelf-card]',
      '[data-rule-dot]',
      '[data-rule-note]',
    ],
    'фазы «правила»',
  )
  assert.match(
    ruleFallback,
    /return \(\) => \{[\s\S]*?ruleDayCount\.value = 2[\s\S]*?ruleArchivedCount\.value = 1[\s\S]*?ruleScrubbing\.value = false/,
    'revert fallback-«правила» не возвращает счётчики в финальное состояние',
  )

  const rulePinned = slice('function registerRulePinned', 'function mountRulePin')
  assert.doesNotMatch(
    rulePinned,
    /gsap\.context\(\(\) => registerRuleFallback\(\)\)/,
    'staticFallback снова полагается на неявный _r gsap.context вместо явного вызова финалайзера',
  )
  assert.match(
    rulePinned,
    /(\w+)(?:\s*:[^=]*)? = registerRuleFallback\(\)[\s\S]*?return \(\) => \{[\s\S]*?\1[?.]*\(\)[\s\S]*?ctx\.revert\(\)/,
    'контроллер не вызывает финалайзер счётчиков «правила» при снятии static-ветки',
  )

  const showcaseCompact = slice(
    'function registerShowcaseCompact',
    "matchMediaController.add('(prefers-reduced-motion: no-preference)'"
  )
  assert.match(showcaseCompact, /\[data-showcase-card\]/, 'карточки стола не проявляются')
  assert.match(showcaseCompact, /rotation: index % 2 === 0 \? -6 : 6/, 'наклон карточек стола потерян')
  assert.doesNotMatch(showcaseCompact, /pin: true|scrub:/, 'compact-стол пинит')

  assert.match(
    onboarding,
    /if \(prefersReduced\) \{\s*window\.requestAnimationFrame\(layoutFlowWire\)\s*return\s*\}/,
    'reduced-motion больше не ранневозвращается до GSAP',
  )
  const fallbackAdds = [
    ...onboarding.matchAll(
      /matchMediaController\.add\(\s*'([^']+)',\s*(registerFlowFallback|registerRuleFallback),/g
    ),
  ]
  assert.equal(fallbackAdds.length, 6, 'по три fallback-регистации на сцену')
  for (const [, query] of fallbackAdds) {
    assert.match(query, /prefers-reduced-motion: no-preference/, `fallback без no-preference: ${query}`)
  }
  const pinnedAdds = [
    ...onboarding.matchAll(
      /matchMediaController\.add\(\s*'([^']+)',\s*(registerFlowPinned|registerRulePinned),/g
    ),
  ]
  assert.equal(pinnedAdds.length, 6)
  for (const [, query] of pinnedAdds) {
    assert.match(query, /prefers-reduced-motion: no-preference/)
  }
})



test('desktop navbar active item is tint with a second channel, not fill', async () => {
  const nav = await read('components/base/TheNavbar.vue')

  assert.match(nav, /border-radius: var\(--border-radius-pill\)/)
  assert.match(nav, /@include board-toolbar-shell/)
  assert.match(nav, /\.nav-item \{[\s\S]*?@include nest-item/)

  const desktopBlocks = [...nav.matchAll(/@include desktop \{([\s\S]*?)\n {2}\}/g)].map((m) => m[1])
  const activeTint = desktopBlocks.find((block) => block.includes('&.active'))
  assert.ok(activeTint, 'нет @include desktop с активным пунктом навбара')
  assert.match(activeTint, /background: color-mix\(in srgb, var\(--color-accent\) 12%, transparent\)/)
  assert.match(activeTint, /color: var\(--color-accent\)/)
  assert.match(activeTint, /font-weight: var\(--weight-semibold\)/)
  assert.doesNotMatch(activeTint, /background: var\(--color-accent\);/)

  assert.doesNotMatch(nav, /@include island-control/)
  assert.match(nav, /@include mobile \{[\s\S]*?justify-content: space-evenly/)

  assert.match(nav, /@include board-chrome-surface/)
  assert.match(nav, /border-block-start: var\(--ui-border\)/)
  assert.match(nav, /border-radius: var\(--radius-lg\) var\(--radius-lg\) 0 0/)
  assert.doesNotMatch(nav, /backdrop-filter:\s*none/)
})

test('board toolbars share shell, glyph and spacing tokens', async () => {
  const mixins = await read('assets/styles/mixins.scss')
  assert.match(mixins, /@mixin board-toolbar-shell[\s\S]*?var\(--island-pad-block\)[\s\S]*?var\(--board-toolbar-surface\)/)
  assert.match(mixins, /@mixin board-toolbar-glyph[\s\S]*?inline-size: var\(--control-glyph\)[\s\S]*?block-size: var\(--control-glyph\)/)

  for (const path of ['components/base/TheNavbar.vue', 'components/branch/BoardTabs.vue', 'components/branch/BoardControls.vue']) {
    const source = await read(path)
    assert.match(source, /@include board-toolbar-shell/)
    assert.match(source, /@include board-toolbar-glyph/)
    assert.match(source, /gap: var\(--island-gap\)/)
  }
})

test('compact board search cannot override the shared desktop row size or inset', async () => {
  const search = await read('components/ui/forms/AppSearch.vue')
  const board = await read('components/branch/BoardControls.vue')
  const agent = await read('components/base/header/HeaderAgentButton.vue')
  const nav = await read('components/base/TheNavbar.vue')
  const tabs = await read('components/branch/BoardTabs.vue')
  const mixins = await read('assets/styles/mixins.scss')
  assert.match(search, /\.app-search-root\.size-sm:not\(\.variant-compact\) &/)
  assert.match(search, /\.app-search-root\.size-md:not\(\.variant-compact\) &/)
  assert.match(search, /\.variant-compact & \{\s*box-sizing: border-box;[\s\S]+?height: var\(--compact-search-control-size, var\(--control-icon-size\)\)/)
  assert.match(board, /--board-control-size: var\(--control-icon-size\)/)
  assert.match(board, /--compact-search-control-size: var\(--board-control-size\)/)
  assert.match(board, /\.board-controls-action \{[^}]+@include board-toolbar-control\(var\(--board-control-size\)\)/)
  assert.match(board, /\.board-controls-agent \{\s*@include board-toolbar-shell;/)
  assert.match(agent, /\.header-agent-trigger \{\s*@include board-toolbar-control;/)
  assert.match(nav, /@include desktop \{\s*@include board-toolbar-control;/)
  assert.match(tabs, /@include board-toolbar-control;/)
  assert.match(mixins, /@mixin board-toolbar-control\(\$size: var\(--control-icon-size\)\) \{[^}]+inline-size: \$size;[^}]+block-size: \$size;/)
})

test('крупный размер полей и кнопок собран из токенов, а не из px', async () => {
  const input = await read('components/ui/primitives/AppInput.vue')
  const button = await read('components/ui/primitives/AppButton.vue')
  const select = await read('components/ui/forms/AppSelect.vue')
  const mixins = await read('assets/styles/mixins.scss')

  assert.match(input, /size\?: 'sm' \| 'md' \| 'lg'/, 'у AppInput нет крупного размера в пропсах')
  assert.match(
    mixins,
    /@mixin form-control\(\$size: md\)/,
    'миксин form-control потерял размерный параметр — компоненты снова правят padding и кегль руками',
  )
  assert.match(
    mixins,
    /padding-inline: var\(--control-inset-#\{\$size\}\);/,
    'padding-inline миксина не привязан к --control-inset-<размер>',
  )
  assert.match(
    mixins,
    /font-size: var\(--control-font-#\{\$size\}\);/,
    'кегль миксина не привязан к --control-font-<размер>',
  )
  assert.match(
    input,
    /\.size-lg:not\(textarea\) \{\s*@include form-control\(lg\);\s*height: var\(--control-height-lg\);\s*border-radius: var\(--radius-md\);/,
    'поле lg собирает геометрию миксином form-control(lg), держит --control-height-lg и --radius-md',
  )
  assert.match(
    input,
    /textarea\.app-input\.size-lg \{\s*@include form-control\(lg\);\s*min-height: calc\(var\(--space-14\) \* 2\);\s*padding-block: var\(--space-4\);/,
    'текстовая область lg не получает удвоенную высоту и крупный внутренний отступ',
  )

  assert.match(button, /size\?: 'sm' \| 'md' \| 'lg'/, 'у AppButton нет крупного размера в пропсах')
  assert.match(
    button,
    /\.size-lg \{\s*min-height: var\(--control-height-lg\);\s*padding-inline: var\(--space-6\);\s*font-size: var\(--control-font-lg\);/,
    'кнопка lg не опирается на --control-height-lg, --space-6 и --control-font-lg',
  )

  assert.match(select, /size\?: 'sm' \| 'md' \| 'lg'/, 'у AppSelect нет крупного размера в пропсах')
  assert.match(
    select,
    /\.app-select\.size-lg & \{\s*@include form-control\(lg\);\s*height: var\(--control-height-lg\);/,
    'триггер списка lg не собирает геометрию из form-control(lg) и --control-height-lg',
  )
  assert.match(
    select,
    /\.select-option \{[\s\S]*?min-height: var\(--touch-target\);/,
    'опция списка уже зоны касания --touch-target',
  )
  assert.match(select, /gapToken = 'var\(--space-2\)'/, 'зазор меню списка не переведён на токен')
  assert.match(
    select,
    /calc\(\$\{rect\.bottom\}px \+ \$\{gapToken\}\)/,
    'меню списка не смещается на токеновый зазор снизу',
  )

  const lgBlocks = [
    input.match(/\.size-lg:not\(textarea\) \{([^}]*)\}/)?.[1] ?? '',
    input.match(/textarea\.app-input\.size-lg \{([^}]*)\}/)?.[1] ?? '',
    button.match(/\.size-lg \{([^}]*)\}/)?.[1] ?? '',
    select.match(/\.app-select\.size-lg & \{([\s\S]*?)\n {2}\}/)?.[1] ?? '',
  ]
  for (const block of lgBlocks) {
    assert.ok(block.length > 0, 'блок крупного размера потерян')
    assert.doesNotMatch(block, /\d+px/, 'в крупном размере появился литеральный px')
  }
})

test('лейбл поля обычным регистром 16 px, звёздочка обязательности скрыта от скринридеров', async () => {
  const field = await read('components/ui/forms/AppFormField.vue')

  const labelBlock = field.match(/\.field-label \{([^}]*)\}/)?.[1] ?? ''
  assert.ok(labelBlock.length > 0, 'стили лейбла поля потеряны')
  assert.match(labelBlock, /font-size: var\(--form-label-size\)/, 'лейбл не перешёл на --form-label-size')
  assert.match(labelBlock, /color: var\(--color-text-primary\)/, 'лейбл не стал основным цветом текста')
  assert.match(labelBlock, /font-weight: var\(--weight-medium\)/, 'лейбл потерял средний вес')
  assert.doesNotMatch(labelBlock, /text-transform:\s*uppercase/, 'лейбл снова поднят в верхний регистр')
  assert.doesNotMatch(labelBlock, /letter-spacing/, 'лейблу вернули трекинг')

  assert.match(field, /required\?: boolean/, 'у AppFormField нет пропа required')
  assert.match(
    field,
    /<span v-if="required" class="field-required" aria-hidden="true">\*<\/span>/,
    'звёздочка обязательности не отмечена aria-hidden',
  )
  assert.match(
    field,
    /\.field-required \{\s*color: var\(--color-error\);\s*\}/,
    'звёздочка обязательности не окрашена --color-error',
  )
  assert.match(field, /\.app-form-field \{[\s\S]*?gap: var\(--form-label-gap\);/, 'колонка поля потеряла зазор подписи --form-label-gap')
})

test('компактный и базовый размеры примитивов сохранены', async () => {
  const input = await read('components/ui/primitives/AppInput.vue')
  const button = await read('components/ui/primitives/AppButton.vue')
  const select = await read('components/ui/forms/AppSelect.vue')

  assert.match(
    input,
    /\.size-md:not\(textarea\) \{\s*height: var\(--control-height-md\);\s*min-height: var\(--control-height-md\);\s*\}/,
    'базовое поле md раздулось или потеряло токен высоты',
  )
  assert.match(input, /\.size-sm:not\(textarea\) \{[\s\S]*?height: var\(--control-height-sm\);/, 'компактное поле sm деградировало')
  assert.match(
    button,
    /\.size-md \{\s*min-height: var\(--control-height-md\);\s*padding-inline: var\(--space-4\);\s*font-size: var\(--control-font-md\);\s*\}/,
    'базовая кнопка md раздулась или потеряла токены',
  )
  assert.match(button, /\.size-sm \{[\s\S]*?min-height: var\(--control-height-sm\);/, 'компактная кнопка sm деградировала')
  assert.match(select, /\.app-select\.size-sm & \{[\s\S]*?height: var\(--control-height-sm\);/, 'компактный список sm деградировал')
})

test('dialogs, notifications and standalone landing overlays share COF surfaces', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')
  const notifications = await read('components/base/header/NotificationCenter.vue')
  const confirm = await read('components/ui/feedback/ConfirmDialog.vue')
  const landing = await read('pages/index.vue')

  assert.match(modal, /\.app-modal \{\s*@include ui-overlay-surface;/)
  assert.match(modal, /@include mobile \{\s*\.app-modal-overlay \{\s*align-items: flex-end;/)
  assert.match(modal, /:role="kind"[\s\S]+?:aria-describedby="describedBy"/)
  assert.match(confirm, /kind="alertdialog"\s+:described-by="messageId"/)
  assert.match(notifications, /\.notification-panel \{\s*@include ui-overlay-surface;/)
  assert.doesNotMatch(notifications, /class="panel-foot"|Настроить уведомления/)
  assert.match(notifications, /aria-label="Очистить уведомления"[\s\S]+?<PhBroom/)
  const clearHistory = notifications.match(/async function confirmClearHistory\(\) \{[\s\S]+?\n\}/)?.[0] || ''
  assert.match(clearHistory, /const owner = notificationOwnerKey\(\)[\s\S]+?const approved = await confirm\([\s\S]+?if \(!approved \|\| notificationOwnerKey\(\) !== owner\) return\s+clearInbox\(\)/)
  assert.equal((clearHistory.match(/\bclearInbox\(\)/g) || []).length, 1, 'clear only after approval and owner recheck')
  assert.match(notifications, /class="history-title"[\s\S]+?class="history-time"[\s\S]+?class="history-message"/)
  assert.match(landing, /\.nav__panel \{\s*@include ui-overlay-surface;/)
  assert.match(landing, /\.donate-panel \{\s*@include ui-overlay-surface;/)
})

test('диалог компактный, прокручивает только тело и сохраняет нижний лист на телефоне', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')
  assert.match(modal, /--dialog-inset: var\(--space-4\);/)
  assert.match(modal, /--control-height-md: var\(--space-10\);/)
  assert.match(modal, /@include mobile \{[\s\S]*?--control-height-md: var\(--touch-target\);/)
  assert.match(modal, /grid-template-rows: auto minmax\(0, 1fr\) auto;/)
  assert.match(modal, /\.app-modal-body \{[^}]*overflow-y: auto;/)
  assert.match(modal, /scrollbar-gutter: stable;/)
  assert.doesNotMatch(modal, /<footer\b|@include ui-overlay-footer;/)
  assert.match(modal, /\.app-modal-actions :deep\(\.modal-actions > \.app-button:not\(\.icon\)\) \{\s*flex: 1 1 0;/)
  assert.match(modal, /\.app-modal-overlay \{\s*align-items: flex-end;/)
  assert.match(modal, /env\(safe-area-inset-bottom, 0px\)/)
  assert.match(modal, /h3 \{[^}]*@include text-ellipsis;/)
  assert.doesNotMatch(modal, /&:focus-visible \{[^}]*@include focus-ring/)
  const schedule = await read('components/ui/forms/EditorSchedule.vue')
  assert.match(schedule, /repeat\(2, minmax\(0, 1fr\)\)/)
  assert.equal([...schedule.matchAll(/size="md"/g)].length, 2)
})

test('подтверждение компактно, размеры пикеров остаются в библиотеке', async () => {
  const confirm = await read('components/ui/feedback/ConfirmDialog.vue')
  const date = await read('components/ui/forms/AppDatePicker.vue')
  const time = await read('components/ui/forms/AppTimePicker.vue')
  const icons = await read('components/ui/forms/AppIconPicker.vue')

  assert.equal(
    [...confirm.matchAll(/<AppButton size="md"/g)].length,
    2,
    'кнопки подтверждения должны использовать общий компактный размер',
  )
  assert.match(
    confirm,
    /\.confirm-message \{[^}]*font-size: var\(--text-md\);/,
    'текст подтверждения не перешёл на --text-md',
  )

  assert.match(
    date,
    /\.date-trigger \{[\s\S]*?@include form-control\(lg\);\s*height: var\(--control-height-lg\);/,
    'триггер даты не собирает геометрию из form-control(lg) и --control-height-lg',
  )
  assert.match(
    time,
    /\.time-trigger \{[\s\S]*?@include form-control\(lg\);\s*height: var\(--control-height-lg\);/,
    'триггер времени не собирает геометрию из form-control(lg) и --control-height-lg',
  )

  const tileBlock = icons.match(/\.icon-option \{([^}]*)\}/)?.[1] ?? ''
  assert.ok(tileBlock.length > 0, 'стили плитки иконок потеряны')
  assert.match(tileBlock, /min-width: var\(--touch-target\);/, 'плитка иконки уже зоны касания по ширине')
  assert.match(tileBlock, /min-height: var\(--touch-target\);/, 'плитка иконки уже зоны касания по высоте')
  assert.match(tileBlock, /border-radius: var\(--radius-md\);/, 'плитка иконки не квадратная по --radius-md')
  assert.match(
    icons,
    /&\.active \{\s*color: var\(--color-accent-ink, var\(--color-bg\)\);\s*background: var\(--color-accent\);\s*\}/,
    'выбранная плитка не стала акцентной плашкой с глифом --color-accent-ink',
  )
})

test('семь окон создания и правки не переопределяют размеры примитивов локально', async () => {
  const windows = [
    'components/task/TaskForm.vue',
    'components/branch/BranchModal.vue',
    'components/branch/NodeEditorModal.vue',
    'components/branch/BoardTabs.vue',
    'components/profile/ProfilePanel.vue',
    'components/friends/FriendsPanel.vue',
    'components/friends/BoardAccessModal.vue',
  ]

  for (const path of windows) {
    const source = await read(path)
    const deepBlocks = [...source.matchAll(/:deep\(\.app-(?:input|select|button|form-field|textarea)[^)]*\)\s*\{([^}]*)\}/g)]
    for (const [, block] of deepBlocks) {
      assert.doesNotMatch(
        block,
        /(^|\n)\s*(min-)?height\s*:/,
        `${path}: в :deep-переопределении примитива появилась локальная высота — размер поля задаёт примитив через size="lg"`,
      )
      assert.doesNotMatch(
        block,
        /font-size\s*:/,
        `${path}: в :deep-переопределении примитива появилась локальная кегль — масштаб текста держит примитив`,
      )
    }
    assert.doesNotMatch(
      source,
      /:deep\(\.app-(?:input|select|button|form-field)[^)]*\)[^{]*\{[^}]*padding/,
      `${path}: локальный padding поверх примитива подгоняет его вместо использования size="lg"`,
    )
  }
})

test('редакторы используют библиотечный размер md для полей и кнопок', async () => {
  const inputWindows = {
    'components/task/TaskForm.vue': 2,
    'components/branch/BranchModal.vue': 1,
    'components/branch/NodeEditorModal.vue': 1,
    'components/branch/BoardTabs.vue': 2,
    'components/calendar/CalendarEventForm.vue': 1,
    'components/friends/FriendsPanel.vue': 1,
  }
  for (const [path, expected] of Object.entries(inputWindows)) {
    const source = await read(path)
    const modals = [...source.matchAll(/<AppModal\b[\s\S]*?<\/AppModal>/g)].map(([modal]) => modal).join('\n')
    const fields = [...modals.matchAll(/<AppInput\b[^>]*\bsize="md"/g)]
    assert.equal(fields.length, expected, path)
    for (const [, footer] of modals.matchAll(/<template #footer>([\s\S]*?)<\/template>/g)) {
      for (const [tag] of footer.matchAll(/<AppButton\b[^>]*>/g)) assert.match(tag, /size="md"/, path)
    }
  }
  const access = await read('components/friends/BoardAccessModal.vue')
  assert.match(access, /<AppSelect\b[^>]*\bsize="md"/)
})

test('из окон убраны size="sm" и устаревший allow-overflow', async () => {
  const modalWindows = [
    'components/task/TaskForm.vue',
    'components/branch/BranchModal.vue',
    'components/branch/NodeEditorModal.vue',
    'components/branch/BoardTabs.vue',
    'components/friends/FriendsPanel.vue',
    'components/friends/BoardAccessModal.vue',
  ]

  for (const path of modalWindows) {
    const source = await read(path)
    const modals = [...source.matchAll(/<AppModal\b[\s\S]*?<\/AppModal>/g)]
    assert.ok(modals.length > 0, `${path}: в файле не найдено ни одного модального окна`)
    for (const [modal] of modals) {
      assert.doesNotMatch(
        modal,
        /<(?:AppInput|AppSelect|AppButton)[^>]*size="sm"/,
        `${path}: внутри окна осталась компактная форма контрола — sm живёт только на плотных инлайн-панелях вне окон`,
      )
    }
  }

  const branch = await read('components/branch/BranchModal.vue')
  assert.doesNotMatch(
    branch,
    /allow-overflow/,
    'BranchModal вернул allow-overflow — все поповеры примитивов после 0050 улетают в Teleport, clipping чинится не этим флагом',
  )
})

test('обязательные поля окон помечены звёздочкой примитива, а не самописным маркером', async () => {
  const requiredWindows = [
    'components/task/TaskForm.vue',
    'components/branch/BranchModal.vue',
    'components/branch/NodeEditorModal.vue',
    'components/branch/BoardTabs.vue',
    'components/profile/ProfilePanel.vue',
    'components/friends/FriendsPanel.vue',
  ]

  for (const path of requiredWindows) {
    const source = await read(path)
    assert.match(
      source,
      /:required="true"/,
      `${path}: обязательное поле не помечено required-пропом AppFormField — пользователь не видит, без чего форма не уйдёт`,
    )
    assert.doesNotMatch(
      source,
      /\*\s*<\/(?:span|label)>/,
      `${path}: в окне завёлся самописный звёздочный маркер вместо пропа AppFormField`,
    )
  }

  const taskForm = await read('components/task/TaskForm.vue')
  const taskFields = [...taskForm.matchAll(/<AppFormField\b[\s\S]*?<\/AppFormField>/g)]
  const requiredTitle = taskFields.find((m) => /Название/.test(m[0]) && /:required="true"/.test(m[0]))
  assert.ok(requiredTitle, 'TaskForm: название задачи обязательно (проверка form.title в handleSubmit), звёздочка обязательна')

  const branch = await read('components/branch/BranchModal.vue')
  assert.ok(
    /<AppFormField\b[\s\S]*?:required="true"[\s\S]*?>Укажите название ветки/.test(branch) ||
      /:required="true"[\s\S]*?Укажите название ветки/.test(branch),
    'BranchModal: название ветки обязательно (canSubmit), но звёздочка не проставлена',
  )

  const nodeEditor = await read('components/branch/NodeEditorModal.vue')
  assert.ok(
    /:required="true"[\s\S]*?Укажите название этапа/.test(nodeEditor),
    'NodeEditorModal: название этапа обязательно (canSubmit), но звёздочка не проставлена',
  )
})

test('окно своего цвета использует компактные кнопки без литеральной высоты', async () => {
  const picker = await read('components/ui/forms/AppCustomColorPicker.vue')

  assert.doesNotMatch(picker, /(?:min-)?height:\s*36px/, 'высота контрола цвета снова задана литералом 36px вместо токена')
  assert.doesNotMatch(picker, /(?:min-)?height:\s*40px/, 'высота триггера цвета снова задана литералом 40px вместо токена')
  assert.match(picker, /\.color-trigger,\s*\.color-save \{[\s\S]*?height: var\(--space-9\);/, 'инлайн-триггер цвета не переведён на --space-9')
  assert.match(picker, /\.color-preview,\s*\.quick-dot \{[\s\S]*?height: var\(--space-9\);/, 'превью и быстрые точки цвета не переведены на --space-9')

  assert.doesNotMatch(picker, /<AppButton\b[^>]*size="sm"/, 'в окне своего цвета осталась компактная кнопка — внутри окна живёт только lg')
  assert.equal(
    [...picker.matchAll(/<AppButton\b[^>]*size="md"/g)].length,
    4,
    'кнопки «Текущий», «Сохранить», «Отмена» и «Применить» не сошлись на size="md"',
  )
  for (const [, block] of [...picker.matchAll(/:deep\(\.app-button\)\s*\{([^}]*)\}/g)]) {
    assert.doesNotMatch(block, /min-height/, 'локальный min-height вернулся поверх AppButton — размер футера и превью-панели задаёт size="lg"')
  }
})

test('тулбар редактора заметки держит зону касания, текст заметки не мельчает ниже 16 px', async () => {
  const editor = await read('components/ui/forms/AppNoteEditor.vue')

  const btnBlock = editor.match(/\.note-editor__btn \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.ok(btnBlock.length > 0, 'стили тулбарной кнопки потеряны')
  assert.doesNotMatch(btnBlock, /--space-9/, 'тулбарная кнопка снова на --space-9 (36 px) — зона касания ниже --touch-target')
  assert.match(btnBlock, /width: var\(--touch-target\);/, 'тулбар редактора заметки уже зоны касания по ширине')
  assert.match(btnBlock, /height: var\(--touch-target\);/, 'тулбар редактора заметки уже зоны касания по высоте')

  const surfaceBlock = editor.match(/\.note-editor__surface \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.ok(surfaceBlock.length > 0, 'стили поверхности заметки потеряны')
  assert.match(surfaceBlock, /font-size: var\(--text-(?:md|lg)\);/, 'текст заметки снова мельче 16 px — iOS зуммирует поле при фокусе')
})

test('поиск в пикере задач окна узла крупный, без компактной формы', async () => {
  const picker = await read('components/branch/BoardTaskPicker.vue')

  assert.doesNotMatch(picker, /<AppInput\b[^>]*size="sm"/, 'поиск пикера задач вернулся на size="sm" — внутри окна поле должно быть lg')
  assert.match(picker, /<AppInput\b[^>]*size="lg"/, 'поиск пикера задач не вызывает крупный размер примитива')
})

test('заголовок окна держится одной строкой через text-ellipsis', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')

  assert.match(
    modal,
    /h3 \{\s*@include text-ellipsis;/,
    'заголовок окна не обрезается многоточием — длинное название доски переносится и съедает место формы',
  )
  assert.doesNotMatch(modal, /text-clamp|-webkit-line-clamp/, 'в заголовок окна вернулся построчный clamp вместо однострочного ellipsis')
  assert.doesNotMatch(modal, /h3 \{[^}]*height:/, 'заголовку окна задана локальная высота вместо mixin-обрезки')
})

test('окна доски различаются заголовком: создание и правка — разные действия', async () => {
  const tabs = await read('components/branch/BoardTabs.vue')

  assert.match(tabs, /v-if="createOpen" title="Новая доска"/, 'заголовок окна создания доски уехал')
  assert.match(tabs, /v-if="editingBoard" title="Изменить доску"/, 'окно правки доски называется предметом, а не действием — не читается как правка')
})


test('окно слушает Escape на панели и закрывает то же, что закрывает крестик', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')

  assert.match(modal, /@keydown\.stop="handlePanelKeydown"/, 'панель окна потеряла keydown-обработчик вместе со .stop — Escape снова уйдёт к обработчикам страницы под окном')
  assert.match(modal, /function handlePanelKeydown[\s\S]*?'Escape'[\s\S]*?emit\('close'\)/, 'Escape окна не закрывает окно через тот же emit close, что и крестик')
  assert.match(modal, /if \(props\.closable\) emit\('close'\)/, 'Escape закрывает окно минуя closable — окна без крестика стали закрываемыми')
})

test('окно принимает фокус при открытии, держит Tab внутри и возвращает фокус триггеру', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')

  assert.match(modal, /tabindex="-1"/, 'у панели окна нет tabindex="-1" — первоначальный фокус некуда ставить')
  assert.match(modal, /panelRef\.value\?\.focus\(\)/, 'окно не фокусирует панель при открытии — activeElement остаётся за окном')
  assert.match(modal, /function trapTab[\s\S]*?event\.key|if \(event\.key === 'Tab'\) trapTab\(event\)/, 'Tab не перехватывается — ловушки фокуса нет')
  assert.match(modal, /querySelectorAll<HTMLElement>\(FOCUSABLE\)/, 'ловушка не собирает фокусируемые элементы внутри панели')
  assert.match(modal, /openerEl = document\.activeElement/, 'окно не запоминает вызвавший элемент — возврат фокуса нечем делать')
  assert.match(modal, /openerEl\?\.isConnected\) openerEl\.focus\(\)/, 'окно не возвращает фокус триггеру при закрытии')
})

test('первоначальный фокус окна — панель, а не автофокус первого поля', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')

  assert.doesNotMatch(modal, /autofocus|firstElementChild|querySelector[^\n]*input[^\n]*\.focus\(\)/, 'в окне появился автофокус первого поля — на мобильном листе клавиатура съедает половину экрана')
  assert.doesNotMatch(modal, /\.app-modal \{[^}]*outline: none/, 'панель окна лишилась видимого фокуса без компенсации — ловушку не видно')
})

test('подслои окон сами глушат Escape, когда открыты, и слушают его внутри поповера', async () => {
  const select = await read('components/ui/forms/AppSelect.vue')
  const time = await read('components/ui/forms/AppTimePicker.vue')
  const date = await read('components/ui/forms/AppDatePicker.vue')
  const icons = await read('components/ui/forms/AppIconPicker.vue')

  for (const [name, source] of [['AppSelect', select], ['AppTimePicker', time], ['AppDatePicker', date], ['AppIconPicker', icons]]) {
    assert.match(source, /function handleRootEsc\(event: KeyboardEvent\) \{\s*if \(!/, `${name}: Escape триггера поповера не проверяет открытость — закрытый поповер глушит Escape окна`)
    assert.match(source, /handleRootEsc[\s\S]*?stopPropagation\(\)/, `${name}: открытый поповер не глушит Escape — окно закроется вместе с подслоем`)
  }

  assert.match(select, /@keydown\.esc\.stop\.prevent="closeAndRestoreFocus"/, 'список AppSelect не слушает Escape у фокуса внутри меню')
  for (const [name, source] of [['AppTimePicker', time], ['AppDatePicker', date], ['AppIconPicker', icons]]) {
    assert.match(source, /handleDocumentKeydown|handleKeydown/, `${name}: фокус внутри поповера остался без Escape-обработчика`)
    assert.match(
      source,
      /function handle(?:Document)?Keydown\(event: KeyboardEvent\) \{\s*if \(event\.key (?:=== 'Escape' &&|!== 'Escape' \|\|)/,
      `${name}: Escape поповера не проверяет открытость — поповер глушит страницу и закрывает окно под собой`,
    )
    assert.match(
      source,
      /event\.stopPropagation\(\)\s*\n\s*(open\.value = false|close\(\))/,
      `${name}: Escape внутри открытого поповера не закрывает сам поповер и не глушит путь дальше`,
    )
  }

  assert.match(date, /:aria-expanded="isOpen"/, 'триггер даты не объявляет раскрытое состояние — скринридер не знает, что подслой открыт')
})

test('analytics keeps shared controls and responsive filters without a summary', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  assert.match(panel, /<AppSegmentedControl\s+class="analytics__period"/)
  assert.match(panel, /<AppSegmentedControl\s+class="analytics__filters"/)
  assert.doesNotMatch(panel, /analytics__summary|analytics__metrics/)
  assert.match(panel, /isMobileSheet\.value && activeFilter\.value === 'all'/)
  assert.match(panel, /@include mobile \{[\s\S]*?\.analytics__add \{\s*min-block-size: var\(--touch-target\)/)
})

test('контраст muted и secondary тёмной темы держит WCAG AA на поверхностях', async () => {
  const colors = await read('assets/styles/tokens/_colors.scss')
  const dark = colors.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.ok(dark.length > 0, 'блок :root с токенами тёмной темы потерян')

  const token = (name) => {
    const value = dark.match(new RegExp(`--${name}:\\s*#([0-9a-fA-F]{6})\\b`))?.[1]
    assert.ok(value, `токен --${name} не найден в :root`)
    return `#${value}`
  }

  const linear = (channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  const luminance = (hex) =>
    0.2126 * linear(parseInt(hex.slice(1, 3), 16)) +
    0.7152 * linear(parseInt(hex.slice(3, 5), 16)) +
    0.0722 * linear(parseInt(hex.slice(5, 7), 16))
  const ratio = (a, b) => {
    const one = luminance(a)
    const two = luminance(b)
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
  }

  const muted = token('color-text-muted')
  const secondary = token('color-text-secondary')
  const primary = token('color-text-primary')
  const surfaces = ['color-surface-1', 'color-surface-2', 'color-surface-3'].map((name) => [`--${name}`, token(name)])
  const menuProbe = ['меню', '#232323']

  for (const [name, surface] of [...surfaces, menuProbe]) {
    assert.ok(
      ratio(muted, surface) >= 4.5,
      `--color-text-muted ${muted} на ${name} ${surface} даёт ${ratio(muted, surface).toFixed(2)}, нужно 4.5`,
    )
  }

  for (const [name, surface] of surfaces) {
    assert.ok(
      ratio(secondary, surface) >= 4.5,
      `--color-text-secondary ${secondary} на ${name} ${surface} даёт ${ratio(secondary, surface).toFixed(2)}, нужно 4.5`,
    )
  }

  const deepest = surfaces[2][1]
  assert.ok(
    ratio(muted, deepest) < ratio(secondary, deepest),
    'muted перестал быть тише secondary на --color-surface-3',
  )
  assert.ok(
    ratio(secondary, deepest) < ratio(primary, deepest),
    'secondary перестал быть тише primary на --color-surface-3',
  )
})

test('тост действия — строка-сообщение: три колонки, глиф типа, ghost-кнопка, радиус панели и на мобиле', async () => {
  const toast = await read('components/base/ToastContainer.vue')

  assert.match(toast, /grid-template-columns: auto minmax\(0, 1fr\) auto/, 'сетка строки: глиф auto, текст minmax(0,1fr), действие auto')
  assert.match(toast, /\.toast \{[\s\S]*?gap: var\(--space-3\)/, 'зазор строки — токен --space-3')
  assert.match(toast, /\.toast \{[\s\S]*?padding: var\(--space-2\) var\(--space-3\);/, 'компактный паддинг строки из токенов')
  assert.match(toast, /\.toast \{[\s\S]*?inline-size: 100%/, 'строка тянется на всю ширину столбика')
  assert.match(toast, /\.toast \{[\s\S]*?align-self: stretch/, 'плашки равной ширины с общим левым краем')
  assert.match(toast, /\.toast \{[\s\S]*?min-height: var\(--touch-target\)/, 'зона касания строки — --touch-target')
  assert.doesNotMatch(toast, /width: fit-content/, 'width: fit-content убран — строка не сжимается под постер')
  assert.doesNotMatch(toast, /min-inline-size: 168px/, 'min-inline-size: 168px убран')

  const plateMobile = toast.match(/\.toast \{[\s\S]*?@include mobile \{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
  assert.ok(plateMobile, 'мобильный блок плашки не найден')
  assert.doesNotMatch(plateMobile, /border-radius:/)
  assert.match(toast.match(/\.toast \{([\s\S]*?)@include mobile/)?.[1] ?? '', /border-radius: var\(--radius-lg\)/, 'на мобиле радиус панели --radius-lg')
  assert.doesNotMatch(plateMobile, /border-radius: var\(--radius-full\)/, 'пилюля --radius-full на мобиле запрещена')

  assert.match(toast, /class="toast-type"/, 'глиф типа живёт в .toast-type')
  assert.doesNotMatch(toast, /class="indicator"/, 'старый точечный .indicator заменён глифом типа')
  for (const iconFile of ['check', 'info', 'triangle-alert', 'circle-x']) {
    assert.match(toast, new RegExp(`from 'lucide-vue-next/dist/esm/icons/${iconFile}\\.js'`), 'глифы только из подключённого Lucide')
  }
  assert.match(toast, /:is="typeIcons\[notif\.type\]"/, 'глиф выбирается по типу уведомления')
  for (const pair of ['success: Check', 'info: Info', 'warning: AlertTriangle', 'error: XCircle']) {
    assert.match(toast, new RegExp(pair), `карта типов потеряла ${pair}`)
  }
  assert.match(toast, /\.toast-type \{[\s\S]*?inline-size: var\(--space-5\)[\s\S]*?:deep\(svg\) \{[\s\S]*?inline-size: var\(--space-4\)/)
  assert.doesNotMatch(toast, /toast-ring|toast-progress/)
  for (const [type, color] of [['success', 'success'], ['warning', 'warning'], ['error', 'error'], ['info', 'accent']]) {
    assert.match(toast, new RegExp(String.raw`&\.${type} \.toast-type \{ color: var\(--color-${color}\); \}`))
  }
  assert.match(toast, /<AppButton\s+v-if="notif.action"[\s\S]+?variant="secondary"[\s\S]+?@click\.stop="runAction\(notif\)"/)
  assert.match(toast, /<AppButton\s+class="toast-close"[\s\S]+?variant="ghost"[\s\S]+?aria-label="Закрыть уведомление"/)
  assert.match(toast, /\.toast-action \{[^}]*min-block-size: var\(--touch-target\)/)
  assert.match(toast, /&:not\(\.is-card\) \{[^}]*inline-size: fit-content;/)

  const containerMobile = toast.match(/\.toast-container\.toast-container \{[\s\S]*?@include mobile \{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
  assert.ok(containerMobile, 'мобильный блок контейнера не найден')
  assert.match(
    containerMobile,
    /inset-block-start: var\(\s*--app-main-pad-top,\s*calc\(env\(safe-area-inset-top, 0px\) \+ var\(--space-11\) \+ var\(--space-4\)\)\s*\)/,
    'мобильный отступ под шапку через --app-main-pad-top с fallback для auth/admin',
  )
  assert.match(containerMobile, /inset-inline-start: max\(var\(--space-3\), env\(safe-area-inset-left, 0px\)\)/)
  assert.match(containerMobile, /inset-inline-end: max\(var\(--space-3\), env\(safe-area-inset-right, 0px\)\)/)
  assert.match(containerMobile, /align-items: stretch/, 'столбик плашек растянут по ширине')

  assert.match(toast, /&\.is-card \{[\s\S]*?align-items: start/, 'прогресс Тими .is-card выравнивает глиф по верху')
  assert.match(toast, /&\.is-card \.copy \{ padding-block: var\(--space-1\)/, '.is-card увеличивает отступы для текста')
  assert.match(toast, /&\.is-card \.title \{[\s\S]*?font-size: var\(--text-sm\)/, '.is-card .title остаётся --text-sm')
  assert.match(toast, /\{\{ doneCount\(notif\) \}\} из \{\{ notif\.state\.steps\.length \}\}/, 'счётчик «N из M» сохранён')
  for (const cls of ['steps', 'step', 'foot-status']) {
    assert.match(toast, new RegExp(`class="${cls}"`), `разметка прогресса .${cls} сохранена`)
  }
  assert.match(toast, /new ResizeObserver\(/, 'ResizeObserver-логика .is-card сохранена')
  assert.match(toast, /querySelector\('\.message'\)/, 'наблюдатель висит на .message')
  assert.match(toast, /height > lineHeight \* 1\.5/, 'порог карточки по множителю линии сохранён')

  assert.match(toast, /@include ui-surface-motion\(toast,/, 'переход использует общий миксин с reduced-motion')
  assert.match(toast, /aria-live="polite"/)
  assert.match(toast, /role="status"/)
  assert.match(toast, /@click="removeNotification\(notif\.id\)"/, 'закрытие по клику сохранено')
})

test('контраст ghost-кнопки и глифа типа тоста держит WCAG в обеих темах', async () => {
  const colors = await read('assets/styles/tokens/_colors.scss')
  const themes = {
    dark: colors.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? '',
    light: colors.match(/\.light-theme\s*\{([\s\S]*?)\n\}/)?.[1] ?? '',
  }

  const linear = (channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const luminance = (hex) => {
    const [r, g, b] = channels(hex)
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  }
  const ratio = (a, b) => {
    const one = luminance(a)
    const two = luminance(b)
    return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05)
  }
  const over = (glyph, surface, alpha) => {
    const g = channels(glyph)
    const s = channels(surface)
    return `#${g.map((v, i) => Math.round(alpha * v + (1 - alpha) * s[i]).toString(16).padStart(2, '0')).join('')}`
  }

  for (const [name, block] of Object.entries(themes)) {
    assert.ok(block.length > 0, `блок темы ${name} не найден`)
    const token = (tokenName) => {
      const raw = block.match(new RegExp(`--${tokenName}:\\s*#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\\b`))?.[1]
      assert.ok(raw, `токен --${tokenName} не найден в теме`)
      const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
      return `#${hex}`
    }
    const surface = token('color-surface-1')
    const accent = token('color-accent')
    assert.ok(
      ratio(accent, surface) >= 4.5,
      `ghost-кнопка --color-accent ${accent} на поверхности ${surface} (${name}) даёт ${ratio(accent, surface).toFixed(2)}, нужно 4.5`,
    )
    for (const type of ['color-success', 'color-warning', 'color-error', 'color-accent']) {
      const glyph = token(type)
      const backdrop = over(glyph, surface, 0.14)
      assert.ok(
        ratio(glyph, backdrop) >= 3,
        `глиф ${type} ${glyph} на 14% подложке ${backdrop} (${name}) даёт ${ratio(glyph, backdrop).toFixed(2)}, нужно 3`,
      )
    }
  }
})

test('auth shares a looped Paper shader across widths with a reduced-motion-safe COF fallback', async () => {
  const panel = await read('components/auth/AuthPanel.vue')
  const stage = await read('components/auth/AuthBrandStage.vue')
  const shader = await read('components/auth/cofWaveShader.ts')
  const colors = await read('assets/styles/tokens/_colors.scss')
  assert.match(panel, /<AuthBrandStage class="auth-card__brand"/)
  assert.match(colors, /:root\s*\{[^}]*--auth-brand-surface: var\(--color-on-glow\)/)
  assert.match(colors, /\.light-theme\s*\{[^}]*--auth-brand-surface: var\(--color-text-primary\)/)
  assert.match(stage, /background:\s*var\(--auth-brand-surface\)/)
  assert.match(stage, /v-for="pixel in markPixels"/)
  assert.match(stage, /await import\('@paper-design\/shaders'\)/)
  assert.match(stage, /matchMedia\('\(prefers-reduced-motion: no-preference\)'\)/)
  assert.doesNotMatch(stage, /\.brand-stage__visual\s*\{[^}]*display:\s*none/)
  assert.match(stage, /@webglcontextlost\.capture="disposeWave"/)
  assert.match(stage, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.brand-stage__visual:not\(\.is-live\) \.brand-stage__folds \{\s*animation:/)
  assert.match(stage, /renderer\?\.dispose\(\)/)
  assert.match(stage, /onBeforeUnmount\([\s\S]*?disposeWave\(\)/)
  assert.doesNotMatch(stage, /brand-stage__top|brand-stage__mark|brand-stage__bottom|brand-stage__motion|brandSlogan/)
  assert.match(stage, /\.brand-stage__visual \{\s*position: absolute;\s*inset: 0;/)
  assert.match(shader, /float energy = 0\.12 \+ fold/)
  assert.match(shader, /6\.2831853 \* fract\(u_time \/ 15\.0\)/)
  assert.match(shader, /float mark = cof\(id \+ 0\.5\) \* reveal;/)
  assert.match(stage, /@pointermove="moveRipple" @pointerleave="leaveRipple"/)
  assert.match(stage, /event\.pointerType !== 'mouse'/)
  assert.match(stage, /cancelAnimationFrame\(rippleFrame\)/)
  assert.match(shader, /float nearPointer = u_ripple\.z \* \(1\.0 - smoothstep/)
  assert.match(shader, /length\(vec2\(alongWave \* 0\.68, acrossWave \* 1\.65\)\)/)
  assert.match(shader, /cos\(acrossWave \* 42\.0 \+ alongWave \* 7\.0 - phase \* 5\.0\)/)
  assert.match(shader, /const float halfSize = 0\.35;/)
  assert.doesNotMatch(shader, /cellSeed|halfSize = mix/)
  assert.match(shader, /float on = smoothstep\(threshold - 0\.095, threshold \+ 0\.095/)
  assert.match(shader, /float radius = halfSize \* 0\.78/)
  assert.match(shader, /smoothstep\(-edgeSoftness, edgeSoftness, pixelDistance\)/)
})

test('guest entry screens use graphite without overwriting the workspace accent', async () => {
  const app = await read('app.vue')
  const store = await read('stores/settings.store.ts')
  assert.match(app, /route\.path === '\/app' \|\| route\.path === '\/profile'/)
  assert.match(app, /\(authStore\.isAuthenticated \|\| accessStore\.isDemo\),\s*settingsStore\.setWorkspaceAccentEnabled,\s*\{ immediate: true, flush: 'sync' \}/)
  assert.match(store, /let workspaceAccentEnabled = false/)
  assert.match(store, /workspaceAccentEnabled \? color : ACCENT_COLORS\[0\]\.value/)
  assert.match(store, /workspaceAccentEnabled = enabled\s+applyAccentColor\(accentColor\.value\)/)
  const shared = await read('assets/styles/global.scss')
  assert.match(shared, /\.ui-brand-accent\s*\{[^}]*--color-accent: var\(--color-accent-brand\)/)
  assert.match(shared, /\.ui-brand-accent\s*\{[^}]*--focus-ring-color: var\(--color-accent\)/)
  for (const route of ['layouts/auth.vue', 'pages/index.vue', 'components/guided/BoardStart.vue',
    'components/guided/GoalPlanner.vue', 'components/guided/GuidedTourOverlay.vue']) {
    assert.match(await read(route), /class="[^"]*\bui-brand-accent\b[^"]*"/)
  }
})

test('the auth account switch stays an inline link without a hover tile', async () => {
  const panel = await read('components/auth/AuthPanel.vue')
  assert.match(panel, /grid-template-columns: minmax\(0, 65fr\) minmax\(0, 35fr\)/)
  assert.match(panel, /@media \(900px < width < 1200px\)[\s\S]*?grid-template-columns: minmax\(0, 60fr\) minmax\(0, 40fr\)/)
  const block = panel.match(/\n\.switch-mode \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(block, /\.switch-mode__link\s*\{\s*display: inline;/)
  const styles = await read('assets/styles/mixins.scss')
  const sharedLink = styles.match(/@mixin inline-link\([^\n]*\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(block, /@include inline-link;/)
  assert.match(sharedLink, /background: transparent;/)
  assert.doesNotMatch(sharedLink, /&:hover\s*\{[^}]*background/)
  assert.match(sharedLink, /&:focus-visible\s*\{[^}]*outline:/)
  assert.match(block, /@media \(pointer: coarse\)\s*\{[^}]*min-block-size: var\(--touch-target\)/)
})

test('the shared control refresh keeps labels, native form semantics and keyboard selection', async () => {
  const button = await read('components/ui/primitives/AppButton.vue')
  const checkbox = await read('components/ui/primitives/AppCheckbox.vue')
  const select = await read('components/ui/forms/AppSelect.vue')
  const input = await read('components/ui/primitives/AppInput.vue')

  assert.match(button, /:aria-busy="loading \|\| undefined"/)
  assert.match(button, /:href="isDisabled \? undefined : href"/)
  assert.doesNotMatch(button, /is-loading-text/)
  assert.match(checkbox, /type="checkbox"/)
  assert.match(checkbox, /:indeterminate\.prop="indeterminate"/)
  assert.match(select, /role="listbox"/)
  assert.match(select, /@keydown\.down\.prevent="moveHighlight\(1\)"/)
  for (const component of [input, select]) assert.match(component, /@include input-shell;/)
})

test('auth labels password recovery, avoids duplicating validation and keeps support below the footer spacer', async () => {
  const panel = await read('components/auth/AuthPanel.vue')
  assert.match(panel, /<div class="auth-form__cta">[\s\S]+?<AppButton type="submit"[\s\S]+?class="inline-action forgot" @click="openResetMode">\s+Забыли пароль\?/)
  assert.match(panel, /to="\/terms"[^>]+>Условия использования<\/NuxtLink>/)
  assert.match(panel, /to="\/privacy"[^>]+>Политику конфиденциальности<\/NuxtLink>/)
  assert.doesNotMatch(panel, /Проверьте поля формы|Как мы обрабатываем данные/)
  assert.match(panel, /<ThemeToggleButton class="auth-theme-toggle"\s*\/>/)
  assert.match(panel, /\.auth-theme-toggle \{\s*position: absolute;/)
  assert.match(panel, /&::after \{ order: 1; \}/)
  assert.match(panel, /\.auth-footer \{\s*order: 2;/)
  assert.match(panel, /\.legal-links \{[\s\S]+?a \{[^}]*@include inline-link\(/)
  assert.match(panel, /\.oauth-consent \{[\s\S]+?:deep\(a\) \{\s*@include inline-link;/)
})

test('text inputs and selects show focus using the field border, not an outer shadow', async () => {
  const styles = await read('assets/styles/mixins.scss')
  const input = await read('components/ui/primitives/AppInput.vue')
  const select = await read('components/ui/forms/AppSelect.vue')
  assert.match(styles, /@mixin input-focus[\s\S]*?border-color: \$color;\s*outline: none;[\s\S]*?forced-colors: active/)
  for (const component of [input, select]) {
    assert.match(component, /@include input-focus;/)
    assert.match(component, /@include input-focus\(var\(--focus-ring-color-error\)\);/)
    assert.doesNotMatch(component, /@include focus-ring(\s*;|\()/)
  }
})

test('desktop Timi dock keeps the board blur, including with focus in the input', async () => {
  const hub = await read('components/ai/TimiHub.vue')
  const desktop = hub.split('@include desktop {').at(-1)
  assert.match(desktop, /\.timi-hub \{[\s\S]*?@include ui-clear-glass\(var\(--board-toolbar-surface\)\)/)
  const toolbar = await read('components/branch/BoardControls.vue')
  assert.match(toolbar, /\.board-controls-drawer \{[^}]*@include ui-clear-glass/)
  const docked = desktop.slice(desktop.indexOf('.timi-hub.is-docked {'), desktop.indexOf('.timi-hub.is-attached {'))
  assert.ok(docked.startsWith('.timi-hub.is-docked {'))
  assert.doesNotMatch(docked, /backdrop-filter:\s*none|&:focus-within\s*\{\s*background/)
})

test('the board reuses shared toolbar buttons, node cards, and menu styles', async () => {
  const toolbar = await read('components/branch/BoardControls.vue')
  const tabs = await read('components/branch/BoardTabs.vue')
  const menu = await read('components/branch/BoardContextMenu.vue')
  const branch = await read('components/branch/BranchNode.vue')
  const stage = await read('components/branch/MilestoneNode.vue')
  const card = await read('components/branch/BoardNodeCard.vue')
  for (const source of [toolbar, tabs]) assert.match(source, /<AppButton variant="ghost" icon-only/)
  assert.match(card, /<GlassCard /)
  assert.match(card, /:aria-expanded="expanded"/)
  assert.match(card, /@click\.stop="emit\('toggle-details'\)"/)
  for (const source of [toolbar, tabs, menu]) {
    assert.match(source, /@include board-menu-surface/)
    assert.match(source, /@include board-menu-action/)
  }
  for (const source of [branch, stage]) {
    assert.match(source, /<BoardNodeCard /)
    assert.match(source, /<Handle /)
    assert.match(source, /:expanded="isExpanded"/)
    assert.match(source, /@toggle-details="togglePinned"/)
    assert.doesNotMatch(source, /@mouseenter|@mouseleave|hovered\.value/)
  }
})

test('workflow nodes share a solid shell, progress and an in-card details section', async () => {
  const card = await read('components/branch/BoardNodeCard.vue')
  const board = await read('components/branch/BranchFlow.vue')
  assert.match(card, /<header class="node-header">[\s\S]+?class="node-marker"/)
  assert.doesNotMatch(card, /kindLabel|node-kind/)
  assert.match(card, /@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]+?\.board-node-card:hover \.node-edit,\s*\.node-edit-slot:focus-within \.node-edit/)
  assert.match(card, /<progress v-if="progressTotal"[\s\S]+?:value="progressDone" :max="progressTotal"/)
  assert.match(card, /<\/footer>\s*<slot name="details" \/>\s*<slot name="content" \/>\s*<\/div>/)
  assert.match(card, /--node-radius: var\(--radius-md\)/)
  assert.match(card, /border: var\(--ui-border\);\s*border-radius: var\(--node-radius\)/)
  assert.match(card, /&\.selected \{\s*border-color: color-mix\(in srgb, var\(--color-text-secondary\)/)
  assert.doesNotMatch(card, /&\.selected \{[^}]*background/)
  assert.match(card, /\.node-foot--inset \{\s*@include board-node-inset;/)
  assert.doesNotMatch(board, /\.vue-flow__node[^\n]*\.branch-node\)\s*\{[^}]*border-style:\s*dashed/)
  for (const name of ['BranchNode', 'MilestoneNode']) {
    const node = await read('components/branch/' + name + '.vue')
    assert.match(node, /:progress-done="completedIndicatorTasks"/)
    if (name === 'BranchNode') assert.match(node, /class="detail-label">Описание<\/h5>/)
    else assert.doesNotMatch(node, /AppNoteContent|class="detail-label"/)
    assert.doesNotMatch(node, /kind-label/)
    assert.doesNotMatch(node, /\.node-details \{[^}]*position: absolute/)
    assert.doesNotMatch(node, /progress-dashes|border-style:\s*dashed/)
  }
})

test('shared panels, cards and the Timi actions use readable frosted surfaces', async () => {
  const tokens = await read('assets/styles/tokens/_colors.scss')
  const mixins = await read('assets/styles/mixins.scss')
  const wheel = await read('components/branch/BoardTimiWheel.vue')
  const toast = await read('components/base/ToastContainer.vue')
  assert.match(tokens, /--ui-matte-filter: var\(--glass-filter\)/)
  assert.match(mixins, /@mixin ui-matte-surface[\s\S]+?background-color: \$surface;\s*@supports[\s\S]+?backdrop-filter: var\(--ui-matte-filter\)/)
  assert.match(mixins, /@media \(prefers-reduced-transparency: reduce\) \{\s*background-color: \$surface;/)
  for (const name of ['surface-panel', 'card-surface-surface', 'board-chrome-surface', 'frosted']) {
    assert.match(mixins, new RegExp(String.raw`@mixin ${name} \{[^}]*@include ui-matte-surface`))
  }
  assert.match(wheel, /--fan-step: var\(--space-2\)/)
  assert.match(wheel, /\.node-wheel \.node-wheel__trigger,\s*\.node-wheel \.node-wheel__action \{\s*@include ui-matte-surface;/)
  assert.match(wheel, /&:hover:not\(:disabled\):not\(\[data-disabled\]\) \{\s*@include ui-matte-surface\(var\(--color-surface-2\)\)/)
  assert.match(toast, /@include ui-matte-surface\(var\(--color-surface-2\)\)/)
})

test('compiled board, notification and dialog shells paint the same tinted backdrop as the header', async () => {
  const { compileString } = await import('sass')
  const { parse } = await import('postcss')
  const paths = [
    ['components/base/TheHeader.vue', '.header__panel'],
    ['components/base/TheNavbar.vue', '.nav-island'],
    ['components/base/GlassCard.vue', '.variant-surface'],
    ['components/branch/BoardControls.vue', '.board-controls-surface', '.board-controls-drawer'],
    ['components/branch/BoardTabs.vue', '.board-tabs-surface'],
    ['components/base/ToastContainer.vue', '.toast'],
    ['components/base/header/NotificationCenter.vue', '.notification-panel'],
    ['components/ui/overlays/AppModal.vue', '.app-modal'],
    ['components/ai/TimiPanel.vue', '.timi-panel'],
    ['components/ai/TimiHub.vue', '.timi-hub'],
  ]
  const mixins = await read('assets/styles/mixins.scss')
  for (const [path, ...selectors] of paths) {
    const source = (await read(path)).match(/<style scoped lang="scss">([\s\S]*?)<\/style>/)?.[1]
    assert.ok(source, path)
    const css = parse(compileString(mixins + '\n' + source).css)
    for (const selector of selectors) {
      const props = new Map()
      css.walkRules(selector, (rule) => {
        if (rule.parent.type !== 'atrule' || rule.parent.name !== 'supports') return
        rule.walkDecls((decl) => { props.set(decl.prop, decl.value) })
      })
      assert.equal(props.get('backdrop-filter'), 'var(--ui-matte-filter)', selector)
      if (['.header__panel', '.board-controls-drawer', '.timi-hub', '.timi-panel'].includes(selector)) {
        assert.equal(props.get('background-color'), 'transparent', selector)
      } else {
        assert.match(props.get('background-color') ?? '', /var\(--ui-matte-opacity\), transparent\)/, selector)
      }
    }
  }
})

test('expanded stages show one task list after the counter, while branch marks are square', async () => {
  const stage = await read('components/branch/MilestoneNode.vue')
  const branch = await read('components/branch/BranchNode.vue')
  const card = await read('components/branch/BoardNodeCard.vue')
  assert.match(stage, /#footer>[\s\S]+?completedIndicatorTasks[\s\S]+?#details>[\s\S]+?<ul v-if="stageTasks.length" class="task-list"/)
  assert.equal((stage.match(/<ul\b/g) ?? []).length, 1)
  assert.match(stage, /stageTasks = computed\(\(\) => \[\.\.\.horizonTasks\.value, \.\.\.linkedHabits\.value\]\)/)
  assert.match(branch, /marker-shape="square"/)
  assert.doesNotMatch(stage, /marker-shape="square"/)
  assert.match(card, /markerShape: 'circle'/)
  assert.match(card, /\.node-marker\.is-square \{ border-radius: calc\(var\(--space-1\) \/ 2\); \}/)
})

test('board task rows match the counter and truncated titles keep a hover hint', async () => {
  const card = await read('components/branch/BoardNodeCard.vue')
  const mixins = await read('assets/styles/mixins.scss')
  assert.match(card, /<h4 ref="titleEl" class="node-title" :title="titleHint"/)
  assert.match(card, /title\.scrollWidth > title\.clientWidth \? props\.titleText : undefined/)
  assert.match(card, /\.node-title \{\s*@include text-ellipsis;[^}]*font-size: var\(--text-sm\);/)
  assert.doesNotMatch(card, /line-clamp:\s*2/)
  assert.match(mixins, /@mixin board-node-inset[\s\S]+?border: var\(--ui-border\);[\s\S]+?ui-matte-inset;/)
  for (const name of ['BranchNode', 'MilestoneNode']) {
    const node = await read('components/branch/' + name + '.vue')
    assert.match(node, /:title-text=/)
    if (name === 'BranchNode') assert.match(node, /\.task-row \{[^}]*@include board-node-inset\(var\(--space-1\) var\(--space-2\)\)/)
    else {
      assert.match(node, /plain-summary/)
      assert.match(node, /\.task-row \{[^}]*@include board-task-strip;/)
      assert.doesNotMatch(node, /@include board-node-inset/)
    }
  }
})

test('landing board stages show tasks inside the card only after opening', async () => {
  const landing = await read('pages/index.vue')
  assert.match(landing, /data-flow-card="stage"[\s\S]+?class="fnode__count"[\s\S]+?<ul v-if="flowPinned\[stage.id\]" class="fnode__tasks"/)
  assert.doesNotMatch(landing, /stage\.description/)
})

test('board links retain the hit path and endpoints above a separate decorative outline', async () => {
  const edge = await read('components/branch/BoardBezierEdge.vue')
  assert.match(edge, /<path class="board-rope-outline" :d="path" aria-hidden="true"/)
  assert.match(edge, /<BaseEdge[\s\S]+?:interaction-width="interactionWidth"/)
  assert.match(edge, /\.board-rope-outline \{[^}]*pointer-events: none;/)
  assert.match(edge, /distance \* 0\.42/)
  assert.match(edge, /hasReverse \? Math\.min\(18, Math\.max\(8, distance \* 0\.075\)\)/)
})

test('node wheel keeps labels accessible without showing tooltips on hover', async () => {
  const wheel = await read('components/branch/BoardTimiWheel.vue')
  assert.match(wheel, /:aria-label="action.label"/)
  assert.match(wheel, /:aria-label="label"/)
  assert.doesNotMatch(wheel, /data-tooltip|:title=/)
  assert.match(wheel, /--context-action-size: var\(--space-7\)/)
  assert.match(wheel, /const open = ref\(false\)/)
  assert.match(wheel, /@click="toggleActions"/)
  assert.match(wheel, /props\.actions\.slice\(0, 3\)/)
  assert.match(wheel, /v-if="open" :id="actionsId" class="node-wheel__actions"/)
  assert.match(wheel, /inset-inline-start: calc\(100% - var\(--corner-x\)\);\s*inset-block-start: calc\(var\(--corner-nudge\) - var\(--context-trigger-size\) \/ 2\)/)
  assert.match(wheel, /onClickOutside\(wheel, \(\) => \{ open\.value = false \}\)/)
  assert.match(wheel, /--fan-step\) \* var\(--fan-x\) \* var\(--fan-side\)/)
  assert.match(wheel, /data-slot='0'\] \{ --fan-x: -2; --fan-y: -4;/)
  assert.match(wheel, /data-count='2'\][^\n]+data-slot='1'\]\s*\{\s*--fan-x: 4;\s*--fan-y: 2;/)
  assert.match(wheel, /@media \(pointer: coarse\) \{[^}]*--context-action-size: var\(--touch-target\)/)
})

test('board wheel actions run outside the canvas hit layer before the menu closes', async () => {
  const wheel = await read('components/branch/BoardTimiWheel.vue')
  const stage = await read('components/branch/MilestoneNode.vue')
  assert.match(wheel, /ref="anchor"[\s\S]+?<Teleport to="body">[\s\S]+?ref="wheel"/)
  assert.match(wheel, /@click\.stop="select\(action\.id\)"/)
  assert.match(wheel, /function select[\s\S]+?emit\('action', id, opener\)\s*open\.value = false/)
  assert.match(wheel, /\.node-wheel \{[^}]*position: fixed;/)
  const fanButton = wheel.match(/\.node-wheel \.node-wheel__action \{\s*\/\*[\s\S]+?&\[data-slot=/)?.[0]
  assert.ok(fanButton, 'action must have wheel-scoped positioning')
  assert.match(fanButton, /position: absolute;[\s\S]+inset:\s*calc\(var\(--fan-step\) \* var\(--fan-y\)\)/)
  assert.doesNotMatch(fanButton, /transform:\s*translate\(/, 'press scaling must not move the button to the orb')
  assert.match(stage, /const \{ askAboutCard, continueCardPlan, status \} = useTimi\(\)/)
  assert.doesNotMatch(stage, /useTimi\(\)\.askAboutCard/)
})

test('each interactive orb uses the same burst without triggering other avatars', async () => {
  const avatar = await read('components/ai/TimiAvatar.vue')
  const composer = await read('components/ai/TimiPanel.vue')
  const wheel = await read('components/branch/BoardTimiWheel.vue')
  assert.match(avatar, /const activation = ref\(0\)/)
  assert.match(avatar, /defineExpose\(\{ playBurst \}\)/)
  assert.match(avatar, /activated && !props\.thinking[\s\S]+?introBurst\.value = true/)
  assert.match(composer, /<TimiAvatar ref="composerOrb"/)
  assert.match(composer, /function submit[\s\S]+?composerOrb\.value\?\.playBurst\(\)/)
  assert.match(wheel, /<TimiAvatar ref="orb"/)
  assert.match(wheel, /function toggleActions\(\) \{\s*orb\.value\?\.playBurst\(\)\s*open\.value = !open\.value/)
  for (const source of [avatar, composer, wheel]) assert.doesNotMatch(source, /useTimiOrbPulse/)
})

test('Timi uses the standard border and only spins where requested', async () => {
  const hub = await read('components/ai/TimiHub.vue')
  const avatar = await read('components/ai/TimiAvatar.vue')
  const toolbarSource = await read('components/branch/BoardControls.vue')
  const desktop = hub.split("@include desktop {").at(-1)
  assert.match(desktop, /\.timi-hub \{[\s\S]*?border: var\(--ui-border\)/)
  assert.doesNotMatch(desktop, /conic-gradient/)
  assert.match(toolbarSource, /\.board-controls-drawer \{\s*@include ui-clear-glass\(var\(--board-toolbar-surface\)\);/)
  assert.match(toolbarSource, /class="board-controls-extra"[\s\S]*?:inert="!extraOpen"/)
  assert.match(avatar, /spin && settings\.animationsEnabled/)
  assert.match(avatar, /ref="twist" class="timi-avatar__twist"/)
  assert.match(avatar, /\.timi-avatar__pattern,\s*\.timi-avatar__twist \{\s*transform-box: view-box;\s*transform-origin: 50% 50%;/)
  assert.match(avatar, /props\.thinking \? Infinity : 1/)
  assert.match(avatar, /spinner\.animate\(/)
  assert.match(avatar, /rotate\(620\), offset: 0\.39/)
  assert.match(avatar, /rotate\(720\), offset: 0\.88/)
  assert.match(avatar, /timiDriftPoint\(dot, index, phase\)/)
  assert.match(avatar, /resetMotion\(\)[\s\S]*?duration: 520/)
  assert.match(avatar, /prefers-reduced-motion: no-preference[\s\S]*?animation: timi-avatar-orbit 12s linear infinite/)
})

test('the Timi wheel appears only on one selected node without an inline offer button', async () => {
  const flow = await read('components/branch/BranchFlow.vue')
  const wheel = await read('components/branch/BoardTimiWheel.vue')
  const stage = await read('components/branch/MilestoneNode.vue')
  const branch = await read('components/branch/BranchNode.vue')
  assert.match(flow, /!isMobile\.value && !cameraRunning\.value && selectedNodeIds\.value\.length === 1 && isNodeSelected\(nodeId\)/)
  assert.equal((flow.match(/:show-wheel="showNodeWheel\(nodeProps\.id\)"/g) ?? []).length, 2)
  assert.doesNotMatch(stage, /suggest-next/)
  assert.match(stage, /<BoardTimiWheel v-if="showWheel && !ghost"/)
  assert.match(stage, /continueCardPlan\(card\)/)
  assert.match(branch, /continueCardPlan\(card\)/)
  assert.match(stage, /askAboutCard\(card, opener\)/)
  assert.match(branch, /askAboutCard\(card, opener\)/)
  assert.doesNotMatch(stage, /emit\(["'](?:propose|add-stage)["']/)
  assert.doesNotMatch(branch, /emit\(["']add-stage["']/)
  assert.doesNotMatch(flow, /@(?:propose|add-stage)=/)
  assert.match(wheel, /:aria-expanded="open"/)
  assert.match(wheel, /@keydown\.esc\.stop="close"/)
  assert.match(wheel, /<Transition name="node-wheel-list" :css="motionAllowed">/)
  assert.match(wheel, /props\.working \|\| thinking\.value/)
})

test('desktop Timi unfolds from the toolbar without collapsing the search field', async () => {
  const toolbar = await read('components/branch/BoardControls.vue')
  const hub = await read('components/ai/TimiHub.vue')
  const panel = await read('components/ai/TimiPanel.vue')
  const avatar = await read('components/ai/TimiAvatar.vue')
  assert.match(toolbar, /<div v-if="agentExpanded && !isMobile" class="board-controls-drawer">[\s\S]*?<TimiAccessGate mode="dock"/)
  assert.match(toolbar, /<AppSearch\s+class="board-search"/)
  assert.match(toolbar, /\.board-controls \{\s*position: relative;\s*display: flex;\s*flex: 1 1 auto;/)
  assert.match(toolbar, /\.board-search \{[^}]*flex: 1 1 auto;/)
  assert.doesNotMatch(toolbar, /searchExpanded|searchTrigger/)
  assert.match(toolbar, /min-inline-size: min\(calc\(26rem \+ var\(--space-6\)\), calc\(100dvw/)
  assert.match(toolbar, /inline-size var\(--duration-normal\) var\(--ease-emphasized\)/)
  assert.match(toolbar, /inline-size: var\(--toolbar-open-width\)/)
  assert.match(toolbar, /grid-template-rows: minmax\(0, 1fr\)/)
  assert.match(hub, /:disabled="isMobile \|\| props\.attachedDock"/)
  assert.match(toolbar, /\.board-controls-drawer \{[\s\S]*?position: absolute;[\s\S]*?inset-block-end: calc\(100% - var\(--space-1\)\);[\s\S]*?inset-inline-start: 50%;[\s\S]*?inline-size: min\(26rem,[\s\S]*?border-block-end: 0;/)
  assert.match(toolbar, /@enter="enterDrawer" @leave="leaveDrawer"/)
  assert.match(toolbar, /:inert="drawerEngaged"/)
  assert.match(toolbar, /\.board-controls-agent \{[\s\S]*?position: absolute;[\s\S]*?inset-inline-start: calc\(100% \+ var\(--island-gap\)\)/)
  assert.doesNotMatch(toolbar, /\.is-agent-open[^\n]*\{[^}]*min-inline-size/)
  assert.match(toolbar, /\.board-controls-drawer \{[\s\S]*?translate: -50% 0/)
  assert.match(toolbar, /getClosedButtonBox\(\): TimiDockBox \| null \{\s*return agentButton\(\)\?\.getBoundingClientRect\(\)/)
  assert.match(toolbar, /timiDockOrigin\(small, element.getBoundingClientRect\(\)\)/)
  assert.match(hub, /emit\('close'\)/)
  assert.match(panel, /variant="primary" icon-only[\s\S]*?aria-label="Отправить"/)
  assert.match(avatar, /animation: timi-dot-size 3\.8s/)
  assert.match(avatar, /class="timi-avatar__particle"/)
})

test('the existing profile groups identity and uses native form actions', async () => {
  const page = await read('pages/profile.vue')
  const profile = await read('components/profile/ProfilePanel.vue')
  assert.ok(page.includes("<ProfilePanel />"))
  assert.match(profile, /<GlassCard as="article" variant="surface" class="tile tile--identity"/)
  assert.match(profile, /<form v-else id="profile-form"[^>]+@submit.prevent="saveProfile"/)
  assert.match(profile, /type="submit" form="profile-form"/)
  assert.doesNotMatch(profile, /tile--activity|tile--access|tile--account|showAllBadges/)
  assert.match(profile, /class="heatmap" role="img"/)
  assert.match(profile, /v-for="badge in primaryBadges"/)
  const settings = await read('components/settings/SettingsPanel.vue')
  assert.match(settings, /@click="removeAccountProfile"/)
  assert.match(settings, /await confirm\([\s\S]+?await authStore\.deleteAccount\(expectedId\)/)
})

test('mobile profile centers the identity and gives all widgets one shared surface', async () => {
  const { compileString } = await import('sass')
  const { parse } = await import('postcss')
  const profile = await read('components/profile/ProfilePanel.vue')
  const mixins = await read('assets/styles/mixins.scss')
  const css = profile.match(/<style scoped lang="scss">([\s\S]*)<\/style>/)?.[1] ?? ''
  const root = parse(compileString(mixins + '\n' + css).css)
  const desktop = new Map()
  const mobile = new Map()
  root.walkRules('.profile-widgets', (rule) => {
    const data = rule.parent.type === 'atrule' && rule.parent.name === 'media'
      && rule.parent.params.includes('767px') ? mobile : rule.parent.type === 'root' ? desktop : null
    if (data) rule.walkDecls((decl) => data.set(decl.prop, decl.value))
  })
  assert.equal(desktop.get('display'), 'contents')
  assert.equal(mobile.get('display'), 'flex')
  assert.equal(mobile.get('border-radius'), 'var(--radius-xl)')
  const mobileRules = new Map()
  root.walkRules((rule) => {
    if (rule.parent.type !== 'atrule' || rule.parent.name !== 'media' || !rule.parent.params.includes('767px')) return
    const declarations = mobileRules.get(rule.selector) ?? new Map()
    rule.walkDecls((decl) => declarations.set(decl.prop, decl.value))
    mobileRules.set(rule.selector, declarations)
  })
  assert.equal(mobileRules.get('.identity-photo')?.get('align-self'), 'center')
  assert.equal(mobileRules.get('.tile--identity:not(.is-editing) [data-profile-edit]')?.get('inline-size'), '100%')
  assert.equal(mobileRules.get('.badge-grid')?.get('grid-template-columns'), 'repeat(auto-fit, minmax(min(100%, 8rem), 1fr))')
  assert.equal(mobileRules.get('.badge__copy strong')?.get('white-space'), 'normal')
  assert.equal(mobileRules.get('.tile-head')?.get('flex-wrap'), 'wrap')
  assert.match(profile, /class="mobile-profile-intro">\s*<h1>\{\{ displayName \}\}<\/h1>/)
  assert.match(profile, /class="profile-widgets"[\s\S]+?tile--heatmap[\s\S]+?tile--badges/)
})

test('achievement tiles reuse status badges and limit decorative motion', async () => {
  const profile = await read('components/profile/ProfilePanel.vue')
  assert.match(profile, /v-for="badge in primaryBadges"/)
  assert.match(profile, /<AppBadge class="badge__status"/)
  assert.doesNotMatch(profile, /:title="badge\.title"/)
  assert.match(profile, /heatSizePx\.value = Math\.max\(0, available\)/)
  assert.match(profile, /\.heat-cell\[data-level='4'\],\s*\.heatmap-legend i\[data-level='4'\] \{\s*background: var\(--color-accent\)/)
  assert.match(profile, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.badge__medal/)
  assert.match(profile, /@media \(prefers-reduced-motion: reduce\) \{\s*&:active/)
  assert.match(profile, /animation: achievement-fill var\(--transition-surface-in\)/)
})

test('stretch achievements use existing counters and keep unfinished tiles readable', async () => {
  const profile = await read('components/profile/ProfilePanel.vue')
  for (const [name, counter, target] of [
    ['lvl15', 'userStore.level', 15], ['tasks250', 'userStore.completedTasksCount', 250],
    ['tasks500', 'userStore.completedTasksCount', 500], ['streak14', 'activityStreak.value', 14],
    ['stages25', 'completedMilestones.value', 25], ['activeDays30', 'activeDaysCount.value', 30],
    ['stages10', 'completedMilestones.value', 10], ['branches10', 'branchCount.value', 10],
    ['league10000', 'userStore.leaguePoints', 10000], ['habits7', 'habitCount.value', 7],
  ]) {
    const row = profile.split('\n').find(line => line.includes("makeBadge('" + name + "'"))
    assert.ok(row?.includes(counter + ', ' + target + ','))
  }
  assert.match(profile, /badge\.earned \? 'is-earned' : 'is-in-progress'/)
  assert.match(profile, /\.is-in-progress & \{[^}]*color: var\(--color-text-muted\)/)
})

test('landing keeps its section order and gives Timi a local motion lifecycle', async () => {
  const page = await read('pages/index.vue')
  const timi = await read('components/base/LandingTimiIntro.vue')
  assert.match(page, /id="showcase"[\s\S]+?<LandingTimiIntro\s*\/>[\s\S]+?id="collab"[\s\S]+?id="cross-device"/)
  assert.doesNotMatch(timi, /navigateTo|localStorage|sessionStorage|\/api\/ai\/act/)
  assert.match(timi, /\/api\/ai\/landing/)
  assert.match(page, /matchMediaController.add\('\(prefers-reduced-motion: no-preference\)', registerTailReveals\)/)
  assert.match(page, /if \(!root\.isConnected\) return\s+layoutFlowWire\(\)/)
  assert.match(timi, /const count = 540/)
  assert.match(timi, /useIntersectionObserver\(section,/)
  assert.match(timi, /documentVisibility\.value === 'visible'/)
  assert.match(timi, /gsap\.timeline\(\{ paused: true, repeat: -1, onUpdate: paint \}\)/)
  assert.match(timi, /timeline\.kill\(\)/)
  assert.match(timi, /const hoverStates = \['magnet', 'vortex', 'lens', 'shards', 'current'\]/)
  assert.match(timi, /hoverSequence\.kill\(\)/)
  assert.match(timi, /gsap\.killTweensOf\(pointer\)/)
  assert.match(timi, /host\.addEventListener\('pointerleave', leavePointer\)/)
  assert.doesNotMatch(timi, /timi-intro__motion|Приостановить анимацию Тими/)
  assert.doesNotMatch(timi, /\.timi-intro__shell \{[^}]*background:/)
  assert.match(timi, /<form[^>]+@submit\.prevent="submitPreview"/)
  assert.match(timi, /composerOrb\.value\?\.playBurst\(\)[\s\S]*?pulsePreview\?\.\(\)/)
  assert.match(timi, /impact\.mode = nextBurst\+\+ % 3/)
  assert.match(timi, /host\.addEventListener\('pointerenter', movePointer\)/)
  assert.match(timi, /if \(run\) \{\s*redraw\(\)\s*beginHover\(\)/)
  assert.match(timi, /petals: 1[\s\S]*waist: 0\.96[\s\S]*bands: 1[\s\S]*mist: 0\.9/)
  assert.match(timi, /useTimeoutFn\([^\n]+3000/)
  assert.match(timi, /<Icon :icon="smile"/)
  assert.match(timi, /--reply-x/)
  assert.doesNotMatch(timi, /timi-intro__questions|Попробовать Тими/)
})
