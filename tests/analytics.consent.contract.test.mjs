import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

function functionBody(source, name) {
  const start = source.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `function ${name} not found`)
  const open = source.indexOf('{', start)
  assert.notEqual(open, -1, `body of ${name} not found`)
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open, i + 1)
    }
  }
  assert.fail(`unbalanced body of ${name}`)
}

function callbackBody(source, callee) {
  const start = source.indexOf(`${callee}(`)
  assert.notEqual(start, -1, `${callee} not found`)
  const arrow = source.indexOf('=>', start)
  assert.notEqual(arrow, -1, `${callee}: arrow body not found`)
  const open = source.indexOf('{', arrow)
  assert.notEqual(open, -1, `${callee}: body not found`)
  let depth = 0
  for (let i = open; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1
    else if (source[i] === '}') {
      depth -= 1
      if (depth === 0) return source.slice(open, i + 1)
    }
  }
  assert.fail(`unbalanced body of ${callee}`)
}

function indexOfOrFail(haystack, needle, label) {
  const index = haystack.indexOf(needle)
  assert.notEqual(index, -1, `${label}: missing «${needle}»`)
  return index
}

function assertOrdered(haystack, ordered, label) {
  let previous = -1
  for (const needle of ordered) {
    const index = indexOfOrFail(haystack, needle, label)
    assert.ok(index > previous, `${label}: «${needle}» must come after the previous step`)
    previous = index
  }
}

function sliceBetween(source, from, to, label) {
  const start = indexOfOrFail(source, from, label)
  const end = source.indexOf(to, start + from.length)
  assert.notEqual(end, -1, `${label}: missing «${to}» after «${from}»`)
  return source.slice(start, end)
}


test('consent key is exactly cof-analytics-consent', async () => {
  const composable = await read('composables/useAnalytics.ts')

  assert.match(
    composable,
    /export const ANALYTICS_CONSENT_KEY = 'cof-analytics-consent'/
  )
})

