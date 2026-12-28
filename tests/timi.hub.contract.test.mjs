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

test('timi hub is wired into pages/app.vue mobile branch only', async () => {
  const index = await read('pages/app.vue')

  assert.match(index, /<LazyTimiAccessGate v-else-if="isMobileViewport" @ready="markMobilePageReady" \/>/)
  assert.doesNotMatch(index, /mobileStartCanvas|mobileCanvasStart/)
  assert.match(index, /const showBoardStart = computed\(\(\) => !isMobileViewport\.value/)
  assert.doesNotMatch(await read(hubFiles[0]), /canStartBoard|Новая доска|\.addBoard\(/)
  assert.match(index, /<LazyBranchFlow v-else\b/)
  assert.match(index, /ref\(import\.meta\.client && isMobileViewportNow\(\)\)/)
  assert.match(index, /isMobileViewport\.value = isMobileViewportNow\(\)/)
  assert.match(index, /addEventListener\('resize', checkViewport\)/)
  assert.match(index, /removeEventListener\('resize', checkViewport\)/)

  const pages = (await readdir(join(root, 'pages'))).filter((name) => name.endsWith('.vue'))
  for (const page of pages) {
    if (page === 'app.vue') continue
    const source = await read(`pages/${page}`)
    assert.doesNotMatch(source, /TimiHub/, `TimiHub замечен в pages/${page}`)
  }
})

test('cold mobile app waits for restoration and a mounted page before revealing navigation', async () => {
  const app = await read('app.vue')
  const launch = await read('components/base/AppLaunchScreen.vue')
  const index = await read('pages/app.vue')
  const hub = await read(hubFiles[0])
  assert.match(app, /initialMobileAppRoute && route\.path === '\/app'/)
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
  assert.match(hub, /defineEmits<\{ ready: \[\](?:; close: \[\])? \}>\(\)/)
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

test('card top row keeps eraser to clear without a new chat action, send sits at the field bottom', async () => {
  const panel = await read(hubFiles[1])

  assert.match(panel, /aria-label="Очистить чат"\s*\n\s*@click\.stop="handleClear"/)
  assert.match(
    panel,
    /function handleClear\(\) \{\s*draft\.value = ''\s*narrowed\.value = false\s*clear\(\)/,
  )

  assert.match(panel, /@keydown\.enter\.exact="handleComposerEnter"/)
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

  assert.match(panel, /import ArrowUp from 'lucide-vue-next\/dist\/esm\/icons\/arrow-up\.js'/)
  const body = panel.match(/<div class="timi-panel__body"[^>]*>([\s\S]*?)\n {4}<\/div>/)
  assert.ok(body, 'нет тела панели .timi-panel__body')
  assert.match(body[1], /timi-panel__send[\s\S]*?<ArrowUp :size="16"/)
  assert.match(body[1], /v-if="status === 'typing'"[\s\S]+?aria-label="Отменить ответ"[\s\S]+?@click\.stop="cancel"[\s\S]+?<rect x="2" y="3" width="12" height="10" rx="2"/)
})

test('board composer preserves inline errors and shows actual busy phases in its scrolling content', async () => {
  const panel = await read(hubFiles[1])
  const hub = await read(hubFiles[0])

  assert.match(hub, /<TimiDockStatus\s+v-else-if="showDockResult/)
  assert.match(hub, /status\.value !== 'typing' && \(status\.value === 'error' \|\| messages\.value\.at\(-1\)\?\.role !== 'agent'\)/)
  assert.match(hub, /<TimiDockProgress\s+v-if="showDockProgress"[\s\S]*?:phase="phase"[\s\S]*?:label="progressLabel"/)
  assert.match(hub, /<TimiChoices\s+v-if="showDockChoices"\s+flat/)
  assert.match(hub, /@choose="composer\?\.choose\(\$event\)"/)
  assert.match(hub, /\.timi-hub__dock-content \{[\s\S]*?overflow-y: auto;/)
  assert.match(hub, /:dock-notice="dockNotice"/)
  assert.match(panel, /\.timi-panel\.is-docked \.timi-panel__composer-field \{[^}]*display: grid;/)
  assert.match(panel, /showDockNotice = computed\(\(\) => !!props\.docked && !!props\.dockNotice && !draft\.value\)/)
  assert.match(panel, /timi-panel__inline-notice[\s\S]+?\{\{ showDockNotice \? dockNotice : '' \}\}/)
  assert.match(panel, /\.timi-panel__inline-notice \{\s*display: flex;\s*align-items: center;[\s\S]*?> span \{\s*min-inline-size: 0;\s*overflow: hidden;\s*text-overflow: ellipsis;\s*white-space: nowrap;/)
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

  assert.match(panel, /:disabled="isClearDisabled"/)
  assert.match(panel, /:aria-disabled="isClearDisabled"/)
  assert.match(panel, /const isClearDisabled = computed\(\(\) => messages\.value\.length === 0 \|\| \(props\.mobileWorkspace && status\.value === 'typing'\)\)/)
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
  assert.match(send[1], /inline-size: var\(--timi-send-size\)/)
  assert.match(send[1], /block-size: var\(--timi-send-size\)/)
  assert.match(send[1], /border-radius: var\(--radius-full\)/)
  assert.match(send[1], /--timi-send-size: var\(--touch-target\)/)
  assert.match(panel, /--timi-dock-action-size: var\(--space-8\)/)
  assert.match(panel, /@media \(pointer: coarse\) \{\s*--timi-dock-action-size: var\(--touch-target\)/)
  assert.match(panel, /\.dock-action,\s*\.timi-panel__send \{[^}]*inline-size: var\(--timi-dock-action-size\);[^}]*block-size: var\(--timi-dock-action-size\)/)
  assert.match(panel, /\.dock-action \{\s*--timi-avatar-token-size: var\(--timi-dock-action-size\)/)
  assert.match(panel, /padding-inline: var\(--timi-dock-action-inset\)/)
  assert.match(send[1], /&:disabled \{\s*background: var\(--color-surface-2\)/)
  assert.match(panel, /<AppButton\s+v-else\s+type="button" variant="primary" icon-only\s+class="timi-panel__send"/)
})

test('canvas title is a call-to-action to Timi: ten verbatim lines, day of year mod 10', async () => {
  const composable = await read('composables/useTimi.ts')
  const hub = await read(hubFiles[0])

  const phrases = [
    'Спросите Тими, с чего начать сегодня',
    'Расскажите Тими о задаче — он разложит её по шагам',
    'Спросите Тими, когда лучше выделить время на привычки',
    'Спросите Тими, что можно перенести на завтра',
    'Спросите Тими, что осталось до следующего этапа',
    'Подведите итоги недели вместе с Тими',
    'Спросите Тими, как начать сложную задачу',
    'Попросите Тими упростить большой план',
    'Спросите Тими, у каких задач скоро истечёт срок',
    'Перечислите дела, и Тими составит список задач',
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
  assert.doesNotMatch(hub, /timi-hub__bar-name|<h2[^>]*>Агент Тими/)
  assert.match(hub, /<header v-if="!isMobile" class="timi-hub__bar">/)
  assert.match(hub, /setHours\(24, 0, 0, 0\)/)
})

test('fix round 0016: the call-to-action hides once the talk starts, agent replies are signed', async () => {
  const hub = await read(hubFiles[0])
  const message = await read(hubFiles[2])

  assert.match(hub, /<header v-if="!messages\.length \|\| voiceActive" class="timi-hub__head">/)

  assert.match(
    message,
    /<span v-if="message\.role === 'agent'" class="timi-message__sign">\s*<TimiAvatar :size="mobileWorkspace \? 24 : 16" :spin="[^"]+" :thinking="regenerating" \/>\s*<span v-if="!mobileWorkspace">Тими<\/span>\s*<\/span>/,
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

test('mobile menu is controlled by the composer handle and vertical swipes, not by sending', async () => {
  const store = await read('stores/ui.store.ts')
  const nav = await read('components/base/TheNavbar.vue')
  const panel = await read(hubFiles[1])
  const hub = await read(hubFiles[0])

  assert.match(store, /const mobileMenuHidden = ref\(false\)/)
  assert.match(store, /function setMobileMenuHidden\(value: boolean\)/)
  assert.match(store, /omit: TRANSIENT_UI_KEYS/)
  assert.match(store, /TRANSIENT_UI_KEYS = \['showAiAgent', 'mobileMenuHidden', 'pendingNavTarget', 'sidebarHovered'\]/)

  assert.doesNotMatch(hub, /setMobileMenuHidden\(true\)/)
  assert.match(hub, /setMobileMenuHidden\(false\)/)
  assert.match(panel, /@click\.stop="toggleWorkspaceNavigation"/)
  assert.match(panel, /return props\.mobileWorkspace \? 26 :/)
  assert.match(panel, /props\.mobileWorkspace && keyboardOpen\.value\) return/)

  assert.match(nav, /const navigationHidden = computed\(\(\) => isMobile\.value && uiStore\.mobileMenuHidden\)/)
  assert.match(nav, /'is-hidden': navigationHidden/)
  assert.match(nav, /:aria-hidden="navigationHidden \? 'true' : undefined"/)
  assert.match(nav, /class="nav-track" :inert="navigationHidden"/)
  assert.match(nav, /:tabindex="navigationHidden \? -1 : undefined"/)
  assert.match(nav, /@click\.capture="restoreHiddenMenu"/)
  const hidden = nav.match(/&\.is-hidden \{([\s\S]*?)\n {4}\}/)
  assert.ok(hidden, 'нет ветки .is-hidden в мобильной стилизации навбара')
  assert.match(hidden[1], /transform: translateY\(calc\(100% - var\(--space-5\)\)\)/)
  assert.match(hidden[1], /opacity: 1/)
  assert.match(hidden[1], /visibility: visible/)
  assert.match(hidden[1], /visibility 0s linear var\(--duration-normal\)/)
  assert.match(hidden[1], /--ease-emphasized/)
  assert.doesNotMatch(nav, /transition:\s*all/)

  assert.match(panel, /@touchstart\.passive="onTouchStart"/)
  assert.match(panel, /@touchend="onTouchEnd"/)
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

test('timi hub paints with tokens only and keeps focus visible', async () => {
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

  assert.match(panel, /--base-accent: var\(--timi-accent, var\(--color-accent\)\)/)
  const panelBlock = panel.match(/\.timi-panel \{([\s\S]*?)\n\}/)
  assert.ok(panelBlock)
  assert.match(panelBlock[1], /overflow: hidden/)
  assert.match(panelBlock[1], /@include ui-clear-glass;/)
  assert.doesNotMatch(panel, /&:focus-within\s*\{\s*border-color:/)
  assert.match(panel, /\.timi-panel__input:focus-visible \{\s*box-shadow: none;/)
  assert.match(message, /var\(--glass-surface\)/)
  assert.doesNotMatch(message, /gradient/)
})

test('mobile lens and desktop indicator only pulse while typing and respect reduced motion', async () => {
  const panel = await read(hubFiles[1])
  assert.doesNotMatch(panel, /radial-gradient|--card-halo|timi-card-(breath|drift)/)
  assert.match(panel, /'is-thinking': status === 'typing'/)
  assert.match(panel, /&\.is-thinking \{\s*border-color: var\(--base-accent\);\s*box-shadow:/)
  assert.equal(panel.match(/animation:[^;]*infinite/g)?.length, 2)
  assert.match(panel, /&\.is-thinking\.is-motion-enabled \.timi-panel__lens \{\s*animation: timi-lens-pulse [^;]*infinite/)
  assert.match(panel, /\.timi-panel\.is-mobile-workspace\.is-thinking\.is-motion-enabled \.timi-panel__lens \{\s*animation: none/)
  assert.match(panel, /&\.is-typing \.timi-panel__runner \{\s*opacity: 1;\s*animation: timi-runner [^;]*infinite;/)
  for (const [, body] of panel.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)) {
    for (const [, property] of body.matchAll(/^\s*([\w-]+):/gm)) {
      assert.ok(['transform', 'opacity'].includes(property), property)
    }
  }
  assert.match(panel, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.timi-panel__trail\.is-typing \.timi-panel__runner \{\s*animation: none;\s*transform: none;\s*inline-size: 100%;/)
})

test('one continuous chat: no switcher, creation or deletion controls', async () => {
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  const composable = await read('composables/useTimi.ts')
  assert.doesNotMatch(hub, /Чаты Тими|switchChat|deleteChat|timi-hub__chat/)
  assert.doesNotMatch(panel, /Новый чат|handleRestart|newChat/)
  assert.doesNotMatch(composable, /function (newChat|switchChat|deleteChat)\(/)
  assert.match(composable, /const latest = response.chats\[0\]/)
  assert.match(composable, /chats.value = \[restored\]/)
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
    /--base-accent: var\(--timi-accent, var\(--color-accent\)\)[\s\S]*?&\.is-thinking \{[^}]*box-shadow: [^;]*color-mix\(in srgb, var\(--base-accent\) \d+%/,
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

  assert.match(composable, /\$fetch<ChatResponse>\('\/api\/ai\/act'/)
  assert.match(
    composable,
    /const snapshot = \{\s*\.\.\.buildTimiSnapshot\(activeBoardOnly, accountOnly, card\?\.kind === 'task' \? card\.id : undefined, card\),\s*\.\.\.\(card \? \{ selectedCard: card \} : \{\}\)/,
    'снимок запроса включает контекст доски и выбранную карточку при наличии',
  )
  assert.match(
    composable,
    /\n\s+snapshot,/,
    'построенный снимок обязан уходить полем snapshot в теле запроса на /api/ai/act',
  )
  assert.doesNotMatch(composable, /localMemory: memory\.value/)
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
  assert.match(nav, /\.nav-island \{\s*@include board-chrome-surface;/)
  assert.doesNotMatch(island, /background-color: transparent/)
  assert.doesNotMatch(nav, /backdrop-filter:\s*none/)

  assert.match(nav, /@include board-toolbar-shell/)
  const mixins = await read('assets/styles/mixins.scss')
  assert.match(mixins, /@mixin board-toolbar-shell[\s\S]*?@include nest-shell\(var\(--border-radius-pill\), var\(--island-pad-block\)\)/)
  assert.match(mixins, /@mixin board-chrome-surface[^}]*@include ui-matte-surface\(var\(--board-toolbar-surface\)\)/)
})

test('desktop and mobile Timi keep the same dialogue', async () => {
  const panel = await read('components/ai/TimiPanel.vue')
  const hub = await read('components/ai/TimiHub.vue')
  assert.match(panel, /return isMobile\.value \? firstUserMessage\.value\?\.text \?\? '' : ''/)
  assert.match(hub, /void loadHistory\(\)/)
  assert.match(hub, /v-for="\(message, index\) in messages"/)
})


test('mobile hero is interactive and moves from the empty view to the reply avatar on first send', async () => {
  const orb = await read('components/ai/TimiHeroOrb.vue')
  const hub = await read(hubFiles[0])
  const panel = await read(hubFiles[1])
  assert.match(orb, /setPointerCapture\(event\.pointerId\)/)
  assert.match(orb, /@pointercancel="release"/)
  assert.match(orb, /!reduced\?\.matches && !document\.hidden/)
  assert.match(orb, /cancelAnimationFrame\(frame\)/)
  assert.match(hub, /<header v-if="!messages\.length \|\| voiceActive" class="timi-hub__head">[\s\S]+?<TimiHeroOrb ref="sphere" :animated="settings\.animationsEnabled" :mode="voiceMode"/)
  assert.match(hub, /v-show="!voiceActive"\s*ref="feedEl"/)
  assert.match(hub, /@speech-beat="sphere\?\.speechBeat\(\$event\)"/)
  assert.match(hub, /@first-send="launchOrb"/)
  assert.match(hub, /const target = typingOrb\.value\?\.getBoundingClientRect\(\)/)
  assert.match(panel, /if \(props\.mobileWorkspace && !messages\.value\.length\) emit\('firstSend'\)/)
})

test('mobile Timi edits in the composer, copies either role and refreshes only the requested reply', async () => {
  const hub = await read(hubFiles[0])
  const message = await read(hubFiles[2])
  assert.match(message, /navigator\.clipboard\.writeText\(props\.message\.text\)/)
  assert.match(message, /role="alert">Не удалось скопировать/)
  assert.match(message, /!props\.message\.photo && !props\.message\.queued/)
  assert.match(hub, /composer\.value\?\.startEdit\(id, text\)/)
  assert.match(hub, /@regenerate="regenerateReply\(message\.id\)"/)
  assert.match(hub, /:can-regenerate="!isDemo && !message\.failed [^"]*hasPrompt\(index\)"/)
  assert.match(hub, /:can-retry="message\.failed && index === messages\.length - 1 && hasPrompt\(index\) && !demoBlocked"/)
  assert.match(hub, /!prompt\.photo && !prompt\.queued/)
})

test('free accounts can open the chat; only the exhausted composer shows subscription fog', async () => {
  const gate = await read('components/ai/TimiAccessGate.vue')
  assert.match(gate, /auth\.isAuthenticated \|\| access\.isDemo/)
  assert.doesNotMatch(gate, /SubscriptionFog|hasAccess/)
  const panel = await read(hubFiles[1])
  assert.match(panel, /v-if="demoExhausted && status !== 'typing' && panelMode === 'ask'"[\s\S]*?<SubscriptionFog feature="timi" compact/)
})

test('mobile web composer and attachment tray follow Expo without bypassing the photo entitlement', async () => {
  const panel = await read(hubFiles[1])
  const attachments = await read('components/ai/TimiAttachments.vue')
  const hub = await read(hubFiles[0])
  assert.match(panel, /v-if="mobileWorkspace" ref="addAttachmentEl"/)
  assert.match(panel, /<TimiAttachments v-if="tray" v-model="attachment"/)
  assert.match(panel, /<TimiAttachments v-if="attachment" preview-only/)
  assert.match(panel, /:photos="allowMedia && !pendingCard"/)
  assert.match(panel, /if \(!allowMedia\.value \|\| pendingCard\.value\) return/)
  assert.doesNotMatch(panel, /if \(file && isTimiDemo\.value\) return/)
  assert.match(panel, /@dismiss="closeAttachmentTray"/)
  assert.match(attachments, /<span>Выбрать текстовый файл<small>TXT, MD, CSV, JSON · до 1600 символов<\/small><\/span>/)
  assert.match(attachments, /:disabled="loading \|\| !photos"[\s\S]*?<span>Выбрать фото/)
  assert.match(attachments, /v-if="loading" class="sr-only" role="status"/)
  assert.match(attachments, /previewOnly && attachment/)
  assert.match(panel, /background: transparent;\s*-webkit-backdrop-filter: var\(--glass-agent-filter\);/)
  assert.match(await read('assets/styles/tokens/_colors.scss'), /--glass-agent-filter: blur\(80px\);/)
  assert.match(panel, /var\(--timi-lens-accent\) 26%, transparent\),[\s\S]*?18%, transparent\) 53%,[\s\S]*?24%, transparent\)/)
  assert.match(panel, /border-color: var\(--color-accent\);\s*background: transparent;/)
  assert.match(panel, /@transitionrun.self="followPanelTransition"/)
  assert.match(panel, /function followPanelTransition[\s\S]*?requestAnimationFrame\(frame\)/)
  assert.match(panel, /watch\(inputText, \(\) => nextTick\(resizeField\)\)/)
  assert.match(panel, /COMPOSER_VOICE_HOLD_MS = 320/)
  assert.match(panel, /pointer\.started && voice\.mode\.value === 'listening'/)
  assert.match(hub, /margin-block-end: var\(--timi-reserved-dock\);[\s\S]*?padding-inline: var\(--space-1\);/)
  assert.match(panel, /<SubscriptionFog feature="timi" compact/)
})
test('mobile Timi measures its actual composer overlap and preserves a pinned feed through viewport changes', async () => {
  const panel = await read(hubFiles[1])
  const hub = await read(hubFiles[0])
  assert.match(hub, /box\.bottom - composerTop/)
  assert.match(hub, /geometryChanged[\s\S]*?pinFeedBottom\(\)/)
  assert.match(hub, /hubResizeObserver = new ResizeObserver\(refreshComposerInset\)/)
  assert.match(hub, /margin-block-end: var\(--timi-reserved-dock\);/)
  assert.doesNotMatch(hub, /--timi-underlap/)
  assert.match(panel, /layoutHeight - height - viewport\.offsetTop/)
  assert.match(panel, /window\.addEventListener\('orientationchange', onOrientationChange\)/)
  assert.match(panel, /window\.removeEventListener\('orientationchange', onOrientationChange\)/)
  assert.match(panel, /visualHeight \?/)
  assert.match(panel, /is-keyboard-compact/)
  assert.doesNotMatch(panel, /function onFieldBlur\(\) \{[\s\S]{0,80}keyboardOpen\.value = false/)
})

test('coarse landscape phone stays in mobile Timi without switching regular tablets or desktop', async () => {
  const helper = await read('utils/mobileViewport.ts')
  const layout = await read('composables/useMobileLayout.ts')
  const pages = await read('pages/app.vue')
  const nav = await read('components/base/TheNavbar.vue')
  const sass = await read('assets/styles/mixins.scss')
  assert.match(helper, /max-device-width: 500px/)
  assert.match(helper, /max-device-height: 500px/)
  assert.match(helper, /pointer: coarse/)
  assert.match(helper, /window\.matchMedia\(MOBILE_VIEWPORT_MEDIA\)/)
  assert.match(layout, /isMobileViewportNow\(\)/)
  assert.match(pages, /isMobileViewport\.value = isMobileViewportNow\(\)/)
  assert.match(nav, /isMobile\.value = isMobileViewportNow\(\)/)
  assert.match(sass, /@mixin desktop \{[\s\S]*?not \(\(max-width: 1100px\)/)
  assert.match(sass, /@mixin mobile \{[\s\S]*?max-device-height: 500px/)
})

test('mobile image attachments have no separate backing and are resized locally below the body cap', async () => {
  const attachment = await read('components/ai/TimiAttachments.vue')
  assert.match(attachment, /\.attachments \{[\s\S]*?border: 0;[\s\S]*?background: transparent;/)
  assert.match(attachment, /MAX_PHOTO_BYTES = 740_000/)
  assert.match(attachment, /MAX_SOURCE_BYTES = 20 \* 1024 \* 1024/)
  assert.match(attachment, /canvas\.toBlob\(resolve, 'image\/jpeg', quality\)/)
  assert.match(attachment, /URL\.revokeObjectURL\(localUrl\)/)
  assert.match(attachment, /const url = await preparePhoto\(file\)/)
})

test('new response growth and real work stages keep the latest chat message above its composer', async () => {
  const hub = await read('components/ai/TimiHub.vue')
  const state = await read('composables/useTimi.ts')
  const renderer = await read('components/ai/TimiResponseText.vue')
  assert.match(hub, /current\.scrollTop = current\.scrollHeight[\s\S]*?if \(feedPinFrame\) return/)
  assert.match(hub, /new MutationObserver\(\(\) => pinFeedBottom\(\)\)/)
  assert.match(hub, /messages\.value\.at\(-1\)\?\.text/)
  assert.match(hub, /scroll-padding-block-end: var\(--space-3\)/)
  assert.match(hub, /search: Search[\s\S]*?sources: BookOpenCheck, plan: ListChecks, tools: ClipboardCheck, apply: Pencil/)
  assert.match(state, /case 'plan': return 'Составляю план…'/)
  assert.doesNotMatch(state, /Жду ответ модели|Ищу ответ модели/u)
  assert.match(state, /url\.protocol === 'https:' && !url\.username && !url\.password/)
  assert.match(renderer, /source\.url,[\s\S]*?source\.imageUrl/)
  assert.doesNotMatch(renderer, /<img[^>]+source\.imageUrl/)
})

test('rich responsive response, explicit verified links and contextual widgets use safe semantic components', async () => {
  const text = await read('components/ai/TimiResponseText.vue')
  const parts = await read('components/ai/TimiTextParts.vue')
  const message = await read('components/ai/TimiMessage.vue')
  const dock = await read('components/ai/TimiDockStatus.vue')
  const hub = await read('components/ai/TimiHub.vue')
  const panel = await read('components/ai/TimiPanel.vue')
  assert.match(text, /NOTE: \{ icon: Info[\s\S]*?TIP: \{ icon: Lightbulb[\s\S]*?CAUTION: \{ icon: AlertTriangle/)
  assert.match(parts, /rel="noopener noreferrer"/)
  assert.doesNotMatch([text, parts].join('\n'), /v-html|text-decoration:\s*underline/)
  assert.match(message, /<TimiResponseText[^>]+:sources="message.sources"/)
  assert.doesNotMatch([message, dock].join('\n'), /<TimiSources|timi-sources/)
  assert.match(dock, /<TimiResponseText[^>]+:sources="sources"/)
  assert.match(dock, /<TimiLiveWidgets v-if="liveWidget/)
  assert.match(hub, /:live-widget="lastDockMessage\?\.liveWidget"/)
  assert.doesNotMatch(hub, /:hide-widget=/)
  assert.doesNotMatch(panel, /<TimiWidget v-else-if="response.widget"/)
})
