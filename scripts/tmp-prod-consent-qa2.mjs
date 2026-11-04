// Одноразовый QA-скрипт, продолжение tmp-prod-consent-qa.mjs.
//
// Зачем отдельный файл: в первом прогоне константа `URL` затенила глобальный
// constructor URL (scripts/tmp-prod-consent-qa.mjs:20), из-за чего в
// attachNetwork бросался new URL(...) и в записях оставался пустой host.
// Следствие: yandexTotal / yandexByHost / nonYandexHosts были непригодны,
// хотя url-фильтры (tagJs / hits / oauth) считали правильно. Здесь разбор
// хоста идёт через globalThis.URL, а списки запросов Яндекса пишутся целиком.
//
// Режим против ПРОДА: только одиночные последовательные визиты реального Chrome
// с чистым временным профилем. Никакой нагрузки, параллельных сессий и локального
// dev-сервера. Два прогона:
//   A — чистый профиль: до «Разрешить» (замеры) и сразу после клика;
//   B — мобильная ветка 390×844: баннер, ссылка /privacy, сцена #collab.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const TARGET_URL = 'https://cof-board.com/onboarding'
const OUT_DIR = 'test-results/prod-consent-qa'
const OUT_FILE = `${OUT_DIR}/prod-consent-qa2.json`
const CONSENT_KEY = 'cof-analytics-consent'
const YANDEX_HOST_RE = /(^|\.)yandex\.(ru|net|com)$/i

const CSP_RECORDER = () => {
  if (window.__csp) return
  window.__csp = []
  window.addEventListener(
    'securitypolicyviolation',
    (e) => {
      window.__csp.push({
        directive: e.effectiveDirective,
        blockedURI: e.blockedURI,
        originalURI: e.originalURI,
        sourceFile: e.sourceFile,
        line: e.lineNumber,
        disposition: e.disposition,
        at: Math.round(performance.now()),
      })
    },
    true,
  )
}

// Spy на window.ym: единственный способ посчитать фактические вызовы init.
// Обёртка делегирует собственные свойства оригинала (.a/.l официального stub),
// чтобы tag.js разворачивал очередь как обычно.
const YM_SPY = () => {
  window.__ymLog = []
  window.__ymErr = []
  let wrapper = null
  const make = (fn) => {
    const w = function (...args) {
      try {
        window.__ymLog.push({
          a0: typeof args[0] === 'object' ? null : String(args[0]),
          a1: typeof args[1] === 'string' ? args[1] : null,
          n: args.length,
          t: Math.round(performance.now()),
        })
      } catch (_) {
        /* лог не должен ломать счётчик */
      }
      try {
        return fn.apply(null, args)
      } catch (err) {
        window.__ymErr.push(String(err))
      }
    }
    for (const key of Object.getOwnPropertyNames(fn)) {
      if (key === 'length' || key === 'name' || key === 'prototype') continue
      Object.defineProperty(w, key, {
        get: () => fn[key],
        set: (v) => {
          fn[key] = v
        },
        configurable: true,
        enumerable: true,
      })
    }
    return w
  }
  Object.defineProperty(window, 'ym', {
    configurable: true,
    get: () => wrapper,
    set: (v) => {
      wrapper = typeof v === 'function' ? make(v) : v
    },
  })
}

const PAGE_STATE = (consentKey) => ({
  href: location.href,
  consent: localStorage.getItem(consentKey),
  lsKeys: Object.keys(localStorage).sort(),
  metrikaLsKeys: Object.keys(localStorage).filter((k) => /_ym|metrika/i.test(k)).sort(),
  docCookiePairs: document.cookie
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.split('=')[0]),
  metrikaScripts: [...document.querySelectorAll('script[src]')]
    .map((s) => s.getAttribute('src'))
    .filter((u) => /yandex/i.test(u || '')),
  iframes: [...document.querySelectorAll('iframe')].map((f) => f.getAttribute('src')).filter(Boolean),
  ymType: typeof window.ym,
  csp: window.__csp ? window.__csp.slice(0, 20) : null,
  bannerAccept: [...document.querySelectorAll('button')].some((b) => /Разрешить/.test(b.textContent)),
})

function hostOf(u) {
  try {
    return new globalThis.URL(u).hostname
  } catch {
    return ''
  }
}

function attachNetwork(page, store) {
  page.on('request', (req) => {
    const url = req.url()
    store.push({
      method: req.method(),
      url: url.slice(0, 260),
      host: hostOf(url),
      type: req.resourceType(),
    })
  })
}

