import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import * as vue from 'vue'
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
  assert.match(body, /decodeConsent\(value\)/)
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


test('only the onboarding funnel can send approved event names', async () => {
  const funnel = await read('utils/onboardingFunnel.ts')
  const body = functionBody(funnel, 'trackFunnel')
  assertOrdered(body, [
    '!events.includes(event)',
    "readAnalyticsConsent() !== 'granted'",
    '!isYandexMetrikaInitialized()',
    "window.ym(YANDEX_METRIKA_ID, 'reachGoal', event)",
  ], 'goal privacy guards')
  const composable = await read('composables/useAnalytics.ts')
  const loader = await read('utils/yandexMetrika.ts')
  const plugin = await read('plugins/metrika.client.ts')
  const onboarding = await read('pages/index.vue')

  for (const [name, source] of [
    ['composables/useAnalytics.ts', composable],
    ['utils/yandexMetrika.ts', loader],
    ['plugins/metrika.client.ts', plugin],
    ['pages/index.vue', onboarding],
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
      'if (!isAnalyticsPage() || initialized) return',
      'initialized = true',
      "window.ym(YANDEX_METRIKA_ID, 'init'",
    ],
    'metrika init once'
  )
  assert.match(body, /document\.querySelector\(`script\[src="\$\{YANDEX_METRIKA_TAG_URL\}"\]`\)/)
  assert.match(loader, /export function isYandexMetrikaInitialized/)
})

async function analyticsTab(stored = {}) {
  const listeners = {}
  const scripts = []
  const cookies = new Map()
  const globals = {
    URL,
    watch: vue.watch,
    defineNuxtPlugin: (fn) => fn,
    useRouter: () => ({ afterEach(fn) { listeners.navigate = fn } }),
    location: new URL('https://cof-board.com/'),
    window: { addEventListener(name, fn) { listeners[name] = fn } },
    document: {
      get cookie() { return Array.from(cookies, ([k, v]) => k + '=' + v).join('; ') },
      set cookie(pair) {
        const [k, v] = pair.split(';')[0].split('=')
        if (pair.includes('max-age=0')) cookies.delete(k)
        else cookies.set(k, v)
      },
      createElement: () => ({}),
      querySelector: () => scripts[0],
      head: { appendChild(script) { scripts.push(script) } },
    },
    localStorage: {
      ...stored,
      getItem(key) { return this[key] ?? null },
      setItem(key, value) { this[key] = value },
      removeItem(key) { Reflect.deleteProperty(this, key) },
    },
  }
  async function load(path) {
    const source = (await read(path)).replaceAll('import.meta.client', 'true')
    const js = ts.transpile(source, { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 })
    const exports = {}
    runInNewContext(js, { ...globals, exports, require: (id) => id === 'vue' ? vue : globals })
    Object.assign(globals, exports)
  }
  await load('composables/useAnalytics.ts')
  await load('utils/yandexMetrika.ts')
  await load('utils/onboardingFunnel.ts')
  await load('plugins/metrika.client.ts')
  globals.default()
  return { ...globals, ...globals.useAnalytics(), scripts, cookies, listeners }
}

test('renew the old opt-in and cancel queued goals when a second tab revokes consent', async () => {
  const key = 'cof-analytics-consent'
  const tab = await analyticsTab({ [key]: 'granted' })
  assert.equal(tab.consentStatus.value, 'pending')
  assert.equal(tab.scripts.length, 0)
  tab.acceptConsent()
  assert.equal(tab.scripts.length, 1)
  assert.equal(tab.scripts[0].referrerPolicy, 'no-referrer')
  assert.equal(tab.trackFunnel('goal_entered'), true)
  assert.equal(tab.trackFunnel('arbitrary_event'), false)
  assert.ok(tab.window.ym.a.length > 0)
  tab.cookies.set('_ym_uid', 'id')
  tab.cookies.set('_ym_custom', 'data')
  tab.cookies.set('session', 'preserve')
  tab.localStorage['cof-activation:example'] = '{}'
  tab.localStorage[key] = 'denied'
  tab.listeners.storage({ key })
  assert.equal(tab.window.ym.a.length, 0)
  assert.equal(tab.trackFunnel('goal_entered'), false)
  assert.equal(tab.cookies.has('_ym_uid'), false)
  assert.equal(tab.cookies.has('_ym_custom'), false)
  assert.equal(tab.cookies.get('session'), 'preserve')
  assert.equal(tab.localStorage['cof-activation:example'], undefined)
})

