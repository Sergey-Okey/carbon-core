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
  assert.match(segmented, /:tabindex="modelValue === option\.value \? 0 : -1"/)
  assert.match(segmented, /ArrowRight.*ArrowLeft|ArrowLeft.*ArrowRight/)
  assert.match(colorPicker, /role="radiogroup"/)
  assert.match(colorPicker, /:aria-label="label"/)
  assert.match(tooltip, /visible === text/)
})

test('analytics widgets expose img roles and panel labeling', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  const radar = await read('components/analytics/widgets/AnalyticsRadarChart.vue')
  const heatmap = await read('components/analytics/widgets/AnalyticsHeatmap.vue')
  const hourBars = await read('components/analytics/widgets/AnalyticsHourBarChart.vue')
  const line = await read('components/analytics/widgets/AnalyticsLineChart.vue')

  assert.match(panel, /aria-label="Аналитика"/)
  for (const source of [radar, heatmap, hourBars, line]) {
    assert.match(source, /role="img"/)
    assert.match(source, /aria-label/)
  }
})

test('меню виджетов выпадает поверх сетки: glass до position, слой из токена, без role="menu"', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')
  const block = panel.match(/\n\.analytics__menu \{([\s\S]*?)\n\}/)
  assert.ok(block, '.analytics__menu must keep its own rule')

  const body = block[1]
  const glassAt = body.indexOf('@include glass')
  const absoluteAt = body.indexOf('position: absolute')
  assert.ok(glassAt >= 0, '.analytics__menu must call @include glass')
  assert.ok(absoluteAt >= 0, '.analytics__menu must declare position: absolute')
  assert.ok(
    glassAt < absoluteAt,
    '@include glass sets position: relative, so it must be declared before position: absolute'
  )
  assert.match(body, /z-index:\s*var\(--z-dropdown\)/, 'menu layer must come from the z-index token')
  assert.doesNotMatch(panel, /role="menu"/)
  assert.doesNotMatch(panel, /role="menuitem"/)
  assert.doesNotMatch(panel, /aria-haspopup="menu"/)
  assert.match(panel, /:aria-expanded="menuOpen"/)
})