function summarize(log) {
  const hosts = {}
  for (const r of log) hosts[r.host || `(${r.url.slice(0, 24)})`] = (hosts[r.host] || 0) + 1
  const yandex = log.filter((r) => YANDEX_HOST_RE.test(r.host))
  return {
    total: log.length,
    hosts: Object.fromEntries(Object.entries(hosts).sort((a, b) => b[1] - a[1])),
    yandexTotal: yandex.length,
    yandexHosts: [
      ...new Set(
        yandex.map((r) => r.host),
      ),
    ],
    yandexUrls: yandex.map((r) => `${r.method} ${r.type} ${r.url}`),
    tagJs: yandex
      .filter((r) => /metrika\/tag\.js/.test(r.url))
      .map((r) => r.url),
    watchHits: yandex
      .filter((r) => /\/watch\/|\/hit\//.test(r.url))
      .map((r) => r.url.slice(0, 120)),
    oauth: yandex
      .filter((r) => /oauth\.yandex|login\.yandex|yc\.webfacade/i.test(r.url))
      .map((r) => r.url),
  }
}

const browser = await chromium.launch({ channel: 'chrome' })
// Переиспользуем файл: прогон только одной ветки (node ... mobile|clean)
// не должен затирать уже снятые доказательства второй ветки.
const ONLY = process.argv[2] || ''
const report = {
  meta: {
    url: TARGET_URL,
    startedAt: new Date().toISOString(),
    reason: 'host-фильтр починен (globalThis.URL); перегон пунктов 1-2 и 5',
  },
  runs: {},
}
mkdirSync(OUT_DIR, { recursive: true })
try {
  const prev = JSON.parse(readFileSync(OUT_FILE, 'utf8'))
  Object.assign(report.runs, prev.runs || {})
  report.meta.previousStartedAt = prev.meta?.startedAt ?? null
} catch {
  /* первого прогона нет — это нормально */
}
function dump() {
  writeFileSync(OUT_FILE, JSON.stringify(report, null, 2))
}

async function newRecordingPage(context) {
  const page = await context.newPage()
  const log = []
  attachNetwork(page, log)
  await page.addInitScript(CSP_RECORDER)
  return { page, log }
}

// ── RUN A: чистый профиль → «Разрешить» (одна навигация) ────────────────────
if (ONLY === '' || ONLY === 'clean') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, log } = await newRecordingPage(context)
  const docResponses = []
  const responses = []
  page.on('response', (res) => {
    if (res.request().resourceType() === 'document') {
      docResponses.push({
        url: res.url(),
        status: res.status(),
        csp: res.headers()['content-security-policy'] ?? null,
        cspReportOnly: res.headers()['content-security-policy-report-only'] ?? null,
      })
    }
    if (YANDEX_HOST_RE.test(hostOf(res.url()))) {
      responses.push({ status: res.status(), url: res.url().slice(0, 200), type: res.request().resourceType() })
    }
  })

  await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(7000)

  const baselineLog = log.slice()
  const baseline = {
    requests: summarize(baselineLog),
    cookies: (await context.cookies(TARGET_URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
    })),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    documentResponses: docResponses,
  }

  const tagRequestsBefore = baseline.requests.tagJs.length
  await page.locator('.consent__button--accept').click()
  const tagResponse = await page
    .waitForResponse((r) => /metrika\/tag\.js/.test(r.url()), { timeout: 30000 })
    .catch(() => null)
  await page.waitForTimeout(10000)

  const after = {
    requests: summarize(log.slice()),
    requestsDeltaAfterAccept: summarize(log.slice(baselineLog.length)),
    cookies: (await context.cookies(TARGET_URL)).map((c) => ({
      name: c.name,
      value: c.value.slice(0, 24),
      domain: c.domain,
      path: c.path,
      expires: c.expires,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
    })),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    tagJsResponseSeen: tagResponse ? tagResponse.url() : null,
    yandexDocumentResponses: responses.filter((r) => /\.html|match/.test(r.url)),
    liveMessage: await page
      .locator('.consent__live')
      .textContent()
      .catch(() => null),
  }

  report.runs.clean = { baseline, after, tagRequestsBefore }
  dump()
  await context.close()
}