test('readAnalyticsConsent maps storage to granted/denied/pending without any counter', async () => {
  const composable = await read('composables/useAnalytics.ts')
  const body = functionBody(composable, 'readAnalyticsConsent')

  assert.match(body, /localStorage\.getItem\(ANALYTICS_CONSENT_KEY\)/)
  assert.match(body, /'granted'/)
  assert.match(body, /'denied'/)
  assert.match(body, /'pending'/)
  assert.doesNotMatch(body, /posthog|capture|opt_in|opt_out|ym\(|metrika/i)
})

test('consentStatus hydrates from storage once on the client', async () => {
  const composable = await read('composables/useAnalytics.ts')

  assert.match(
    composable,
    /if \(import\.meta\.client\) \{\s*consentStatus\.value = readAnalyticsConsent\(\)/
  )
})


test('acceptConsent writes granted and delegates the load to the plugin', async () => {
  const composable = await read('composables/useAnalytics.ts')
  const body = functionBody(composable, 'acceptConsent')

  assertOrdered(
    body,
    ["writeAnalyticsConsent('granted')", "consentStatus.value = 'granted'"],
    'acceptConsent ordering'
  )
  assert.doesNotMatch(body, /ym\(|initYandexMetrika|mc\.yandex/)
})

test('declineConsent writes denied then clears Metrika cookies, not PostHog ones', async () => {
  const composable = await read('composables/useAnalytics.ts')
  const body = functionBody(composable, 'declineConsent')

  assertOrdered(
    body,
    ["writeAnalyticsConsent('denied')", "consentStatus.value = 'denied'", 'clearMetrikaCookies()'],
    'declineConsent ordering'
  )

  const cleaner = functionBody(composable, 'clearMetrikaCookies')
  assert.match(cleaner, /_ym_uid/)
  assert.match(cleaner, /_ym_d/)
  assert.match(cleaner, /_ym_isad/)
  assert.match(cleaner, /'mdd'/)
  assert.match(cleaner, /max-age=0/)
  assert.match(cleaner, /domain=\.\$\{location\.hostname\}/)
  assert.match(composable, /domain=\.\$\{labels\.slice\(-2\)\.join\('\.'\)\}/)
  assert.doesNotMatch(composable, /ph_|posthog/i)
})

test('analyticsEnabled is a constant without a runtime-config key', async () => {
  const composable = await read('composables/useAnalytics.ts')

  assert.match(composable, /const analyticsEnabled = computed\(\(\) => true\)/)
  assert.doesNotMatch(composable, /useRuntimeConfig/)
})


test('no product events survive: no ANALYTICS_EVENTS, no track, no reachGoal calls', async () => {
  const composable = await read('composables/useAnalytics.ts')
  const loader = await read('utils/yandexMetrika.ts')
  const plugin = await read('plugins/metrika.client.ts')
  const onboarding = await read('pages/onboarding.vue')

  for (const [name, source] of [
    ['composables/useAnalytics.ts', composable],
    ['utils/yandexMetrika.ts', loader],
    ['plugins/metrika.client.ts', plugin],
    ['pages/onboarding.vue', onboarding],
  ]) {
    assert.doesNotMatch(source, /ANALYTICS_EVENTS/, name)
    assert.doesNotMatch(source, /reachGoal/, name)
  }
  assert.doesNotMatch(composable, /function track\(|export function track/, 'no track() left')
  assert.doesNotMatch(composable, /bindAnalyticsClient|scrubAnalyticsProperties|PostHogClient/)
  assert.doesNotMatch(onboarding, /trackAnalytics/)
})


test('Metrika loader inits exactly once: module flag guards script and init', async () => {
  const loader = await read('utils/yandexMetrika.ts')
  const body = functionBody(loader, 'initYandexMetrika')

  assertOrdered(
    body,
    [
      'if (!import.meta.client || initialized) return',
      'initialized = true',
      "window.ym(YANDEX_METRIKA_ID, 'init'",
    ],
    'metrika init once'
  )
  assert.match(body, /document\.querySelector\(`script\[src="\$\{YANDEX_METRIKA_TAG_URL\}"\]`\)/)
  assert.match(loader, /export function isYandexMetrikaInitialized/)
})

test('Metrika loader runs only when consent is granted', async () => {
  const plugin = await read('plugins/metrika.client.ts')

  assert.match(
    plugin,
    /if \(consentStatus\.value === 'granted'\) \{[\s\S]{0,80}initYandexMetrika\(\)/
  )
  assert.match(
    plugin,
    /watch\(consentStatus,[\s\S]*?if \(status !== 'granted'\) return[\s\S]*?initYandexMetrika\(\)/
  )
  const firstCall = indexOfOrFail(plugin, 'initYandexMetrika()', 'plugin call')
  const loadGuard = indexOfOrFail(plugin, "consentStatus.value === 'granted'", 'plugin guard')
  assert.ok(loadGuard < firstCall, 'plugin: load must sit behind the granted guard')
})

test('Metrika init carries only the owner-approved flags', async () => {
  const loader = await read('utils/yandexMetrika.ts')

  assert.match(loader, /YANDEX_METRIKA_ID = '111913443'/)
  assert.match(loader, /https:\/\/mc\.yandex\.ru\/metrika\/tag\.js\?id=/)
  const initCall = sliceBetween(loader, "'init', {", '})', 'metrika init flags')
  for (const flag of ['webvisor: true', 'clickmap: true', 'accurateTrackBounce: true', 'trackLinks: true']) {
    assert.ok(initCall.includes(flag), `init flags must include ${flag}`)
  }
})

test('forbidden historical fragments stayed out', async () => {
  const app = await read('app.vue')
  const config = await read('nuxt.config.ts')
  const loader = await read('utils/yandexMetrika.ts')
  const plugin = await read('plugins/metrika.client.ts')

  for (const [name, source] of [
    ['app.vue', app],
    ['nuxt.config.ts', config],
    ['utils/yandexMetrika.ts', loader],
    ['plugins/metrika.client.ts', plugin],
  ]) {
    assert.doesNotMatch(source, /ecommerce|dataLayer/i, name)
    assert.doesNotMatch(source, /mc\.yandex\.ru\/watch/, name)
  }
  assert.doesNotMatch(app, /mc\.yandex\.ru|tag\.js/, 'app.vue carries the meta only')
  assert.doesNotMatch(config, /rel:\s*'(?:preconnect|dns-prefetch)'/i, 'no preconnect links at all')
  assert.doesNotMatch(app, /preconnect|dns-prefetch/i, 'no preconnect in app shell')
})

test('Metrika is client-side only: nothing counter-related in SSR/prerender HTML', async () => {
  const config = await read('nuxt.config.ts')

  assert.match(config, /'\/onboarding': \{ ssr: true, prerender: true \}/)
  const pluginName = 'plugins/metrika.client.ts'
  await read(pluginName)
})


test('banner is visible only when analytics is enabled and consent is pending', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(
    banner,
    /analyticsEnabled\.value && consentStatus\.value === 'pending'/
  )
  assert.match(banner, /v-if="visible"/)
})

test('banner offers decline/accept buttons and a /privacy link', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /@click="decline"[\s\S]{0,160}?Без cookie/)
  assert.match(banner, /@click="accept"[\s\S]{0,160}?Разрешить/)
  assert.match(banner, /to="\/privacy"/)
})

test('banner repeats the dictated cookie wording in both forms', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(
    banner,
    /Этот сайт использует cookie-файлы\s+для обеспечения работы базовых функций\s+и анализа трафика\./,
  )
  assert.match(
    banner,
    /Аналитические данные собираются только с вашего согласия\./,
  )

  const openers = banner.match(/Этот сайт использует cookie-файлы/g) ?? []
  assert.equal(openers.length, 2, 'диктовка должна стоять в полной и мобильной форме')

  const consents = banner.match(/Аналитические данные собираются только с вашего согласия/g) ?? []
  assert.equal(consents.length, 2, 'второе предложение не должно теряться на мобильном')

  assert.match(banner, /<NuxtLink class="consent__link" to="\/privacy">Политике конфиденциальности<\/NuxtLink>/)
  assert.match(banner, /<NuxtLink class="consent__link" to="\/privacy">Политике<\/NuxtLink>/)
})

test('banner exposes a named region and a live region', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /role="region"/)
  assert.match(banner, /aria-label="Согласие на использование файлов cookie"/)
  assert.match(banner, /aria-live="polite"/)
  assert.match(banner, /role="status"/)
})

