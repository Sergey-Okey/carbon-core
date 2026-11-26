import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = async (relativePath) => (await readFile(join(root, relativePath), 'utf8')).replace(/\r\n/g, '\n')


const hubFiles = [
  'components/ai/TimiHub.vue',
  'components/ai/TimiPanel.vue',
  'components/ai/TimiMessage.vue',
]

test('timi hub is wired into pages/index.vue mobile branch only', async () => {
  const index = await read('pages/index.vue')

  assert.match(index, /<LazyTimiHub v-if="isMobileViewport" @ready="markMobilePageReady" \/>/)
  assert.match(index, /<LazyBranchFlow v-else \/>/)
  assert.match(index, /ref\(import\.meta\.client && window\.innerWidth < 768\)/)
  assert.match(index, /window\.innerWidth < 768/)
  assert.match(index, /addEventListener\('resize', checkViewport\)/)
  assert.match(index, /removeEventListener\('resize', checkViewport\)/)

  const pages = (await readdir(join(root, 'pages'))).filter((name) => name.endsWith('.vue'))
  for (const page of pages) {
    if (page === 'index.vue') continue
    const source = await read(`pages/${page}`)
    assert.doesNotMatch(source, /TimiHub/, `TimiHub замечен в pages/${page}`)
  }
})