// ── RUN B: мобильная ветка 390×844 ──────────────────────────────────────────
if (ONLY === '' || ONLY === 'mobile') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    reducedMotion: 'no-preference',
  })
  const { page, log } = await newRecordingPage(context)
  await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('.consent__panel', { timeout: 60000 })
  await page.waitForTimeout(3000)

  const banner = await page.evaluate(() => {
    const panel = document.querySelector('.consent__panel')
    const r = panel.getBoundingClientRect()
    const short = panel.querySelector('.consent__text--short')
    const full = panel.querySelector('.consent__text--full')
    // баннер несёт ДВЕ ссылки .consent__link: одна в скрытом на мобиле
    // .consent__text--full (rect 0×0), вторая — в видимом коротком тексте.
    // Брать нужно именно видимую, иначе hit-test ломается на невидимой.
    const allLinks = [...panel.querySelectorAll('.consent__link')].map((a) => {
      const ar = a.getBoundingClientRect()
      return {
        href: a.getAttribute('href'),
        text: (a.textContent || '').trim(),
        box: { x: Math.round(ar.x), y: Math.round(ar.y), w: Math.round(ar.width), h: Math.round(ar.height) },
        visible: ar.width > 0 && ar.height > 0 && a.offsetParent !== null,
        inShortText: !!a.closest('.consent__text--short'),
        inFullText: !!a.closest('.consent__text--full'),
      }
    })
    const link = [...panel.querySelectorAll('.consent__link')].find((a) => {
      const ar = a.getBoundingClientRect()
      return ar.width > 0 && ar.height > 0 && a.offsetParent !== null
    })
    const lr = link.getBoundingClientRect()
    const hitY = Math.max(0, Math.min(innerHeight - 1, lr.top + lr.height / 2))
    const hit = document.elementFromPoint(lr.left + lr.width / 2, hitY)
    const btns = [...panel.querySelectorAll('button')].map((b) => {
      const br = b.getBoundingClientRect()
      return { label: b.textContent.trim(), w: Math.round(br.width), h: Math.round(br.height) }
    })
    return {
      panelBox: {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        right: Math.round(r.right),
        height: Math.round(r.height),
      },
      insideViewport: r.top >= 0 && r.bottom <= innerHeight,
      viewport: [innerWidth, innerHeight],
      shortVisible: getComputedStyle(short).display !== 'none',
      fullVisible: getComputedStyle(full).display !== 'none',
      shortText: (short.textContent || '').trim().slice(0, 160),
      link: {
        href: link.getAttribute('href'),
        text: (link.textContent || '').trim(),
        box: { x: Math.round(lr.x), y: Math.round(lr.y), w: Math.round(lr.width), h: Math.round(lr.height) },
        hitTarget: hit ? `${hit.tagName}.${(hit.className || '').toString().slice(0, 60)}` : null,
        hitIsLinkOrChild: !!hit && (hit === link || link.contains(hit)),
      },
      allLinks,
      buttons: btns,
    }
  })
  await page.screenshot({ path: `${OUT_DIR}/mobile-banner-390x844-v2.png` })

  await page.waitForSelector('.collab-board', { timeout: 60000 })
  await page.evaluate(() =>
    document.querySelector('.collab-board').scrollIntoView({ block: 'center', behavior: 'instant' }),
  )
  await page.waitForTimeout(1200)
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(2500)
  await page.evaluate(() =>
    document.querySelector('.collab-board').scrollIntoView({ block: 'center', behavior: 'instant' }),
  )
  await page.waitForTimeout(2000)

  await page.evaluate(() => {
    const board = document.querySelector('.collab-board')
    const els = [
      ...board.querySelectorAll('[data-node]'),
      ...board.querySelectorAll('.collab-board__cursor'),
      ...board.querySelectorAll('[data-collab-badge],[data-collab-ring]'),
    ]
    window.__motion = {
      startedAt: Date.now(),
      frames: 0,
      els: els.map((el) => ({
        key: el.dataset.node
          ? `node:${el.dataset.node}`
          : el.className.toString().replace('collab-board__', 'cb:').slice(0, 46),
        distinct: new Set(),
        minDx: 1e9,
        maxDx: -1e9,
      })),
      rects: [],
    }
    const tick = () => {
      const m = window.__motion
      els.forEach((el, i) => {
        const t = getComputedStyle(el).transform
        if (t) m.els[i].distinct.add(t)
        if (t && t !== 'none') {
          const mm = new DOMMatrix(t)
          if (mm.e < m.els[i].minDx) m.els[i].minDx = mm.e
          if (mm.e > m.els[i].maxDx) m.els[i].maxDx = mm.e
        }
      })
      const b = board.getBoundingClientRect()
      m.rects.push(`${Math.round(b.top)}x${Math.round(b.height)}`)
      m.frames++
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.waitForTimeout(6000)

  const motion = await page.evaluate(() => {
    const m = window.__motion
    return {
      frames: m.frames,
      wallSec: Math.round(((Date.now() - m.startedAt) / 1000) * 10) / 10,
      fps: Math.round((m.frames / ((Date.now() - m.startedAt) / 1000)) * 10) / 10,
      boardTopUnique: [...new Set(m.rects)].length,
      boardTops: [...new Set(m.rects)].slice(0, 12),
      elements: m.els.map((e) => ({
        key: e.key,
        distinctTransforms: e.distinct.size,
        dxSpan: e.maxDx > e.minDx ? Math.round((e.maxDx - e.minDx) * 100) / 100 : 0,
        sample: [...e.distinct][0] ?? null,
      })),
    }
  })
  await page.screenshot({ path: `${OUT_DIR}/mobile-collab-390x844-v2.png` })

  report.runs.mobile = {
    banner,
    motion,
    requests: summarize(log),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY).catch(() => null),
    consentCookiesBeforeDecision: (await context.cookies(TARGET_URL)).map((c) => c.name),
  }
  dump()

  // ссылка на /privacy: href снимаем ДО клика, клик — в самом конце блока,
  // чтобы падение на следующей навигации не съедало уже снятые замеры
  const visibleLink = page.locator('.consent__panel .consent__link:visible').first()
  const privacyHref = await visibleLink.getAttribute('href')
  await page.waitForTimeout(800)
  let privacyNav = { href: privacyHref, clicked: false }
  try {
    await visibleLink.click({ timeout: 8000 })
    await page.waitForURL(/\/privacy/, { timeout: 20000 })
    await page.waitForLoadState('domcontentloaded')
    await page.waitForTimeout(3500)
    privacyNav = {
      ...privacyNav,
      clicked: true,
      url: page.url(),
      h1: await page.locator('h1').first().textContent().catch(() => null),
      bannerGoneOnPrivacy: !(await page.locator('.consent__panel').isVisible().catch(() => false)),
      privacyRequestsYandex: null,
    }
  } catch (err) {
    privacyNav = { ...privacyNav, clicked: false, error: String(err).slice(0, 300), urlAfter: page.url() }
  }
  privacyNav.bannerStillOnPrivacy = await page
    .locator('.consent__panel')
    .isVisible()
    .catch(() => false)
  report.runs.mobile.privacyNav = privacyNav
  report.runs.mobile.requestsAfterPrivacyNav = summarize(log)
  report.runs.mobile.stateAfterPrivacyNav = await page.evaluate(PAGE_STATE, CONSENT_KEY).catch(() => null)
  dump()
  await page.screenshot({ path: `${OUT_DIR}/mobile-privacy-390x844.png` }).catch(() => {})

  await context.close()
}

// ── RUN C: reload с уже granted — прямой счёт вызовов ym(...,'init') ─────────
// Пункт 3 задачи: «счётчик стартует сразу и ровно один раз». В первом файле
// это снято поведенчески (один tag.js, один <script>, ноль повторных вставок);
// здесь добавлен прямой счётчик вызовов через spy-обёртку на window.ym.
if (ONLY === 'granted') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(
    `try { localStorage.setItem(${JSON.stringify(CONSENT_KEY)}, 'granted') } catch (e) {}`,
  )
  const { page, log } = await newRecordingPage(context)
  await page.addInitScript(YM_SPY)
  await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 120000 })
  const t0 = Date.now()
  const firstTag = await page
    .waitForResponse((r) => /metrika\/tag\.js/.test(r.url()), { timeout: 20000 })
    .catch(() => null)
  const firstTagAtMs = firstTag ? Date.now() - t0 : null
  await page.waitForTimeout(9000)

  report.runs.grantedReload = {
    tagResponseSeen: firstTag ? firstTag.url() : null,
    firstTagResponseAfterGotoMs: firstTagAtMs,
    requests: summarize(log),
    ymCalls: await page
      .evaluate(() => ({
        calls: window.__ymLog,
        errors: window.__ymErr,
        queueLength: window.ym && window.ym.a ? window.ym.a.length : null,
        ymType: typeof window.ym,
      }))
      .catch(() => null),
    scriptElsWithTagId: await page
      .evaluate(() => document.querySelectorAll('script[src*="metrika/tag.js?id=111913443"]').length)
      .catch(() => null),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    cookies: (await context.cookies(TARGET_URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
    })),
  }
  dump()
  await context.close()
}