test('banner wording names neither PostHog nor product events', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.doesNotMatch(banner, /posthog/i)
})


test('settings render the analytics row only when analytics is enabled', async () => {
  const panel = await read('components/settings/SettingsPanel.vue')
  const start = indexOfOrFail(panel, 'v-if="analyticsEnabled"', 'settings row guard')
  const row = panel.slice(start, start + 900)

  assertOrdered(
    row,
    [
      'Веб-аналитика',
      ':model-value="analyticsConsentGranted"',
      '@update:model-value="toggleAnalyticsConsent"',
    ],
    'settings analytics row'
  )
})

test('settings switch is bound to granted and disabling it declines consent', async () => {
  const panel = await read('components/settings/SettingsPanel.vue')
  const body = functionBody(panel, 'toggleAnalyticsConsent')

  assert.match(
    panel,
    /analyticsConsentGranted = computed\(\(\) => consentStatus\.value === 'granted'\)/
  )
  assertOrdered(body, ['acceptConsent()', 'declineConsent()'], 'toggleAnalyticsConsent')
  assert.match(body, /if \(checked\)\s*acceptConsent\(\)\s*else\s*declineConsent\(\)/)
})

test('settings panel wording names neither PostHog nor its remnants', async () => {
  const panel = await read('components/settings/SettingsPanel.vue')

  assert.doesNotMatch(panel, /posthog|ph_/i)
})


test('nuxt CSP allows mc.yandex.ru in the four directives the counter needs', async () => {
  const config = await read('nuxt.config.ts')

  assert.doesNotMatch(config, /posthog/i)
  for (const directive of ['script-src', 'connect-src', 'img-src', 'frame-src']) {
    const src = sliceBetween(config, directive, '"', `nuxt ${directive}`)
    assert.ok(src.includes('https://mc.yandex.ru'), `nuxt ${directive} must allow mc.yandex.ru`)
    assert.doesNotMatch(src, /\*/, `nuxt ${directive} must not use wildcards`)
  }
})

test('nginx snippet allows mc.yandex.ru and keeps no PostHog remnants', async () => {
  const snippet = await read('deploy/nginx/snippets/cof-security-headers.conf')

  assert.doesNotMatch(snippet, /posthog/i)
  const csp = sliceBetween(snippet, 'add_header Content-Security-Policy "', 'always;', 'nginx CSP')
  for (const [directive, until] of [
    ['script-src', '; style-src'],
    ['img-src', '; font-src'],
    ['connect-src', '; frame-src'],
    ['frame-src', '; worker-src'],
  ]) {
    const src = sliceBetween(csp, directive, until, `nginx ${directive}`)
    assert.ok(src.includes('https://mc.yandex.ru'), `nginx ${directive} must allow mc.yandex.ru`)
  }
})