test('cold mobile root waits for restoration and a mounted page before revealing navigation', async () => {
  const app = await read('app.vue')
  const launch = await read('components/base/AppLaunchScreen.vue')
  const index = await read('pages/index.vue')
  const hub = await read(hubFiles[0])
  assert.match(app, /initialMobileRoot && route\.path === '\/'/)
  assert.match(app, /window\.location\.pathname \+ window\.location\.search \+ window\.location\.hash/)
  assert.match(app, /v-if="!fatalError && \(!mobileStartupRequired \|\| workspaceReady\)"/)
  assert.match(app, /workspaceReady\.value && mobilePageReady\.value/)
  assert.ok(app.indexOf('applyCloudWorkspace(data);') < app.indexOf('uiStore.resolveInitialNavigation('))
  assert.ok(app.indexOf('uiStore.resolveInitialNavigation(') < app.indexOf('workspaceReady.value = true'))
  assert.match(app, /if \(mobileStartupRequired\.value\) throw error/)
  assert.match(app, /function retryStartup\(\)[\s\S]*?window\.location\.reload\(\)/)
  assert.match(launch, /!props\.ready \|\| hasError\.value \|\| !animationReady\.value/)
  assert.match(launch, /@click="emit\('retry'\)"/)
  assert.match(index, /@ready="markMobilePageReady"/)
  assert.match(index, /!isMobileViewport\.value \|\| uiStore\.activeNav !== 'board'/)
  assert.match(hub, /defineEmits<\{ ready: \[\] \}>\(\)/)
  assert.match(hub, /onMounted\(\(\) => \{\s*emit\('ready'\)/)
  assert.match(index, /uiStore\.pendingNavTarget,[\s\S]*?openTaskEditor\(task\)[\s\S]*?immediate: true/)
  assert.doesNotMatch(app, /if \(standalone/)
})

test('agent card follows the owner reference: 44px token, 40dvh, edge to edge', async () => {
  const tokens = await read('assets/styles/tokens/_radius.scss')
  const panel = await read(hubFiles[1])

  assert.match(tokens, /--border-radius-agent: 44px;/)
  assert.match(tokens, /--radius-agent: var\(--border-radius-agent\);/)
  assert.match(panel, /border-radius: var\(--radius-agent\)/)

  assert.match(panel, /block-size: 40dvh;/)
  assert.match(panel, /&\.is-compact \{\s*block-size: 20dvh;/)

  assert.match(panel, /inset-inline: 0;/)
  assert.doesNotMatch(panel, /inset-inline: var\(--space-3\)/)

  assert.match(panel, /align-items: flex-end/)

  const hub = await read(hubFiles[0])
  assert.doesNotMatch(hub, /--board-tabbar-height/)
})

test('card follows the menu: descends to the screen bottom when it hides', async () => {
  const panel = await read(hubFiles[1])

  assert.match(panel, /position: fixed/)

  assert.match(
    panel,
    /inset-block-end: calc\(var\(--board-tabbar-height\) \+ 3px\);/,
  )
  assert.doesNotMatch(
    panel,
    /inset-block-end: calc\([^)]--space-3[^)]*\)/,
    'карточка снова отодвинута от навбара на --space-3 сверх зазора',
  )
  assert.doesNotMatch(
    panel,
    /inset-block-end: calc\([^)]--space-2[^)]*\)/,
    'карточка снова отодвинута от резерва на --space-2 — владелец просил плотнее',
  )

  assert.match(panel, /'is-menu-hidden': uiStore\.mobileMenuHidden/)
  assert.match(
    panel,
    /&\.is-menu-hidden:not\(\.is-header-anchored\) \{\s*inset-block-end: 0;/,
  )
  assert.match(
    panel,
    /padding-block-end: calc\(var\(--space-3\) \+ env\(safe-area-inset-bottom, 0px\)\)/,
  )
  assert.match(
    panel,
    /transition: inset-block-end var\(--duration-normal\) var\(--ease-emphasized\), block-size var\(--duration-normal\) var\(--ease-emphasized\);/,
  )
  assert.doesNotMatch(panel, /transition:\s*all/)
})

test('card top row wires plus to restart and eraser to clear, send sits at the field bottom', async () => {
  const panel = await read(hubFiles[1])

  assert.match(panel, /aria-label="Новый чат"/)
  assert.match(panel, /aria-label="Новый чат"\s*\n\s*@click\.stop="handleRestart"/)
  assert.match(panel, /aria-label="Очистить чат"\s*\n\s*@click\.stop="handleClear"/)
  assert.match(
    panel,
    /function handleRestart\(\) \{\s*draft\.value = ''\s*narrowed\.value = false\s*newChat\(\)/,
  )
  assert.match(
    panel,
    /function handleClear\(\) \{\s*draft\.value = ''\s*narrowed\.value = false\s*clear\(\)/,
  )

  assert.match(panel, /@keydown\.enter\.exact\.prevent="submit"/)
  assert.match(panel, /aria-label="Отправить"/)
  const body = panel.match(/<div class="timi-panel__body"[^>]*>([\s\S]*?)\n {4}<\/div>/)
  assert.ok(body, 'нет тела панели .timi-panel__body')
  assert.match(body[1], /<textarea/, 'в теле панели нет textarea')
  assert.match(body[1], /timi-panel__send/, 'в теле панели нет круглой кнопки отправки')
  assert.ok(
    body[1].indexOf('timi-panel__send') > body[1].indexOf('timi-panel__input'),
    'кнопка отправки не после поля — не прижата к нижней кромке справа',
  )
  assert.match(body[1], /@click\.stop="submit"/)

  assert.match(panel, /--touch-target/)
})

test('fix round 0010: send button icon is ArrowUp from lucide-vue-next', async () => {
  const panel = await read(hubFiles[1])

  assert.match(panel, /import \{[^}]*\bArrowUp\b[^}]*\} from 'lucide-vue-next'/)
  const body = panel.match(/<div class="timi-panel__body"[^>]*>([\s\S]*?)\n {4}<\/div>/)
  assert.ok(body, 'нет тела панели .timi-panel__body')
  assert.match(body[1], /timi-panel__send[\s\S]*?<ArrowUp/)
})

test('fix round 0011: device taps, honest disabled, empty title, tap-focus', async () => {
  const panel = await read(hubFiles[1])

  const root = panel.match(/\.timi-panel \{([\s\S]*?)\n\}/)
  assert.ok(root, 'нет корневого блока .timi-panel')
  assert.match(root[1], /touch-action: manipulation/)
  const round = panel.match(/\.timi-panel__round \{([\s\S]*?)\n\}/)
  assert.ok(round, 'нет стилей круглой кнопки')
  assert.match(round[1], /touch-action: manipulation/)
  const send = panel.match(/\.timi-panel__send \{([\s\S]*?)\n\}/)
  assert.ok(send, 'нет стилей кнопки отправки')
  assert.match(send[1], /touch-action: manipulation/)
  const input = panel.match(/\.timi-panel__input \{([\s\S]*?)\n\}/)
  assert.ok(input, 'нет стилей поля')
  assert.match(input[1], /touch-action: manipulation/)

  assert.match(panel, /:disabled="isRestartDisabled"/)
  assert.match(panel, /:aria-disabled="isRestartDisabled"/)
  assert.match(panel, /:disabled="isClearDisabled"/)
  assert.match(panel, /:aria-disabled="isClearDisabled"/)
  assert.match(
    panel,
    /const isRestartDisabled = computed\(\(\) => messages\.value\.length === 0 && draft\.value === ''\)/,
  )
  assert.match(panel, /const isClearDisabled = computed\(\(\) => messages\.value\.length === 0\)/)
  assert.match(round[1], /&:disabled \{\s*opacity: 0\.35;\s*cursor: not-allowed;/)

  const code = panel.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
  assert.match(panel, /firstUserMessage\.value\?\.text \?\? ''/)
  assert.doesNotMatch(code, /Рядом — готов помочь/)
  assert.doesNotMatch(code, /Тими печатает…/)
  assert.match(panel, /if \(status\.value === 'error'\) return TIMI_ERROR_TOPIC/)

  assert.match(panel, /class="timi-panel__body" @click="focusField"/)
  assert.match(panel, /function focusField\(\) \{\s*if \(swipeMoved\)/)
  assert.match(panel, /if \(Math\.abs\(dy\) < threshold\) return[\s\S]{0,60}swipeMoved = true/)
})

test('panel body is the input field; first input narrows the card to 20dvh', async () => {
  const panel = await read(hubFiles[1])

  assert.doesNotMatch(panel, /timi-panel__row/)
  assert.doesNotMatch(panel, /timi-panel__field/)
  assert.doesNotMatch(panel, /fieldOpen|openField|collapseField/)
  assert.doesNotMatch(panel, /@focusin/)

  const input = panel.match(/\.timi-panel__input \{([\s\S]*?)\n\}/)
  assert.ok(input, 'нет стилей поля .timi-panel__input')
  assert.match(input[1], /background: transparent/)
  assert.match(input[1], /color: var\(--input-text-ink\)/)
  assert.match(input[1], /min-block-size: var\(--touch-target\)/)
  assert.match(input[1], /resize: none/)
  assert.match(input[1], /padding-inline: var\(--space-2\) 0;/)
  assert.match(input[1], /font-size: var\(--text-md\)/)
  assert.doesNotMatch(input[1], /--text-3xl/, '32px набора вернулся — раунд 10 его отменил')
  assert.match(input[1], /&::placeholder/)
  const ph = input[1].match(/&::placeholder \{([\s\S]*?)\n {2}\}/)
  assert.ok(ph && /font-size: var\(--text-md\)/.test(ph[1]), 'плейсхолдер не 16px')
  assert.doesNotMatch(input[1], /&:focus-visible/, 'обводка поля вернулась — раунд 7 её убрал')

  assert.match(panel, /@input="onInput"/)
  assert.match(panel, /function onInput\(\) \{\s*narrowed\.value = true/)
  assert.match(
    panel,
    /const isCompact = computed\(\(\) => narrowed\.value \|\| messages\.value\.length > 0\)/,
  )
  assert.match(panel, /'is-compact': isCompact/)

  assert.match(panel, /block-size: 40dvh;/)
  assert.match(panel, /&\.is-compact \{\s*block-size: 20dvh;/)
  assert.match(panel, /block-size var\(--duration-normal\) var\(--ease-emphasized\)/)
  assert.doesNotMatch(panel, /transition:\s*all/)
  assert.match(panel, /\.timi-panel\.is-compact \{\s*transition: none;/)

  const send = panel.match(/\.timi-panel__send \{([\s\S]*?)\n\}/)
  assert.ok(send, 'нет стилей кнопки отправки')
  assert.match(send[1], /inline-size: var\(--space-12\)/)
  assert.match(send[1], /block-size: var\(--space-12\)/)
  assert.match(send[1], /border-radius: var\(--radius-full\)/)
  assert.match(send[1], /background-color: var\(--base-accent\)/, 'кнопка отправки не залита акцентом')
})

test('canvas title is a call-to-action to Timi: ten verbatim lines, day of year mod 10', async () => {
  const composable = await read('composables/useTimi.ts')
  const hub = await read(hubFiles[0])

  const phrases = [
    'Спросите Тими, с чего начать сегодня',
    'Расскажите Тими о задаче — он разложит её по шагам',
    'Попросите Тими собрать привычки в один маршрут',
    'Спросите Тими, как уложить день в график',
    'Тими подскажет, какое дело стоит сделать первым',
    'Доверьте Тими разбор прошедшей недели',
    'Начните диалог: спросите Тими о самой сложной задаче',
    'Попросите Тими упростить большой план',
    'Спросите Тими, что откладывать нельзя',
    'Тими соберёт разрозненные дела в список — напишите ему',
  ]
  assert.match(composable, /export const TIMI_DAY_PHRASES = \[/)
  const block = composable.match(/TIMI_DAY_PHRASES = \[([\s\S]*?)\] as const/)
  assert.ok(block, 'нет экспорта TIMI_DAY_PHRASES')
  const lines = block[1].split('\n').filter((line) => line.trim().startsWith("'"))
  assert.equal(lines.length, 10, 'призывов должно быть ровно десять')
  for (const phrase of phrases) {
    assert.ok(composable.includes(`'${phrase}'`), `призыв не найден дословно: «${phrase}»`)
  }
  assert.doesNotMatch(composable, /Возможности не приходят сами/)

  assert.match(composable, /export function dayOfYear/)
  assert.match(composable, /dayOfYear\(now\) % TIMI_DAY_PHRASES\.length/)

  assert.match(hub, /\{\{ phraseOfDay \}\}/)
  assert.match(hub, /timiPhraseOfDay/)
  assert.doesNotMatch(hub, /class="timi-hub__name">Тими</)
  assert.match(hub, /class="timi-hub__bar-name">Агент Тими<\/h2>/)
  assert.match(hub, /<header v-if="!isMobile" class="timi-hub__bar">/)
  assert.match(hub, /setHours\(24, 0, 0, 0\)/)
})

test('fix round 0016: the call-to-action hides once the talk starts, agent replies are signed', async () => {
  const hub = await read(hubFiles[0])
  const message = await read(hubFiles[2])

  assert.match(hub, /<header v-if="!messages\.length" class="timi-hub__head">/)

  assert.match(
    message,
    /<span v-if="message\.role === 'agent'" class="timi-message__sign">\s*<TimiAvatar :size="16" \/>\s*Тими\s*<\/span>/,
  )
  assert.doesNotMatch(message, /v-if="message\.role === 'user'"[\s\S]{0,120}__sign/)

  assert.match(message, /class="timi-message__bubble"/)
  assert.match(message, /&__sign \{[\s\S]*?@include meta-text/)
})

test('feed padding is tokenized after round 0019', async () => {
  const hub = await read(hubFiles[0])

  const feed = hub.match(/^\.timi-hub__feed \{([\s\S]*?)\n\}/m)
  assert.ok(feed, 'нет стилей ленты .timi-hub__feed')
  assert.match(feed[1], /padding-inline: var\(--space-3\);/)
  assert.doesNotMatch(feed[1], /padding-inline:\s*\d+px/)
})

test('fix round 0018: sides restored — user right, Timi left, signature above', async () => {
  const message = await read(hubFiles[2])

  assert.match(message, /max-inline-size:\s*85%/)
  assert.match(message, /&--agent \{\s*align-self: flex-start/)
  assert.match(message, /&--user \{\s*align-self: flex-end/)
  const bubble = message.match(/&__bubble \{([\s\S]*?)\n {2}\}/)
  assert.ok(bubble, 'нет стилей пузыря &__bubble')
  assert.doesNotMatch(bubble[1], /inline-size:\s*100%/, 'пузыри снова растянуты на всю ленту')

  const signIdx = message.indexOf('timi-message__sign')
  const bubbleIdx = message.indexOf('timi-message__bubble')
  assert.ok(signIdx !== -1 && bubbleIdx !== -1, 'нет подписи или пузыря')
  assert.ok(signIdx < bubbleIdx, 'подпись «Тими» снова под пузырём — раунд 14 перенёс её наверх')
})

test('menu hides while the dialog runs, swipe on the card brings it back', async () => {
  const store = await read('stores/ui.store.ts')
  const nav = await read('components/base/TheNavbar.vue')
  const panel = await read(hubFiles[1])
  const hub = await read(hubFiles[0])

  assert.match(store, /const mobileMenuHidden = ref\(false\)/)
  assert.match(store, /function setMobileMenuHidden\(value: boolean\)/)
  assert.match(store, /omit: TRANSIENT_UI_KEYS/)
  assert.match(store, /TRANSIENT_UI_KEYS = \['showAiAgent', 'mobileMenuHidden', 'pendingNavTarget', 'sidebarHovered'\]/)

  assert.match(hub, /watch\(status,[\s\S]*nextStatus === 'typing'/)
  assert.doesNotMatch(hub, /len > 0 && prevLen === 0/)
  assert.match(hub, /setMobileMenuHidden\(true\)/)
  assert.match(hub, /setMobileMenuHidden\(false\)/)

  assert.match(nav, /'is-hidden': isMobile && uiStore\.mobileMenuHidden/)
  const hidden = nav.match(/&\.is-hidden \{([\s\S]*?)\n {4}\}/)
  assert.ok(hidden, 'нет ветки .is-hidden в мобильной стилизации навбара')
  assert.match(hidden[1], /transform: translateY\(calc\(100% - var\(--space-5\)\)\)/)
  assert.match(hidden[1], /opacity: 1/)
  assert.match(hidden[1], /visibility: visible/)
  assert.match(hidden[1], /visibility 0s linear var\(--duration-normal\)/)
  assert.match(hidden[1], /--ease-emphasized/)
  assert.doesNotMatch(nav, /transition:\s*all/)

  assert.match(panel, /@touchstart\.passive="onTouchStart"/)
  assert.match(panel, /@touchend\.passive="onTouchEnd"/)
  assert.match(panel, /getPropertyValue\('--space-12'\)/)
  assert.match(panel, /Math\.abs\(dx\) >= Math\.abs\(dy\)/)

  assert.match(panel, /if \(dy < 0\) \{\s*uiStore\.setMobileMenuHidden\(false\)/)
  assert.match(panel, /\} else \{\s*uiStore\.setMobileMenuHidden\(true\)/)
  assert.doesNotMatch(
    panel,
    /dy >= threshold && messages\.value\.length/,
    'свайп вниз снова запрещён в пустом чате — раунд 11 это отменил',
  )
})

test('empty chat paints the shimmering starfield and unmounts it once the talk starts', async () => {
  const hub = await read(hubFiles[0])

  assert.match(hub, /<canvas/)
  assert.match(hub, /v-if="!messages\.length"/)
  assert.match(hub, /requestAnimationFrame/)
  assert.match(hub, /cancelAnimationFrame/)

  assert.match(hub, /visibilitychange/)
  assert.match(hub, /document\.hidden/)
  assert.match(hub, /prefers-reduced-motion/)

  assert.doesNotMatch(hub, /WAVE_BAND|WAVE_CREST|drawWave/)
  assert.match(hub, /const GRID_STEP = 20/)
  assert.match(hub, /const NODE_MAX = 4000/)
  assert.match(hub, /Math\.min\(WAVE_RADIUS, Math\.max\(48/)
  assert.match(hub, /const alpha = intensity \* intensity/)
  assert.match(hub, /\.timi-hub__sky \{[\s\S]*?position: absolute/)

  assert.doesNotMatch(hub, /SKY_SWELL_SPEED|\(star\.x \+ star\.y\) \* 0\.006/)
  assert.match(hub, /function seedSources\(\)/)
  assert.match(hub, /sources = Array\.from\(\{ length: WAVE_COUNT \}/)
  assert.match(hub, /phaseX: Math\.random\(\) \* Math\.PI \* 2/)
  assert.match(
    hub,
    /const g = Math\.exp\(-d2 \/ \(r2 \* 0\.9\)\)[\s\S]{0,60}intensity \+= src\.g \* g/,
  )
  assert.match(hub, /seedSources\(\)\n\s*sizeSky\(\)/)

  const canvasLayer = hub.match(/\.timi-hub__canvas \{([\s\S]*?)\n\}/)
  assert.ok(canvasLayer, 'нет стилей слоя .timi-hub__canvas')
  assert.match(canvasLayer[1], /position: fixed/)
  assert.match(canvasLayer[1], /inset: 0/)

  assert.doesNotMatch(hub, /AppDotNumber/)
  assert.doesNotMatch(hub, /getTasksByType/)
  assert.doesNotMatch(hub, /timi-hub__chip/)
})

test('fix round 0011: canvas paints the viewport, header keeps its stock glass', async () => {
  const hub = await read(hubFiles[0])

  const canvasLayer = hub.match(/\.timi-hub__canvas \{([\s\S]*?)\n\}/)
  assert.ok(canvasLayer, 'нет стилей слоя .timi-hub__canvas')
  assert.match(canvasLayer[1], /background-color: var\(--timi-canvas\)/)
  assert.match(canvasLayer[1], /position: fixed/)
  assert.match(canvasLayer[1], /inset: 0/)

  assert.doesNotMatch(hub, /timi-wave-live/)
  assert.doesNotMatch(hub, /classList\.(add|remove)\('timi-wave-live'\)/)
  assert.doesNotMatch(hub, /<style lang="scss">/, 'не-scoped блок style вернулся в TimiHub.vue')
  assert.doesNotMatch(hub, /html\.light-theme\.timi-wave-live \.header/)
})

test('timi hub keeps a11y contracts on the themed canvas', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])

  assert.match(hub, /role="log"/)
  assert.match(hub, /aria-live="polite"/)

  assert.doesNotMatch(hub, /html\.light-theme \.timi-hub/)
  assert.match(hub, /--timi-canvas: var\(--color-bg\)/)
  assert.match(hub, /--timi-ink: var\(--color-text-primary\)/)
  assert.match(hub, /--timi-canvas/)
  assert.match(hub, /--timi-ink/)

  assert.match(panel, /role="status"/)
  assert.match(panel, /class="timi-panel__trail"[^>]*aria-hidden="true"/)
})

test('timi hub paints with tokens only: no hex, card gradient from the user accent', async () => {
  const strip = (source) => source.replace(/\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')
  const hub = strip(await read(hubFiles[0]))
  const panel = strip(await read(hubFiles[1]))
  const message = strip(await read(hubFiles[2]))

  const noFallback = (source) => source.replace(/var\(--[\w-]+,\s*#[0-9a-fA-F]{3,8}\)/g, 'var(--token)')

  for (const [file, code] of [
    [hubFiles[0], hub],
    [hubFiles[1], panel],
    [hubFiles[2], message],
  ]) {
    assert.doesNotMatch(noFallback(code), /#[0-9a-fA-F]{3,8}/, `hex-цвет в ${file}`)
    assert.doesNotMatch(code, /word-break:\s*break-all/, `word-break: break-all в ${file}`)
  }

  assert.match(panel, /radial-gradient/)
  assert.match(
    panel,
    /--base-accent: var\(--timi-accent, var\(--color-accent\)\)/,
  )
  const panelBlock = panel.match(/\.timi-panel \{([\s\S]*?)\n\}/)
  assert.ok(panelBlock, 'нет корневого блока .timi-panel')
  assert.doesNotMatch(
    panelBlock[1],
    /@include glass/,
    'карточка снова на стоковом glass — градиентная оболочка потеряна',
  )

  const before = panel.match(/&::before \{([\s\S]*?)\n {2}\}/)
  assert.ok(before, 'нет ::before с градиентом в .timi-panel')
  assert.match(before[1], /position: absolute/)
  assert.match(before[1], /inset: var\(--card-halo-overscan\)/)
  assert.match(before[1], /filter: blur\(var\(--card-halo-blur\)\)/)
  assert.match(panel, /--card-halo-blur: 28px;/)
  assert.match(before[1], /z-index: -1/)
  assert.match(before[1], /pointer-events: none/)

  assert.match(panelBlock[1], /overflow: hidden/)
  assert.match(panelBlock[1], /background-color: var\(--glass-surface\)/)
  assert.match(
    panelBlock[1],
    /-webkit-backdrop-filter: var\(--glass-filter\);\s*\n\s*backdrop-filter: var\(--glass-filter\);/,
  )

  assert.match(
    panelBlock[1],
    /--card-rim:\s*var\(--base-accent\)/,
    'кромка карточки больше не чистый акцент',
  )
  const rimSoftShare = Number(
    panel.match(
      /--card-rim-soft:\s*color-mix\(in srgb,\s*var\(--base-accent\)\s+(\d+)%/,
    )?.[1] ?? NaN,
  )
  assert.ok(
    rimSoftShare >= 55 && rimSoftShare <= 85,
    `доля акцента в мягкой кромке вне 55–85%: ${rimSoftShare}`,
  )
  assert.match(before[1], /transparent 0%,\s*transparent 28%/)

  assert.match(message, /@include glass/)
  assert.doesNotMatch(message, /gradient/)
})

test('fix round 0012: living gradient — two compositor layers, transform/opacity only', async () => {
  const panel = await read(hubFiles[1])

  const before = panel.match(/&::before \{([\s\S]*?)\n {2}\}/)
  const after = panel.match(/&::after \{([\s\S]*?)\n {2}\}/)
  assert.ok(before, 'нет ::before в .timi-panel')
  assert.ok(after, 'нет ::after (второй световой слой) в .timi-panel')

  assert.match(panel, /--card-halo-overscan: -\d+%;/)
  for (const [name, layer] of [['::before', before[1]], ['::after', after[1]]]) {
    assert.match(layer, /position: absolute/, `${name}: не absolute`)
    assert.match(layer, /inset: var\(--card-halo-overscan\)/, `${name}: нет отрицательного выноса`)
    assert.match(layer, /z-index: -1/, `${name}: ореол не под содержимым`)
    assert.match(layer, /pointer-events: none/, `${name}: перехватывает тапы`)
    assert.match(layer, /filter: blur\(var\(--card-halo-blur\)\)/, `${name}: blur не статичным токеном`)
    assert.match(layer, /animation: timi-card-(breath|drift) var\(--card-(breath|drift)-duration\) ease-in-out infinite/, `${name}: нет бесконечной анимации`)
  }

  assert.match(before[1], /background-position: center/)
  assert.match(before[1], /background-size: 100% 100%/)
  assert.match(before[1], /background-repeat: no-repeat/)

  assert.match(after[1], /background-image: radial-gradient/)
  assert.match(after[1], /var\(--card-rim\)/)
  assert.match(after[1], /var\(--card-rim-soft\)/)
  assert.doesNotMatch(after[1], /#[0-9a-fA-F]{3,8}/)

  assert.match(panel, /--card-breath-duration: 16s;/)
  assert.match(panel, /--card-drift-duration: 22s;/)
  const breath = panel.match(/@keyframes timi-card-breath \{([\s\S]*?)\n\}/)
  const drift = panel.match(/@keyframes timi-card-drift \{([\s\S]*?)\n\}/)
  assert.ok(breath, 'нет keyframes дыхания timi-card-breath')
  assert.ok(drift, 'нет keyframes дрейфа timi-card-drift')

  for (const [name, frames] of [['breath', breath[1]], ['drift', drift[1]]]) {
    assert.doesNotMatch(
      frames,
      /(?:background-position|background-size|width|height|filter)\s*:/,
      `${name}: в keyframes не-compositor-ное свойство`,
    )
    assert.match(frames, /transform:/, `${name}: нет transform`)
  }
  assert.match(drift[1], /opacity:/, 'drift: нет пульса opacity')

  const numbers = (frames, re) => [...frames.matchAll(re)].map((m) => Number(m[1]))
  const scales = numbers(breath[1], /scale\(([\d.]+)\)/g)
  assert.ok(scales.length > 0 && Math.max(...scales) <= 1.06, `scale выше 1.06: ${scales}`)
  const translates = [...drift[1].matchAll(/translate3d\(\s*(-?[\d.]+)%\s*,\s*(-?[\d.]+)%/g)]
  for (const m of translates) {
    assert.ok(Math.abs(Number(m[1])) <= 6 && Math.abs(Number(m[2])) <= 6, `translate выше 6%: ${m[0]}`)
  }
  assert.ok(translates.length >= 3, 'дрейф не орбитальный (мало точек translate)')
  const rotates = numbers(drift[1], /rotate\((-?[\d.]+)deg\)/g)
  assert.ok(rotates.length > 0 && Math.max(...rotates.map(Math.abs)) <= 3, `rotate выше 3deg: ${rotates}`)
  const opacities = numbers(drift[1], /opacity:\s*([\d.]+)/g)
  assert.ok(opacities.length > 0 && Math.min(...opacities) >= 0.65, `opacity ниже 0.65: ${opacities}`)

  assert.match(
    panel,
    /\.timi-panel::before,\s*\.timi-panel::after \{\s*animation: none;/,
    'reduced-motion не гасит анимацию псевдослоёв',
  )
})

test('fix round 0013: chats in memory, switch and delete from the hub strip', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')

  assert.match(composable, /export interface TimiChat/)
  assert.match(composable, /const chats = ref<TimiChat\[\]>/)
  assert.match(composable, /const activeChatId = ref\(/)
  assert.match(composable, /const messages = computed\(\(\) => activeChat\.value\.messages\)/)
  assert.match(composable, /function setActiveMessages\(next: TimiMessage\[\]\)/)
  assert.match(composable, /function newChat\(\)/)
  assert.match(composable, /function switchChat\(id: string\)/)
  assert.match(composable, /function deleteChat\(id: string\)/)
  assert.match(composable, /const fresh: TimiChat = \{ id: `chat-\$\{chatSeq\+\+\}`, messages: \[\] \}/)

  assert.match(hub, /v-if="chats\.length > 1"/)
  assert.match(hub, /aria-label="Чаты Тими"/)
  assert.match(hub, /@click="switchChat\(chat\.id\)"/)
  assert.match(hub, /aria-label="Удалить чат"/)
  assert.match(hub, /@click\.stop="deleteChat\(chat\.id\)"/)
  assert.match(hub, /function chatTitle\(chat: TimiChat\): string/)

  assert.match(panel, /const \{ send, clear, newChat, messages, status, activeChatId[^}]*\} = useTimi\(\)/)
  assert.match(panel, /watch\(activeChatId, \(\) => \{\s*draft\.value = ''\s*narrowed\.value = false\s*\}\)/)
})

test('fix round 0013: chat strip classes in template and styles agree', async () => {
  const hub = await read(hubFiles[0])

  for (const cls of [
    'timi-hub__chats',
    'timi-hub__chat',
    'timi-hub__chat-open',
    'timi-hub__chat-kill',
  ]) {
    assert.match(hub, new RegExp(`class="${cls}`), `в разметке нет .${cls}`)
    assert.match(hub, new RegExp(`\\.${cls}[ ,{]`), `в стилях нет .${cls}`)
  }
})

test('fix round 0013: accent mixes red when discipline slips (hub-local only)', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')
  const accentUtils = await read('utils/accentColors.ts')

  assert.match(composable, /const DISCIPLINE_WINDOW_DAYS = 7/)
  assert.match(composable, /const DISCIPLINE_RED_MAX = 45/)
  assert.match(composable, /export function timiDisciplineRedMix\(\): number/)
  assert.match(composable, /0\.6 \* habitScore \+ 0\.4 \* flowScore/)
  assert.match(composable, /if \(!hasHabits && recent\.length === 0\) return 0/)

  assert.match(hub, /'--timi-accent': `color-mix\(in srgb, var\(--color-accent\)/)
  assert.match(hub, /var\(--color-error\)/)
  assert.match(hub, /refreshDisciplineMix\(\)/)
  assert.match(hub, /parseRgbOrHex\(errRaw\)/)
  assert.match(
    panel,
    /--base-accent: var\(--timi-accent, var\(--color-accent\)\)[\s\S]*?--card-rim-soft: color-mix\(in srgb, var\(--base-accent\) \d+%/,
  )
  assert.doesNotMatch(accentUtils, /timiDiscipline|--color-error/)
})

test('chips are gone from the product and from useTimi', async () => {
  const hub = await read(hubFiles[0])
  const composable = await read('composables/useTimi.ts')

  assert.doesNotMatch(hub, /TIMI_CHIPS/)
  assert.doesNotMatch(composable, /TIMI_CHIPS/)
})

test('timi hub uses Pero strings verbatim', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')
  const combined = `${hub}\n${panel}\n${composable}`

  const strings = [
    'Тими',
    'Спросите Тими…',
    'Ответ не сложился. Повторите попытку или напишите позже.',
    'задача',
    'задачи',
    'задач',
    'Новый чат',
    'Очистить чат',
    'Отправить',
  ]

  for (const line of strings) {
    assert.ok(combined.includes(line), `строка Перы не найдена дословно: «${line}»`)
  }
})

test('card keeps the 0004 dot track and reduced-motion respect', async () => {
  const panel = await read(hubFiles[1])

  assert.match(panel, /timi-panel__trail/)
  assert.match(panel, /is-typing/)
  assert.match(panel, /prefers-reduced-motion/)
})

test('useTimi talks to the agent endpoint and keeps durable memory', async () => {
  const source = await read('composables/useTimi.ts')
  const composable = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

  assert.match(composable, /\$fetch<\{[\s\S]*?\}>\('\/api\/ai\/act'/)
  assert.match(
    composable,
    /const snapshot = buildSnapshot\(\)/,
    'снимок для запроса обязан строиться вызовом buildSnapshot()',
  )
  assert.match(
    composable,
    /\n\s+snapshot,/,
    'построенный снимок обязан уходить полем snapshot в теле запроса на /api/ai/act',
  )
  assert.match(composable, /localMemory: memory\.value/)
  assert.doesNotMatch(composable, /TIMI_DEMO_REPLIES|replyIndex/)

  assert.match(composable, /MEMORY_PREFIX = 'cof-timi-memory'/)
  assert.match(composable, /function memoryKey\(owner: string\)/)
  assert.match(composable, /localStorage\.setItem\(memoryKey\(memoryOwner\)/)
  assert.match(composable, /readMemory\(owner\)/)
  assert.match(composable, /bindOwner\(currentOwner\(\)\)/)

  assert.match(composable, /options\?: TimiOption\[\]/)
  assert.match(composable, /actions\?: TimiActionReport\[\]/)
  assert.match(composable, /askOption/)
  assert.match(composable, /applyActions/)
})

test('navbar mobile branch mirrors the header look', async () => {
  const nav = await read('components/base/TheNavbar.vue')

  const mobileBlocks = [...nav.matchAll(/@include mobile \{([\s\S]*?)\n {2}\}/g)].map((m) => m[1])
  const island = mobileBlocks.find((block) => block.includes('board-tabbar-height'))
  assert.ok(island, 'нет мобильной ветки .nav-island с --board-tabbar-height')

  assert.match(island, /border-block-start: var\(--ui-border\)/)
  assert.match(island, /border-radius: var\(--radius-lg\) var\(--radius-lg\) 0 0/)
  assert.match(island, /background-color: var\(--glass-surface\)/)
  assert.doesNotMatch(island, /background-color: transparent/)
  assert.doesNotMatch(nav, /backdrop-filter:\s*none/)

  assert.match(nav, /background-color: var\(--board-toolbar-surface\)/)
  assert.match(nav, /@include nest-shell\(var\(--border-radius-pill\), var\(--space-2\)\)/)
})