// ── RUN D: CSP-нарушения по всем фреймам + статусы ответов Яндекса ───────────
// Уточнение к пункту 2: «нарушений CSP нет (в том числе на внутреннем iframe
// счётчика)». Инициализационный скрипт Playwright внедряется во ВСЕ фреймы,
// поэтому читаем window.__csp не только в top-document, но и в кадре match.html.
// Заодно фиксируем, какие ответы Яндекса реально дошли (status), а какие упали.
if (ONLY === 'frames') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, log } = await newRecordingPage(context)
  const yandexResponses = []
  page.on('response', (res) => {
    if (YANDEX_HOST_RE.test(hostOf(res.url()))) {
      yandexResponses.push({
        status: res.status(),
        url: res.url().slice(0, 160),
        type: res.request().resourceType(),
        frame: res.request().frame().url().slice(0, 120),
        failure: null,
      })
    }
  })
  page.on('requestfailed', (req) => {
    if (YANDEX_HOST_RE.test(hostOf(req.url()))) {
      yandexResponses.push({
        status: null,
        url: req.url().slice(0, 160),
        type: req.resourceType(),
        frame: req.frame().url().slice(0, 120),
        failure: req.failure()?.errorText ?? 'failed',
      })
    }
  })

  await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('.consent__button--accept', { timeout: 60000 })
  const frameSnapshots = []
  await page.locator('.consent__button--accept').click()
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(500)
    frameSnapshots.push(page.frames().map((f) => f.url().slice(0, 120)))
  }

  const perFrameCsp = []
  for (const f of page.frames()) {
    const info = await f
      .evaluate(() => ({
        href: location.href.slice(0, 140),
        csp: window.__csp ? window.__csp : null,
        hasRecorder: !!window.__csp,
        cookieNames: document.cookie.split(';').map((s) => s.trim().split('=')[0]).filter(Boolean),
      }))
      .catch((e) => ({ href: f.url().slice(0, 140), error: String(e).slice(0, 160) }))
    perFrameCsp.push(info)
  }

  report.runs.frames = {
    yandexResponses,
    distinctFrameUrls: [...new Set(frameSnapshots.flat())],
    maxFramesInAFrame: Math.max(...frameSnapshots.map((x) => x.length)),
    frameSnapshotTail: frameSnapshots.slice(-4),
    perFrameCsp,
    topState: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    requests: summarize(log),
  }
  dump()
  await context.close()
}