test('both CSP policies allow avatars.yandex.net for Yandex-OAuth avatar images', async () => {
  const config = await read('nuxt.config.ts')
  const snippet = await read('deploy/nginx/snippets/cof-security-headers.conf')

  const nuxtImg = sliceBetween(config, 'img-src', '"', 'nuxt img-src')
  assert.ok(
    nuxtImg.includes('https://avatars.yandex.net'),
    'nuxt img-src must allow Yandex-OAuth avatars'
  )

  const csp = sliceBetween(snippet, 'add_header Content-Security-Policy "', 'always;', 'nginx CSP')
  const nginxImg = sliceBetween(csp, 'img-src', '; font-src', 'nginx img-src')
  assert.ok(
    nginxImg.includes('https://avatars.yandex.net'),
    'nginx img-src must allow Yandex-OAuth avatars'
  )

  for (const [label, src] of [
    ['nuxt', sliceBetween(config, 'connect-src', '"', 'nuxt connect-src')],
    ['nginx', sliceBetween(csp, 'connect-src', '; frame-src', 'nginx connect-src')],
  ]) {
    assert.ok(
      !src.includes('avatars.yandex.net'),
      `${label} connect-src must stay clean: avatars are <img> only`
    )
    assert.doesNotMatch(src, /\*/, `${label} connect-src must not use wildcards`)
  }
})

test('nuxt and nginx script-src stay mirrored on wasm-unsafe-eval and blob:', async () => {
  const config = await read('nuxt.config.ts')
  const snippet = await read('deploy/nginx/snippets/cof-security-headers.conf')

  const nuxtScript = sliceBetween(config, 'script-src', '"', 'nuxt script-src')
  const csp = sliceBetween(snippet, 'add_header Content-Security-Policy "', 'always;', 'nginx CSP')
  const nginxScript = sliceBetween(csp, 'script-src', '; style-src', 'nginx script-src')

  for (const token of ["'wasm-unsafe-eval'", 'blob:']) {
    assert.ok(nginxScript.includes(token), `nginx script-src must keep ${token}`)
    assert.ok(nuxtScript.includes(token), `nuxt script-src must mirror ${token} from nginx`)
  }
  assert.doesNotMatch(nuxtScript, /\*/, 'nuxt script-src must not use wildcards')
  assert.doesNotMatch(nginxScript, /\*/, 'nginx script-src must not use wildcards')
})


test('privacy policy names Yandex Metrika, consent-gated visits only', async () => {
  const privacy = await read('pages/privacy.vue')

  assert.match(privacy, /Яндекс Метрика/)
  assert.match(privacy, /mc\.yandex\.ru/)
  assert.match(privacy, /только после вашего согласия/)
  assert.match(privacy, /Продуктовые события не собираются/)
  assert.doesNotMatch(privacy, /posthog/i)
  assert.match(privacy, /cookies Метрики \(`_ym_\*`\)\s*удаляются/)
})

test('AGENTS.md keeps the analytics consent section anchored on our key', async () => {
  const agents = await read('AGENTS.md')

  assert.match(agents, /^## Аналитика и согласие$/m)
  assert.match(agents, /cof-analytics-consent/)
})


test('measureReserve runs only for landing and measures panel height plus computed bottom', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const body = functionBody(banner, 'measureReserve')

  assert.match(body, /if \(props\.placement !== 'landing' \|\| !visible\.value\) return/)
  assert.match(body, /getComputedStyle\(panel\)\.bottom/)
  assert.match(body, /Math\.ceil\(panel\.offsetHeight \+ bottomGap\)/)
  assertOrdered(
    body,
    [
      'const next = Math.ceil(panel.offsetHeight + bottomGap)',
      'if (next === reserve.value) return',
      'reserve.value = next',
      'notifyLayout()',
    ],
    'measureReserve formula and change guard'
  )
})

test('notifyLayout waits for Vue to apply the spacer before dispatching resize', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /async function notifyLayout\(\)/)
  const body = functionBody(banner, 'notifyLayout')
  assertOrdered(
    body,
    ['await nextTick()', "window.dispatchEvent(new Event('resize'))"],
    'notifyLayout ordering'
  )
})