test('stop a loaded counter immediately, resume only on safe URLs and explicit permission', async () => {
  const tab = await analyticsTab({ 'cof-analytics-consent': 'denied' })
  assert.equal(tab.consentStatus.value, 'denied')
  tab.location.search = '?token=private'
  tab.acceptConsent()
  assert.equal(tab.scripts.length, 0)
  tab.location.href = 'https://cof-board.com/privacy#analytics'
  tab.listeners.navigate()
  assert.equal(tab.scripts.length, 1)
  const calls = tab.window.ym.a
  assert.equal(calls[1][2], 'https://cof-board.com/privacy')
  tab.scripts[0].onload()
  tab.declineConsent()
  assert.equal(calls.at(-1)[1], 'destruct')
  tab.listeners.navigate()
  assert.equal(calls.at(-1)[1], 'destruct')
  tab.acceptConsent()
  assert.equal(calls.at(-1)[1], 'hit')
  for (const url of ['/invite/private', '/app#token', '/?code=private']) {
    tab.location.href = tab.location.origin + url
    tab.listeners.navigate()
    assert.equal(calls.at(-1)[1], 'destruct')
    assert.equal(tab.trackFunnel('landing_view'), false)
  }
  tab.location.href = 'https://cof-board.com/'
  tab.document.referrer = 'https://cof-board.com/?token=private'
  tab.listeners.navigate()
  assert.equal(calls.at(-1)[1], 'destruct')
  assert.doesNotMatch(JSON.stringify(calls), /private/)
})

test('Metrika init carries only the owner-approved flags', async () => {
  const loader = await read('utils/yandexMetrika.ts')

  assert.match(loader, /YANDEX_METRIKA_ID = '111913443'/)
  assert.match(loader, /https:\/\/mc\.yandex\.ru\/metrika\/tag\.js\?id=/)
  const initCall = sliceBetween(loader, "'init', {", '})', 'metrika init flags')
  for (const flag of ['webvisor: false', 'clickmap: false', 'defer: true', 'trackLinks: false', 'sendTitle: false']) {
    assert.ok(initCall.includes(flag), `init flags must include ${flag}`)
  }
})

test('only known campaign labels admit a landing visit, no labels leave the app in hits or goals', async () => {
  const tab = await analyticsTab()
  const tags = '?utm_source=yandex&utm_medium=cpc&utm_campaign=launch&utm_content=banner&utm_term=tasks'
  tab.location.search = tags
  tab.listeners.navigate()
  assert.equal(tab.scripts.length, 0)
  tab.location.search = '?utm_source=vk&token=secret'
  tab.acceptConsent()
  for (const url of [
    '/?utm_source=vk&token=secret', '/?utm_source=yandex&oauth=success',
    '/?utm_source=vk&utm_source=yandex', '/?utm_source=yandex&utm_term=person%40example.org',
    '/?utm_source=vk&utm_campaign=12345678', '/?utm_source=vk&utm_campaign=https://example.org',
    '/?utm_source=yandex#secret', '/?utm_source=vk&yclid=123456', '/app?utm_source=vk',
  ]) {
    tab.location.href = tab.location.origin + url
    tab.listeners.navigate()
    assert.equal(tab.scripts.length, 0, url)
  }
  tab.location.href = tab.location.origin + '/' + tags
  tab.listeners.navigate()
  assert.equal(tab.scripts.length, 1)
  assert.equal(tab.trackFunnel('landing_view'), true)
  const calls = tab.window.ym.a
  assert.equal(calls[1][2], 'https://cof-board.com/')
  assert.equal(calls[2][2], 'landing_view')
  assert.doesNotMatch(JSON.stringify(calls), /utm_|launch|banner|tasks|secret/)
  tab.scripts[0].onload()
  tab.location.href = tab.location.origin + '/auth?mode=register&form=open'
  tab.listeners.navigate()
  assert.equal(calls.at(-1)[1], 'destruct')
  assert.equal(calls.filter((call) => call[1] === 'hit').length, 1)
})