test('nested radius tokens and mixins stay concentric', async () => {
  const radius = await read('assets/styles/tokens/_radius.scss')
  const mixins = await read('assets/styles/mixins.scss')

  assert.match(radius, /--radius-nested:\s*max\(0px,\s*calc\(var\(--nest-radius\) - var\(--nest-pad\)\)\)/)
  assert.match(mixins, /@mixin nest-shell/)
  assert.match(mixins, /@mixin nest-item/)
  assert.match(mixins, /@mixin island-shell/)
  assert.match(mixins, /@mixin island-control/)
  assert.match(
    mixins,
    /@mixin nest-shell\([\s\S]*?--radius-nested:\s*max\(0px,\s*calc\(var\(--nest-radius\) - var\(--nest-pad\)\)\)/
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

test('board nodes keep equal padding via shared --node-pad', async () => {
  const branch = await read('components/branch/BranchNode.vue')
  const milestone = await read('components/branch/MilestoneNode.vue')

  for (const source of [branch, milestone]) {
    assert.match(source, /--node-pad:/)
    assert.match(source, /padding:\s*var\(--node-pad\)/)
    assert.match(source, /margin-top:\s*auto/)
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
  assert.match(colors, /\.light-theme[\s\S]*--glass-surface:\s*color-mix\(in srgb, var\(--surface\) 90%/)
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

test('habit picker options stay selectable without checkbox decorations', async () => {
  const picker = await read('components/branch/BoardTaskPicker.vue')

  assert.doesNotMatch(picker, /task-picker__check/)
  assert.match(picker, /@click="toggleTask\(task\.id\)"/)
  assert.match(picker, /:aria-selected="modelValue\.includes\(task\.id\)"/)
  assert.match(picker, /&\.selected\s*\{\s*background:/)
})

test('teleported dropdowns stay under dialogs unless opened inside one', async () => {
  for (const path of [
    'components/branch/BoardTaskPicker.vue',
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

  assert.match(nav, /background-color: var\(--board-toolbar-surface\)/)
  assert.match(nav, /border-radius: var\(--border-radius-pill\)/)
  assert.match(nav, /@include nest-shell\(var\(--border-radius-pill\), var\(--space-2\)\)/)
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

  assert.match(nav, /@include glass/)
  assert.match(nav, /border-block-start: var\(--ui-border\)/)
  assert.match(nav, /border-radius: var\(--radius-lg\) var\(--radius-lg\) 0 0/)
  assert.doesNotMatch(nav, /backdrop-filter:\s*none/)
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

test('тело окна крупнее по отступам, заголовок 18 px, сетка скролла не тронута', async () => {
  const modal = await read('components/ui/overlays/AppModal.vue')

  assert.match(
    modal,
    /\.app-modal-body \{\s*@include body-text;[\s\S]*?padding: var\(--space-6\);/,
    'тело окна на десктопе не получило отступ --space-6',
  )
  assert.match(
    modal,
    /@include mobile \{[\s\S]*?\.app-modal-body \{\s*padding: var\(--space-4\);/,
    'тело окна на мобильном не осталось на --space-4',
  )
  assert.match(
    modal,
    /\.app-modal-header \{[\s\S]*?h3 \{\s*@include text-ellipsis;\s*font-size: var\(--text-lg\);\s*\}/,
    'заголовок окна не переведён на --text-lg точечно',
  )
  assert.match(modal, /grid-template-rows: auto minmax\(0, 1fr\) auto;/, 'сетка «тело скроллится, окно не растёт» сломана')
  assert.match(modal, /overflow-y: auto;/, 'у тела окна пропала прокрутка')
  assert.match(modal, /scrollbar-gutter: stable;/, 'у тела окна пропал стабильный зазор скроллбара')

  const mixins = await read('assets/styles/mixins.scss')
  assert.match(mixins, /@mixin heading-3 \{\s*margin: 0;\s*font-size: var\(--heading-3-size\);/, 'глобальный heading-3 затронут')
})

test('подтверждение и пикирики перешли на крупный масштаб', async () => {
  const confirm = await read('components/ui/feedback/ConfirmDialog.vue')
  const date = await read('components/ui/forms/AppDatePicker.vue')
  const time = await read('components/ui/forms/AppTimePicker.vue')
  const icons = await read('components/ui/forms/AppIconPicker.vue')

  assert.equal(
    [...confirm.matchAll(/<AppButton size="lg"/g)].length,
    2,
    'кнопки подтверждения не стали крупного размера',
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
    /&\.active \{\s*color: var\(--color-bg\);\s*background: var\(--color-accent\);\s*\}/,
    'выбранная плитка не стала акцентной плашкой с глифом --color-bg',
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

test('окна вызывают крупный размер примитивов явно, а не через локальные правки', async () => {
  const inputWindows = {
    'components/task/TaskForm.vue': 2,
    'components/branch/BranchModal.vue': 1,
    'components/branch/NodeEditorModal.vue': 1,
    'components/branch/BoardTabs.vue': 2,
    'components/profile/ProfilePanel.vue': 3,
    'components/friends/FriendsPanel.vue': 2,
  }

  for (const [path, expected] of Object.entries(inputWindows)) {
    const source = await read(path)
    const lgInputs = [...source.matchAll(/<AppInput\b[\s\S]*?size="lg"/g)].length
    assert.ok(
      lgInputs >= expected,
      `${path}: полей AppInput c size="lg" меньше ${expected} — окно не подтянуто к крупному примитиву, а правит размеры локально`,
    )
  }

  const branch = await read('components/branch/BranchModal.vue')
  assert.match(
    branch,
    /<AppInput\b[\s\S]*?size="lg"/,
    'название ветки не на крупном примитиве — высота поля уедет в локальные переопределения',
  )
  const access = await read('components/friends/BoardAccessModal.vue')
  assert.match(
    access,
    /<AppSelect\b[\s\S]*?size="lg"/,
    'выбор прав участника не на крупном примитиве — строки доступа разъедутся по размерам',
  )

  const footerWindows = [
    'components/task/TaskForm.vue',
    'components/branch/BranchModal.vue',
    'components/branch/NodeEditorModal.vue',
    'components/branch/BoardTabs.vue',
    'components/friends/FriendsPanel.vue',
    'components/friends/BoardAccessModal.vue',
  ]

  for (const path of footerWindows) {
    const source = await read(path)
    const footers = [...source.matchAll(/<template #footer>([\s\S]*?)<\/template>/g)]
    assert.ok(footers.length > 0, `${path}: у окна создания/правки пропал футер с кнопками`)
    for (const [, footer] of footers) {
      const buttons = [...footer.matchAll(/<AppButton\b[^>]*>/g)]
      assert.ok(buttons.length > 0, `${path}: в футере окна не осталось кнопок`)
      for (const [tag] of buttons) {
        assert.match(
          tag,
          /size="lg"/,
          `${path}: кнопка футера без size="lg" — окно расслоится по масштабу с примитивом`,
        )
      }
    }
  }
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

test('окно своего цвета перешло на крупный масштаб без литеральной высоты', async () => {
  const picker = await read('components/ui/forms/AppCustomColorPicker.vue')

  assert.doesNotMatch(picker, /(?:min-)?height:\s*36px/, 'высота контрола цвета снова задана литералом 36px вместо токена')
  assert.doesNotMatch(picker, /(?:min-)?height:\s*40px/, 'высота триггера цвета снова задана литералом 40px вместо токена')
  assert.match(picker, /\.color-trigger,\s*\.color-save \{[\s\S]*?height: var\(--space-9\);/, 'инлайн-триггер цвета не переведён на --space-9')
  assert.match(picker, /\.color-preview,\s*\.quick-dot \{[\s\S]*?height: var\(--space-9\);/, 'превью и быстрые точки цвета не переведены на --space-9')

  assert.doesNotMatch(picker, /<AppButton\b[^>]*size="sm"/, 'в окне своего цвета осталась компактная кнопка — внутри окна живёт только lg')
  assert.equal(
    [...picker.matchAll(/<AppButton\b[^>]*size="lg"/g)].length,
    4,
    'кнопки «Текущий», «Сохранить», «Отмена» и «Применить» не сошлись на size="lg"',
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

  assert.match(select, /@keydown\.esc\.stop="close"/, 'список AppSelect не слушает Escape у фокуса внутри меню')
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

test('мобиле снова показывает тулбар аналитики: фильтры в строку с прокруткой, меню с пределом высоты, кнопка с доступным именем', async () => {
  const panel = await read('components/analytics/AnalyticsPanel.vue')

  const mobileAt = panel.lastIndexOf('\n@include mobile {')
  assert.ok(mobileAt > 0, 'мобильный блок компонента потерян')
  const mobile = panel.slice(mobileAt)

  assert.doesNotMatch(
    mobile,
    /display:\s*none/,
    'мобильный блок снова прячет тулбар, фильтры, кнопку или меню — скрытый виджет не вернуть',
  )

  const rule = (source, selector) => {
    const start = source.indexOf(`${selector} {`)
    assert.ok(start >= 0, `${selector} потерял собственное правило`)
    let depth = 0
    for (let index = source.indexOf('{', start); index < source.length; index += 1) {
      if (source[index] === '{') depth += 1
      if (source[index] === '}') depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
    return assert.fail(`${selector} не закрыт`)
  }

  const toolbar = rule(mobile, '.analytics__toolbar')
  assert.match(toolbar, /min-block-size:\s*var\(--touch-target\)/, 'строка тулбара на мобиле не держит 44 px')
  assert.match(toolbar, /gap:\s*var\(--space-2\)/, 'зазор тулбара на мобиле не из токена --space-2')
  assert.match(
    toolbar,
    /flex-wrap:\s*wrap/,
    'тулбар на мобиле обязан переноситься: период и кнопка — первая строка, фильтры — вторая на всю ширину',
  )

  const filters = rule(mobile, '.analytics__filters')
  assert.match(filters, /order:\s*3/, 'фильтры не уведены на свою строку — их снова отжимает период')
  assert.match(filters, /flex:\s*1 1 100%/, 'фильтры не занимают всю ширину строки на мобиле')
  assert.match(filters, /grid-template-columns:\s*none/, 'полоса фильтров на мобиле держит десктопный грид')
  assert.match(filters, /grid-auto-flow:\s*column/, 'фильтры на мобиле переносятся вместо прокрутки по X')
  assert.match(filters, /grid-auto-columns:\s*84px/, 'ширина чипа фильтра на мобиле потеряна')
  assert.match(filters, /overflow-x:\s*auto/, 'полоса фильтров на мобиле не прокручивается')
  assert.match(filters, /min-inline-size:\s*0/, 'полоса фильтров не сжимается — страница получит горизонтальный скролл')

  const add = rule(mobile, '.analytics__add')
  assert.match(add, /order:\s*2/, 'кнопка добавления уехала из первой строки к фильтрам')
  assert.match(add, /flex:\s*0 0 var\(--touch-target\)/, 'кнопка добавления на мобиле не держит 44 px по ширине')
  assert.match(add, /inline-size:\s*var\(--touch-target\)/, 'кнопка добавления на мобиле не квадрат 44')
  assert.match(add, /background:\s*var\(--color-surface-2\)/, 'фон кнопки добавления на мобиле не из токена')
  assert.match(add, /border:\s*1px solid var\(--color-border\)/, 'рамка кнопки добавления на мобиле не из токена')

  const menu = rule(mobile, '.analytics__menu')
  assert.match(
    menu,
    /position:\s*fixed/,
    'меню скрытых виджетов на мобиле не лист на viewport — уезжает вместе с документом под таб-бар',
  )
  assert.match(
    menu,
    /max-block-size:\s*calc\(\s*100dvh - var\(--board-tabbar-height\)/,
    'предел высоты меню не считается от островка таб-бара — последний пункт уходит под навигацию',
  )
  assert.doesNotMatch(
    menu,
    /60dvh/,
    'меню снова ограничено долей экрана вместо расчёта от островка таб-бара',
  )
  assert.match(
    menu,
    /inset-block-end:\s*calc\(var\(--board-tabbar-height\) \+ var\(--space-2\) \+ env\(safe-area-inset-bottom, 0px\)\)/,
    'низ листа не отбит от островка таб-бара на --space-2 и safe-area',
  )
  assert.match(menu, /inset-inline:\s*var\(--space-3\)/, 'лист не держит поля --space-3 по бокам')
  assert.match(menu, /inset-block-start:\s*auto/, 'десктопный inset-block-start тянет лист к тулбару')
  assert.match(menu, /overflow-y:\s*auto/, 'шесть и больше скрытых виджетов не прокручиваются внутри меню')
  assert.match(menu, /overscroll-behavior:\s*contain/, 'прокрутка меню тянет за собой страницу')
  assert.match(
    menu,
    /padding-block-end:\s*calc\(var\(--space-4\) \+ env\(safe-area-inset-bottom/,
    'низ листа не оставляет запаса под safe-area',
  )
  assert.match(
    menu,
    /animation:\s*analytics-menu-rise var\(--transition-standard\)/,
    'лист появляется без движения снизу на --transition-standard',
  )
  assert.match(
    panel,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.analytics__menu[\s\S]*?animation:\s*none/,
    'при reduced motion лист продолжает ехать снизу',
  )

  const addButton = panel.match(/<button\s+type="button"\s+class="analytics__add"[\s\S]*?>/)?.[0] ?? ''
  assert.ok(addButton, 'кнопка добавления виджета потеряна из разметки')
  assert.match(
    addButton,
    /aria-label="Добавить виджет"/,
    'у кнопки добавления нет доступного имени — на мобиле текст скрыт визуально, диктор прочитает пустую кнопку',
  )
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
  assert.match(toast, /\.toast \{[\s\S]*?padding: var\(--space-3\);/, 'паддинг строки — --space-3 со всех сторон')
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
  assert.match(toast, /\.toast-type \{[\s\S]*?inline-size: var\(--space-6\)[\s\S]*?block-size: var\(--space-6\)/, 'подложка глифа — квадрат --space-6')
  assert.match(
    toast,
    /\.toast-type \{[\s\S]*?:deep\(svg:not\(\.toast-ring\)\) \{[\s\S]*?inline-size: var\(--space-4\)/,
    'глиф размером --space-4 через токен, кольцо прогресса не задето'
  )
  for (const color of ['success', 'warning', 'error', 'accent']) {
    assert.match(
      toast,
      new RegExp(`color-mix\\(in srgb, var\\(--color-${color}\\) 14%, transparent\\)`),
      `подложка типа ${color} — color-mix 14%, не залитый постер`,
    )
  }

  const action = toast.match(/\.toast-action \{([\s\S]*?)\n {2}\}/)?.[1] ?? ''
  assert.ok(action, 'блок ghost-кнопки действия не найден')
  assert.match(action, /background: transparent/, 'кнопка действия ghost: фон прозрачный')
  assert.match(action, /color: var\(--color-accent\)/, 'текст кнопки — --color-accent')
  assert.match(action, /border: var\(--ui-border\)/, 'рамка кнопки — --ui-border')
  assert.match(action, /border-radius: var\(--radius-sm\)/, 'радиус кнопки — --radius-sm')
  assert.match(action, /padding: var\(--space-2\) var\(--space-3\)/, 'паддинг кнопки из токенов')
  assert.match(action, /min-height: var\(--touch-target\)/, 'зона касания кнопки — --touch-target')
  assert.match(toast, /@click\.stop="runAction\(notif\)"/, '@click.stop у действия сохранён')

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

  assert.match(toast, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?transform: none/, 'prefers-reduced-motion сохранён')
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

test('auth board preview shows Timi, edges and tasks with controllable desktop motion', async () => {
  const stage = await read('components/auth/AuthBrandStage.vue')
  const colors = await read('assets/styles/tokens/_colors.scss')
  assert.match(colors, /:root\s*\{[^}]*--auth-brand-surface: var\(--color-on-glow\)/)
  assert.match(colors, /\.light-theme\s*\{[^}]*--auth-brand-surface: var\(--color-text-primary\)/)
  assert.match(stage, /background:\s*var\(--auth-brand-surface\)/)
  assert.match(stage, /--scene-ink: var\(--color-text-inverse\)/)
  assert.match(stage, /<TimiAvatar/)
  assert.match(stage, /pathLength="1"/)
  assert.match(stage, /v-for="\(task, index\) in stage\.tasks"/)
  assert.match(stage, /@media \(width > 900px\) and \(prefers-reduced-motion: no-preference\)/)
  assert.match(stage, /animation-play-state: paused/)
  assert.match(stage, /class="brand-stage__motion"[^>]+:aria-label="motionLabel"/)
  assert.match(stage, /@keyframes scene-tasks \{\s*0%, 44%, 95%, 100% \{ opacity: 0/)
  assert.doesNotMatch(stage, /<(?:canvas|iframe)|(?:linear|radial)-gradient\(/)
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

test('auth keeps recovery beside submit and support below the flexible footer spacer', async () => {
  const panel = await read('components/auth/AuthPanel.vue')
  assert.match(panel, /<div class="auth-form__cta"[^>]+auth-form__cta--login[\s\S]+?<AppButton type="submit"[\s\S]+?class="forgot"/)
  assert.match(panel, /\.auth-form__cta--login\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\) var\(--touch-target\)/)
  assert.match(panel, /icon-only class="forgot"\s+aria-label="Забыли пароль\?" title="Забыли пароль\?" @click="openResetMode"/)
  assert.match(panel, /<KeyRound :size="20" aria-hidden="true"\s*\/>/)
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