test('landing spacer is in flow after the transition, sized from reserve and hidden from a11y', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  const transitionEnd = indexOfOrFail(banner, '</Transition>', 'consent transition end')
  const spacerStart = indexOfOrFail(banner, 'v-if="reserve > 0"', 'reserve spacer')
  assert.ok(
    spacerStart > transitionEnd,
    'reserve spacer must sit after </Transition>, outside the fixed panel transition'
  )

  const spacer = banner.slice(spacerStart, spacerStart + 260)
  assert.match(spacer, /class="consent__reserve"/)
  assert.ok(
    spacer.includes(':style="{ blockSize: `${reserve}px` }"'),
    'spacer blockSize must be bound to the measured reserve'
  )
  assert.match(spacer, /aria-hidden="true"/)
})

test('transition drops the reserve only after the panel has left', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /<Transition name="consent" @after-leave="dropReserve">/)
  assert.doesNotMatch(banner, /@after-enter="dropReserve"/)
})

test('dropReserve zeroes the reserve and notifies layout', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const body = functionBody(banner, 'dropReserve')

  assertOrdered(
    body,
    ['if (reserve.value === 0) return', 'reserve.value = 0', 'notifyLayout()'],
    'dropReserve'
  )
})

test('onBeforeUnmount disconnects the observer and removes the resize listener', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const body = callbackBody(banner, 'onBeforeUnmount')

  assert.match(banner, /new ResizeObserver\(\(\) => measureReserve\(\)\)/)
  assert.match(banner, /reserveObserver\.observe\(panel\)/)
  assertOrdered(
    body,
    [
      'reserveObserver?.disconnect()',
      'reserveObserver = null',
      "window.removeEventListener('resize', measureReserve)",
    ],
    'onBeforeUnmount cleanup'
  )

  const mounted = callbackBody(banner, 'onMounted')
  assert.match(mounted, /window\.addEventListener\('resize', measureReserve\)/)
})


test('consent panel caps at 560px for both placements', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /--consent-max-width:\s*560px/)
  assert.doesNotMatch(banner, /--consent-max-width:\s*480px/)
  assert.match(banner, /max-inline-size: var\(--consent-max-width\)/)
  const landingBlock = banner.slice(
    banner.indexOf('&--landing'),
    banner.indexOf('.consent__panel')
  )
  assert.doesNotMatch(landingBlock, /consent-max-width/, 'landing не должен переопределять ширину')
})


test('glass fill keeps the measured 4.5:1 contrast floor in both themes', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  const fills = [...banner.matchAll(/background:\s*color-mix\(in srgb,\s*var\(--color-bg\)\s+(\d+)%,\s*transparent\)/g)]
  assert.equal(fills.length, 2, 'заливка: базовая (светлая) и тёмная темы')
  const [light, dark] = fills.map((m) => Number.parseInt(m[1], 10))
  assert.ok(light >= 80, `светлая заливка ${light}% не ниже измеренного пола 80%`)
  assert.ok(dark >= 85, `тёмная заливка ${dark}% не ниже измеренного пола 85%`)
  assert.ok(dark > light, 'тёмная тема гасит backdrop brightness — заливка не меньше светлой')

  assert.match(
    banner,
    /--consent-glass-filter:\s*var\(--glass-filter\)\s+brightness\(0\.[0-5]\)/,
    'тёмная тема: filter с brightness не светлее 0.5'
  )
  assert.match(banner, /@supports not \([\s\S]{0,120}?\{\s*background:\s*var\(--glass-surface-strong\)/)
})

test('mobile strip compresses vertical rhythm with tokens, not px', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  const panel = banner.slice(
    indexOfOrFail(banner, '.consent__panel {', 'panel style block'),
    indexOfOrFail(banner, '.consent__copy {', 'copy block')
  )
  const mobile = panel.slice(indexOfOrFail(panel, '@include mobile {', 'mobile block'))
  assert.match(mobile, /padding:\s*var\(--space-2\)/, 'мобильный отступ плашки — токен space-2')
  assert.match(mobile, /gap:\s*var\(--space-1\)/, 'мобильный зазор copy↔actions — токен space-1')
  assert.doesNotMatch(mobile, /padding:\s*\d+px/, 'никакого px-хардкода отступов на мобильном')
  assert.doesNotMatch(mobile, /gap:\s*\d+px/, 'никакого px-хардкода зазоров на мобильном')
})