// ── RUN E: поллинг по каждому кадру — нарушения CSP внутри iframe счётчика ──
// RUN D снял top-document до конца прогона, а кадр match.html живёт меньше
// секунды и к моменту семплинга уже схлопнут. Здесь опрашиваем ВСЕ кадры
// каждые 150 мс, как только они появляются, и тащим из каждого window.__csp
// (инициализационный скрипт Playwright внедрён и в фреймы тоже).
if (ONLY === 'framepoll') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, log } = await newRecordingPage(context)
  const frameHits = []
  const seen = new Set()
  page.on('frameattached', (f) => frameHits.push({ event: 'attached', url: f.url(), at: Date.now() }))

  await page.goto(TARGET_URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('.consent__button--accept', { timeout: 60000 })
  await page.locator('.consent__button--accept').click()

  for (let i = 0; i < 90; i++) {
    for (const f of page.frames()) {
      const id = `${f.url()}#${i}`
      if (seen.has(f.url()) && !/yandex/i.test(f.url())) continue
      seen.add(f.url())
      const r = await f
        .evaluate(() => ({
          href: location.href.slice(0, 120),
          csp: window.__csp ? window.__csp.slice(0, 10) : null,
          cookies: document.cookie.split(';').map((s) => s.trim().split('=')[0]).filter(Boolean),
        }))
        .catch((e) => ({ href: f.url().slice(0, 120), error: String(e).slice(0, 100) }))
      if (r && r.csp && r.csp.length) frameHits.push({ url: r.href, csp: r.csp, at: i })
      else if (r && /yandex/i.test(r.href || '')) frameHits.push({ url: r.href, csp: r.csp, at: i, error: r.error })
    }
    await page.waitForTimeout(150)
  }

  report.runs.framePoll = {
    yandexFrameObservations: frameHits,
    urlsSeenByFrames: [...seen].filter((u) => /yandex/i.test(u)),
    requests: summarize(log),
    topCsp: await page.evaluate(() => (window.__csp ? window.__csp : null)),
  }
  dump()
  await context.close()
}

await browser.close()
dump()
console.log('OK ->', OUT_FILE)
