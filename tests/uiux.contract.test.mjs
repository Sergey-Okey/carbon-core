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
  assert.match(spacing, /--control-height-lg:\s*var\(--space-14\)/)
  assert.match(spacing, /--island-item:\s*var\(--space-12\)/)
  assert.match(spacing, /--board-island-width:/)
  assert.match(reset, /font-size:\s*16px/)
  assert.match(reset, /font-size:\s*var\(--body-size\)/)
})

test('keyboard inset under islands is painted with the page background', async () => {
  const reset = await read('assets/styles/reset.scss')
  const global = await read('assets/styles/global.scss')
  const dock = await read('components/ai/BoardDock.vue')
  const nav = await read('components/base/TheNavbar.vue')

  assert.match(reset, /html\s*\{[\s\S]*background-color:\s*var\(--color-bg/)
  assert.match(global, /height:\s*calc\(100lvh \+ 40vh\)/)
  assert.doesNotMatch(dock, /keyboard-gap-fill/)
  assert.doesNotMatch(nav, /keyboard-gap-fill/)
})

test('header icons and AI surfaces stay readable in the light theme', async () => {
  const colors = await read('assets/styles/tokens/_colors.scss')
  const header = await read('components/base/TheHeader.vue')
  const actions = await read('components/base/header/HeaderQuickActions.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const hub = await read('components/ai/AiHub.vue')
  const glow = await read('components/ai/BoardAiGlow.vue')

  assert.match(header, /color:\s*var\(--color-text-primary\)|--header-icon/)
  assert.match(actions, /--header-icon|color-text-primary/)
  assert.match(surface, /\.agent-head-title[\s\S]*color:\s*var\(--color-text-primary\)/)
  assert.match(surface, /\.panel-head-note[\s\S]*color-mix\(in srgb, var\(--color-text-secondary\)/)
  assert.match(hub, /background:\s*var\(--color-bg\)/)
  assert.match(await read('components/ai/AgentComposer.vue'), /@include island-field/)
  assert.match(await read('components/ai/BoardDock.vue'), /@include island-shell/)
  assert.match(await read('assets/styles/mixins.scss'), /@mixin island-shell/)
  assert.match(await read('assets/styles/mixins.scss'), /@mixin island-field/)
  assert.match(await read('assets/styles/mixins.scss'), /caret-color:\s*#fff/)
  assert.match(
    await read('assets/styles/mixins.scss'),
    /padding-block:\s*max\(0px, calc\(\(var\(--island-item\) - 1em \* var\(--leading-tight\)\) \/ 2\)\)/
  )
  assert.match(await read('assets/styles/tokens/_spacing.scss'), /--board-island-height:/)
  assert.match(colors, /\.light-theme[\s\S]*--glass-surface:\s*color-mix\(in srgb, var\(--surface\) 90%/)
  assert.match(colors, /\.light-theme[\s\S]*--island-surface:\s*var\(--glass-surface\)/)
  assert.match(colors, /\.light-theme[\s\S]*--glass-strong-border:\s*rgba\(0, 0, 0/)
  assert.match(glow, /html\.light-theme/)
})

test('composer island and navbar wait for launch gate', async () => {
  const dock = await read('components/ai/BoardDock.vue')
  const nav = await read('components/base/TheNavbar.vue')
  const launch = await read('components/base/AppLaunchScreen.vue')
  const gate = await read('composables/useLaunchGate.ts')
  const index = await read('pages/index.vue')

  assert.match(gate, /cof:launch-complete/)
  assert.match(launch, /dataset\.launchComplete/)
  assert.match(dock, /v-if="launchReady"/)
  assert.match(nav, /v-if="launchReady"/)
  assert.match(index, /LazyBranchFlow|LazyAnalyticsPanel|LazySettingsPanel/)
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

test('dev gallery walks the agreed component set on tokens only', async () => {
  const gallery = await read('pages/gallery.vue')


  assert.match(gallery, /definePageMeta\(\{\s*layout: false\s*\}\)/)
  assert.match(gallery, /robots: 'noindex, nofollow'/)


  const showcased = [
    'GlassCard',
    'HeaderBrand',
    'HeaderAgentButton',
    'HeaderQuickActions',
    'HeaderUserMenu',
    'AppButton',
    'AppBadge',
    'AppCheckbox',
    'AppInput',
    'AppSpinner',
    'AppSwitch',
    'ThemeToggleButton',
    'AppFormField',
    'AppSelect',
    'AppSearch',
    'AppDatePicker',
    'AppTimePicker',
    'AppColorPicker',
    'AppCustomColorPicker',
    'AppIconPicker',
    'AppNoteContent',
  ]

  for (const name of showcased) {
    assert.match(gallery, new RegExp(`<${name}[\\s/>]`), `витрина не показывает ${name}`)
  }


  assert.match(gallery, /обычное/)
  assert.match(gallery, /загрузка/)
  assert.match(gallery, /ошибка/)
  assert.match(gallery, /\sloading\b/)
  assert.match(gallery, /\sinvalid\b/)
  assert.match(gallery, /error="[^"]+"/)
  assert.match(gallery, /Пустое состояние списка/)

  assert.doesNotMatch(gallery, /#[0-9a-fA-F]{3,8}\b/)
  assert.doesNotMatch(gallery, /use(?!Settings)[A-Za-z]+Store\(\)/)
  assert.match(gallery, /useSettingsStore\(\)/)
})

test('gallery scrolls as a document page and packs cards from the top', async () => {
  const gallery = await read('pages/gallery.vue')
  const globalStyles = await read('assets/styles/global.scss')

  assert.match(gallery, /document\.documentElement\.classList\.add\('is-gallery'\)/)
  assert.match(gallery, /document\.body\.classList\.add\('is-gallery'\)/)
  assert.match(gallery, /classList\.remove\('is-gallery'\)/)
  assert.match(gallery, /onBeforeUnmount\(/)

  assert.match(globalStyles, /html\.is-gallery,\s*\nhtml\.is-gallery body \{[\s\S]{0,220}overflow-y: auto/)
  assert.match(globalStyles, /html\.is-gallery #__nuxt \{[\s\S]{0,140}overflow: visible/)

  assert.match(gallery, /\.gallery__grid \{[\s\S]{0,240}align-items: start/)
})

// Замер Хound: на 1440×560 пин со старым полом 0.6 рендерил `--text-2xs` (10 px)
// в 6.0 px — ниже порога читаемости. Пол поднят до 0.8 (10 px × 0.8 = ровно 8 px),
// а сцене, которой не хватает даже компакта, пин не включается — контроллер
// переключает её на статичный fade. Регрессия заперта здесь, а не глазами.
test('пinned-сцены онбординга не рендерят текст ниже 8 px', async () => {
  const onboarding = await read('pages/onboarding.vue')

  assert.match(onboarding, /const FIT_FLOOR = 0\.8/, 'пол коэффициента сжатия — 0.8')
  assert.match(
    onboarding,
    /Math\.min\(1, Math\.max\(FIT_FLOOR, needed\)\)/,
    'fit отсекается полом, а не уезжает ниже',
  )
  assert.doesNotMatch(onboarding, /Math\.max\(0\.6,/, 'старый пол 0.6 возвращён в код')
  // Нужный коэффициент ниже пола — сцена уходит в статику, а не доедает шрифт.
  assert.match(onboarding, /const wantPin = needed >= FIT_FLOOR/)
  assert.match(onboarding, /cleanup = config\.staticFallback\(\)/)
  // Компактные ступени прячутся классом-присутствием: обвязка уходит из раскладки,
  // тексты остаются в DOM.
  assert.match(onboarding, /\.flow__inner\.is-fit-compact \.fnode__detail-label \{\s*display: none/)
  assert.match(onboarding, /\.rule__inner\.is-fit-compact \{\s*\.rule-col__hint,\s*\.rule-tag \{\s*display: none/)
  assert.match(onboarding, /\.rule__inner\.is-fit-compact-2 \.rule-card__badge \{\s*display: none/)
  // Стол: при нужном < 0.9 каждая вторая подпись оси, при < 0.8 ось X гасится
  // целиком, сетка остаётся — размеры шрифтов не трогаются.
  assert.match(
    onboarding,
    /\.showcase__inner\.is-fit-axis-sparse \.sc-chart__x span:nth-child\(even\)[\s\S]*visibility: hidden/,
  )
  assert.match(onboarding, /\.showcase__inner\.is-fit-axis-bare \.sc-chart__x \{\s*display: none/)
  // Порог регистрации пина един для flow/rule/showcase: 520 px доступной высоты.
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
  // Зона касания шеврона (44px по e2e) и зазор до заголовка не должны ужиматься
  // зумом сцены: ширина псевдозоны и gap делятся на --scene-fit (с микроскопом
  // --space-1·(1 − fit) в зоне), поэтому в экранных пикселях остаются 44 и 12 px
  // при любом fit, а при fit = 1 формулы сворачиваются в исходные 44px/12px.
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

// Замер Hound: на 632×570 баннер согласия перекрывал [data-flow-note] целиком и
// шевроны 9/9 точек. Пин оставляется резерв под живую высоту панели — не константа,
// а getBoundingClientRect по узлу баннера; закрытие баннера гонит resize
// (notifyLayout в AnalyticsConsent), и контроллер пересобирает сцену без резерва.
test('пин оставляет резерв под баннер: пересечение с [data-flow-note] и шевронами строго 0', async () => {
  const onboarding = await read('pages/onboarding.vue')

  // Резерв снимается с живого узла панели, а не константой.
  assert.match(onboarding, /function consentReserve\(\): number \{[\s\S]*?\.consent__panel[\s\S]*?getBoundingClientRect\(\)/)
  // Резерв — динамическая переменная по образцу --board-dock-end, добавлена к
  // нижнему паддингу каждой из трёх пинуемых секций.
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
  // Пересчёт: на каждом onRefresh пина и на каждом resize окна (закрытие баннера).
  assert.match(onboarding, /const onResize = \(\): void => apply\(true\)/)
  assert.match(onboarding, /onRefresh: \(\) => \{\s*layoutFlowWire\(\)\s*onSceneRefresh\(\)/)
  assert.match(onboarding, /onRefresh: \(self\) => \{\s*syncRuleScene\(self\.progress\)\s*onSceneRefresh\(\)/)
  assert.match(onboarding, /onRefresh: \(\) => onSceneRefresh\(\)/)
  // Дуги DrawSVG продолжают мерить offsetLeft/offsetTop-ом, а не rect: резерв не
  // должен уводить хендлы от дуг.
  assert.match(onboarding, /x \+= node\.offsetLeft \+ \(parent\?\.clientLeft \?\? 0\)/)
})

// Жалоба владельца: «верни анимации моушен на onboarding» — в окне 632×570 все
// три сцены падали в статик-фейд (0/3 пинов), и одиночный revealOnce оставлял
// сцену без единого промежуточного кадра. Фиксация: в fallback-ветках живёт
// time-based хореография без pin/scrub на одном входе (`once: true`), фазы —
// те же, что в pinned-таймлайне. Reduced-motion хореографии не получает: весь
// GSAP-блок монтируется только в no-preference, а fallback-ветки matchMedia
// заперты запросом ниже.
test('fallback-сцены онбординга играют time-based хореографию, а не статик-фейд', async () => {
  const onboarding = await read('pages/onboarding.vue')

  // Одиночный fade целиком секцииMore изжил: он был единственным содержимым
  // revealOnce, и в коде его больше нет.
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

  // «Поток»: заголовок → дуги (drawSVG) → heads по motionPath → этапы → подпись.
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
  // После снятия зума дуги перемеряются — motionPath идёт по актуальному `d`.
  assert.match(flowFallback, /layoutFlowWire\(\)/, 'fallback «потока» не перемеряет дуги')
  ordered(
    flowFallback,
    ['[data-flow-title]', "drawSVG: '0%'", 'motionPath', 'data-flow-stage', '[data-flow-note]'],
    'фазы «потока»',
  )

  // «Правило трёх»: те же биты, что в пине, счётчики ведёт syncRuleScene по
  // нормированному progress таймлайна; revert доводит счётчики до финала.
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

  // Тот же финалайзер должен доходить и через контроллер (632×570 — именно
  // контроллер), причём явно: в gsap 3.15 Context.add пушит возврат колбэка в _r
  // и вызывает его на revert, но это внутренность гсапа, а не контракт — правка
  // не имеет права на неё опираться. Заперто по структуре, а не по имени:
  // идентификатор захвата — backreference; идемпотентность двойного вызова
  // следует из тела финалайзера (три присваивания, заперты выше).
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

  // «Стол»: карточки по одной — своя one-shot-проявка на каждую (и налёт с
  // чередованием наклона, как в брошенном на стол пине).
  const showcaseCompact = slice(
    'function registerShowcaseCompact',
    "matchMediaController.add('(prefers-reduced-motion: no-preference)'"
  )
  assert.match(showcaseCompact, /\[data-showcase-card\]/, 'карточки стола не проявляются')
  assert.match(showcaseCompact, /rotation: index % 2 === 0 \? -6 : 6/, 'наклон карточек стола потерян')
  assert.doesNotMatch(showcaseCompact, /pin: true|scrub:/, 'compact-стол пинит')

  // Reduced-motion: весь GSAP-блок ранневозвращается, а fallback-регистации
  // живут только под no-preference-запросами (по 3 на каждую сцену).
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
  // Pinned-ветки (через контроллер) тоже только под no-preference.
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


// ── Пин-факты тикета «пиксель»: примитив, навбар, состояния панели ──────────

test('dot-matrix number primitive is token-only, no fonts and no canvas', async () => {
  const dot = await read('components/ui/primitives/AppDotNumber.vue')

  // Значение — честная строка в aria-label корня-картинки, сетка скрыта.
  assert.match(dot, /role="img"/)
  assert.match(dot, /:aria-label="spoken"/)
  assert.match(dot, /aria-hidden="true"/)
  // Масштаб — viewBox + em, никаких пиксельных размеров.
  assert.match(dot, /:viewBox=/)
  assert.match(dot, /block-size: 1em/)
  // Контракт тикета: ни новых hex, ни шрифтов, ни canvas — провераем по коду,
  // комментарии (в них слово «canvas» объясняет запрет) вычищены.
  const dotCode = dot.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
  assert.doesNotMatch(dotCode, /#[0-9a-fA-F]{3,8}/)
  assert.doesNotMatch(dotCode, /canvas|fillText|getContext|font-family|@font-face/)
  // Цвета — только существующие токены; lit переопределяется локальной
  // переменной компонента с fallback на --color-text-primary.
  // Погасшая точка — непрозрачный микс двух токенов текста: вариант
  // `--color-border 60% + transparent` замерен 1.0:1 к фону карточки, цифра
  // не отличалась от пустой сетки (блокер #56 → фикс #58).
  assert.match(
    dot,
    /fill: color-mix\(in srgb, var\(--color-text-secondary\) 70%, var\(--color-text-muted\)\)/
  )
  assert.doesNotMatch(dot, /var\(--color-border\) 60%, transparent/)
  assert.match(dot, /var\(--dot-lit, var\(--color-text-primary\)\)/)
})

test('desktop navbar active item is tint with a second channel, not fill', async () => {
  const nav = await read('components/base/TheNavbar.vue')

  // Язык тулбара доски вместо сырого стекла: поверхность, радиус-пилюля,
  // вложенные углы по формуле nest-shell/nest-item.
  assert.match(nav, /background-color: var\(--board-toolbar-surface\)/)
  assert.match(nav, /border-radius: var\(--border-radius-pill\)/)
  assert.match(nav, /@include nest-shell\(var\(--border-radius-pill\), var\(--space-2\)\)/)
  assert.match(nav, /\.nav-item \{[\s\S]*?@include nest-item/)

  // Десктопный блок с активным пунктом: полутон accent 12% + цвет + полужирный
  // (второй канал, не только цвет), и никакой сплошной заливки.
  const desktopBlocks = [...nav.matchAll(/@include desktop \{([\s\S]*?)\n {2}\}/g)].map((m) => m[1])
  const activeTint = desktopBlocks.find((block) => block.includes('&.active'))
  assert.ok(activeTint, 'нет @include desktop с активным пунктом навбара')
  assert.match(activeTint, /background: color-mix\(in srgb, var\(--color-accent\) 12%, transparent\)/)
  assert.match(activeTint, /color: var\(--color-accent\)/)
  assert.match(activeTint, /font-weight: var\(--weight-semibold\)/)
  assert.doesNotMatch(activeTint, /background: var\(--color-accent\);/)

  // Мобильная ветка не тронута: остров-control остаётся внутри @include mobile.
  assert.match(nav, /@include mobile \{[\s\S]*?@include island-control/)
})

test('agent panel carries the ticket conversation states', async () => {
  const panel = await read('components/ai/AiAgentPanel.vue')
  const surface = await read('components/ai/AgentSurface.vue')
  const thread = await read('components/ai/AgentThread.vue')
  const chats = await read('components/ai/AgentChats.vue')
  const composer = await read('components/ai/AgentComposer.vue')
  const card = await read('components/ai/AgentResultCard.vue')

  // Композиция #0006: поверхность собирает тред, композер и чаты из
  // подкомпонентов; панель — только десктопная оболочка.
  assert.match(surface, /<AgentThread/)
  assert.match(surface, /<AgentComposer/)
  assert.match(surface, /<AgentChats/)
  assert.doesNotMatch(surface, /agent-initiatives|agent-sheen|agent-typing/)

  // Уточняющий вопрос: текст + группа настоящих <button> с aria-labelledby.
  assert.match(thread, /class="agent-options" role="group" :aria-labelledby="`agent-question-\$\{row\.id\}`"/)
  assert.match(thread, /Уточню: \{\{ row\.question \}\}/)

  // Ошибка: кнопка повтора текстом тикета; цифры свода — из примитива шага 1.
  assert.match(thread, />Ещё раз<\/AppButton>/)
  assert.match(card, /<AppDotNumber/)

  // Стриминг: busy на пузыре строки; live-сеанс переписки сохранён.
  assert.match(thread, /:aria-busy="row\.streaming \? true : undefined"/)
  assert.match(thread, /class="agent-thread" role="log" aria-live="polite" aria-relevant="additions"/)

  // Переключатель чатов понижен до группы с aria-current — фальшивого tablist нет.
  assert.match(chats, /class="agent-chats" role="group" aria-label="Список чатов"/)
  assert.match(chats, /:aria-current="chat\.id === activeId \? 'true' : undefined"/)
  for (const source of [panel, surface, thread, chats, composer, card]) {
    assert.doesNotMatch(source, /role="tablist"/)
    assert.doesNotMatch(source, /role="tab"/)
  }

  // Композер: вид 06.10 возвращён — островные миксины (island-shell на ряду,
  // island-field на поле) с неоновым ожиданием; form-control в композере
  // запрещён. Лимит 2000 знаков и кнопка «Отправить» сохранены.
  assert.match(composer, /@include island-shell/)
  assert.match(composer, /@include island-field/)
  assert.match(composer, /maxlength="2000"/)
  assert.match(composer, /aria-label="Отправить"/)
  assert.match(composer, /<ArrowUp/)
  assert.doesNotMatch(composer, /@include form-control/)
  assert.match(surface, /<div v-if="showChips" class="agent-actions" role="group" aria-label="Быстрые действия">/)

  // Быстрые действия панели — ровно три утверждённых чипа; изобретённые
  // убраны, а в режиме чтения чипов два: правку панель не обещает. Секция
  // показывает пять входов только в пустом состоянии.
  assert.match(surface, /\['Что сделать сегодня\?', 'Привычка читать 20 минут', 'Что на доске\?'\]/)
  assert.match(surface, /: \['План на сегодня\?', 'Что на доске\?'\]/)
  assert.match(surface, /const SECTION_CHIPS: Chip\[\] = \[/)
  for (const label of ['Что делать сегодня', 'Разложить цели', 'Новая привычка', 'План на неделю', 'Сводка по доске']) {
    assert.match(surface, new RegExp(`label: '${label}'`))
  }
  assert.doesNotMatch(
    surface,
    /Найди застрявшие этапы|Запусти фокус-сессию|Придумай награду за цель/
  )

  // Ряд карточек возможностей убран из шапки: он живёт только в ленте.
  assert.doesNotMatch(surface, /agent-caps|capabilities|Что умеет агент/)

  // Пилюля ожидания: role="status" объявляет видимый текст, без aria-label-дубля,
  // и текст тот же, что в строке статуса («Думает» / «Правит доску»).
  assert.match(thread, /<div class="agent-bubble is-waiting" role="status" aria-busy="true">/)
  assert.match(surface, /const waitingNote = computed\(\(\) =>\s*status\.value === 'applying' \? STATUS_APPLYING : STATUS_THINKING\s*\)/)

  // Aria-имена группы контекста — язык доски, а не «контекст агента»; новый
  // чат называется коротко, старый отдельный блок статуса больше не возвращается.
  assert.match(surface, /aria-label="Текущая доска"/)
  assert.doesNotMatch(surface, /class="agent-status"/)
  assert.match(surface, /aria-label="Новый чат"/)
  assert.doesNotMatch(surface, /aria-label="Начать новый чат"/)
})