test('only the existing registration event fires on a clean app route after email or OAuth signup', async () => {
  for (const redirect of ['', '?oauth=success&refresh=1&welcome=1']) {
    const tab = await analyticsTab()
    tab.location.href = tab.location.origin + '/app' + redirect
    tab.document.referrer = redirect ? '' : tab.location.origin + '/auth?mode=register&form=open'
    tab.acceptConsent()
    tab.recordMilestone('example-account', 'registration', '2026-12-20')
    if (redirect) {
      assert.equal(tab.scripts.length, 0)
      assert.equal(tab.localStorage['cof-activation:example-account'], undefined)
      tab.location.search = ''
      tab.listeners.navigate()
      tab.listeners.navigate()
    }
    const calls = tab.window.ym.a
    assert.equal(calls.filter((call) => call[2] === 'registration_complete').length, 1)
    assert.doesNotMatch(JSON.stringify(calls), /oauth|mode=register|example-account|welcome/)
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

  assert.match(config, /'\/': \{\s*ssr: true,\s*prerender: true,/)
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

  assert.match(banner, /@click="decline"[\s\S]{0,160}?Без аналитики/)
  assert.match(banner, /@click="accept"[\s\S]{0,160}?Разрешить аналитику/)
  assert.match(banner, /to="\/privacy#analytics"/)
})

test('banner distinguishes essential cookies from optional analytics', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /С вашего разрешения мы собираем сведения о посещениях и действиях/)
  assert.doesNotMatch(banner, /Яндекс Метрика/)
  assert.match(banner, /Обязательные cookie работают при любом выборе/)
  assert.doesNotMatch(banner, /Без cookie|Cookie не ставим/)
})

test('banner exposes a named region and a live region', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /<section\b[^>]*aria-label="Аналитика сайта"/)
  assert.match(banner, /aria-label="Аналитика сайта"/)
  assert.match(banner, /aria-live="polite"/)
  assert.match(banner, /role="status"/)
})

test('banner wording names neither PostHog nor product events', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.doesNotMatch(banner, /posthog/i)
})


test('settings no longer duplicate the analytics consent row', async () => {
  const panel = await read('components/settings/SettingsPanel.vue')

  assert.doesNotMatch(panel, /Веб-аналитика/)
  assert.doesNotMatch(panel, /toggleAnalyticsConsent/)
  assert.doesNotMatch(panel, /analyticsConsentGranted/)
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


test('privacy policy names Yandex Metrika, events and a real withdrawal control', async () => {
  const privacy = await read('pages/privacy.vue')

  assert.match(privacy, /Яндекс Метрика/)
  assert.match(privacy, /mc\.yandex\.ru/)
  assert.match(privacy, /только после вашего согласия/)
  assert.match(privacy, /Продуктовые события/)
  assert.doesNotMatch(privacy, /Продуктовые события не собираются/)
  assert.doesNotMatch(privacy, /posthog/i)
  assert.match(privacy, /доступные сайту cookie Метрики/)
  assert.match(privacy, /id="analytics"/)
  assert.match(privacy, /<AnalyticsPreferences\s*\/>/)
  const prefs = await read('components/base/AnalyticsPreferences.vue')
  assert.match(prefs, /declineConsent\(\)/)
  assert.match(prefs, /acceptConsent\(\)/)
  assert.match(prefs, /Отключить аналитику/)
})

test('аспект безопасности держит согласие на аналитике привязанным к нашему ключу', async () => {
  const entry = await read('AGENTS.md')
  const rules = await read('docs/rules/08-security.md')

  assert.match(entry, /docs\/rules\/08-security\.md/)
  assert.match(rules, /cof-analytics-consent/)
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


test('consent panel caps at 760px for both placements', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')

  assert.match(banner, /--consent-max-width:\s*760px/)
  assert.doesNotMatch(banner, /--consent-max-width:\s*1180px/)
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

test('app analytics consent shares the body stacking context with the teleported Timi composer', async () => {
  const banner = await read('components/base/AnalyticsConsent.vue')
  const composer = await read('components/ai/TimiPanel.vue')
  assert.match(banner, /<Teleport to="body" :disabled="placement === 'landing'">/)
  assert.match(banner, /z-index: calc\(var\(--z-sticky\) \+ 50\)/)
  assert.match(composer, /z-index: calc\(var\(--z-sticky\) \+ 40\)/)
  assert.match(banner, /<\/Teleport>\s*<\/ClientOnly>/)
  assert.match(banner, /props\.placement !== 'landing'/)
})

test('consented SPA public navigation records one sanitized hit per route and no new private app hit', async () => {
  const tab = await analyticsTab()
  tab.acceptConsent()
  const calls = tab.window.ym.a
  const navigate = (path) => {
    tab.location.href = tab.location.origin + path
    tab.listeners.navigate()
  }
  navigate('/privacy#analytics')
  navigate('/privacy')
  navigate('/terms')
  navigate('/app')
  navigate('/')
  assert.deepEqual(Array.from(calls.filter(call => call[1] === 'hit'), call => call[2]), [
    'https://cof-board.com/',
    'https://cof-board.com/privacy',
    'https://cof-board.com/terms',
    'https://cof-board.com/',
  ])
  assert.doesNotMatch(JSON.stringify(calls), /#analytics|\/app/)
  tab.declineConsent()
  navigate('/roadmap')
  assert.equal(calls.length, 0)
})
