// Одноразовый QA-скрипт: живой замер согласия на аналитику и CSP против ПРОДА
// (https://cof-board.com/onboarding). Только одиночные последовательные визиты
// реального Chrome с чистым временным профилем: никакой нагрузки, никакого
// локального dev-сервера, никаких параллельных сессий.
//
// Что меряет (по пунктам задачи Ищейке):
//   1) чистый профиль до «Разрешить» — ноль запросов к yandex, ноль cookie,
//      ноль securitypolicyviolation;
//   2) «Разрешить» — ровно один tag.js?id=111913443, cookie, granted, CSP чисто;
//      + отдельныйinstrumented-прогон со spy на window.ym, чтобы посчитать
//      реальные вызовы init;
//   3) reload с granted — счётчик стартует сразу и один раз, баннера нет;
//   4) «Без cookie» после засева настоящих _ym_* — cookie сняты, denied,
//      на reload запросов к mc.yandex.ru нет;
//   5) мобильная ветка 390×844 — баннер показан, ссылка на /privacy кликабельна,
//      сцена #collab играет (distinct transform за 6 с).
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const URL = 'https://cof-board.com/onboarding'
const MOBILE_URL = 'https://cof-board.com/onboarding'
const OUT_DIR = 'test-results/prod-consent-qa'
const METRIKA_ID = '111913443'
const CONSENT_KEY = 'cof-analytics-consent'
const YANDEX_RE = /(^|\.)yandex\.(ru|net|com)/i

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

const PAGE_STATE = (consentKey) => {
  const cs = typeof cookieStore !== 'undefined' ? cookieStore.getAllSync?.() ?? null : null
  return {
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
    iframes: [...document.querySelectorAll('iframe')]
      .map((f) => f.getAttribute('src'))
      .filter(Boolean),
    ymType: typeof window.ym,
    csp: window.__csp ? window.__csp.slice(0, 20) : null,
    bannerAccept: [...document.querySelectorAll('button')].some((b) =>
      /Разрешить/.test(b.textContent),
    ),
  }
}

function hostOf(record) {
  if (record.host) return record.host
  try {
    return new globalThis.URL(record.url).hostname
  } catch {
    return ''
  }
}

function summarizeRequests(log) {
  const yandex = log.filter((r) => YANDEX_RE.test(hostOf(r)))
  const grouped = {}
  for (const r of yandex) {
    const key = `${r.method} ${r.cleanPath}${r.query ? `?${r.query}` : ''}`
    grouped[key] = (grouped[key] || 0) + 1
  }
  return {
    total: log.length,
    yandexTotal: yandex.length,
    yandexByHost: yandex.reduce((acc, r) => {
      acc[hostOf(r)] = (acc[hostOf(r)] || 0) + 1
      return acc
    }, {}),
    yandexGrouped: grouped,
    tagJs: log.filter((r) => /metrika\/tag\.js/.test(r.url)),
    hits: log.filter((r) => /mc\.yandex\.ru\/(watch|hit)/.test(r.url)),
    oauth: log.filter((r) => /oauth\.yandex|login\.yandex/.test(r.url)),
    nonYandexHosts: [
      ...new Set(
        log
          .filter((r) => !YANDEX_RE.test(hostOf(r)))
          .map((r) => hostOf(r)),
      ),
    ].sort(),
  }
}

function attachNetwork(page, store) {
  page.on('request', (req) => {
    let host = ''
    let cleanPath = ''
    let query = ''
    try {
      // ВАЖНО: константа `URL` выше затеняет глобальный constructor URL,
      // поэтому парсер вызываем явно через globalThis.
      const u = new globalThis.URL(req.url())
      host = u.hostname
      cleanPath = u.pathname
      query = u.searchParams.toString().slice(0, 80)
    } catch {
      cleanPath = req.url().slice(0, 80)
    }
    store.push({
      method: req.method(),
      url: req.url().slice(0, 200),
      host,
      cleanPath,
      query,
      type: req.resourceType(),
    })
  })
}

const browser = await chromium.launch({ channel: 'chrome' })
const report = { meta: { url: URL, startedAt: new Date().toISOString() }, runs: {} }

// Каждый завершённый прогон сразу сбрасываем на диск: если упадёт поздний
// замер, ранние доказательства не теряются и их не нужно переснимать продом.
function dump() {
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(`${OUT_DIR}/prod-consent-qa.json`, JSON.stringify(report, null, 2))
}

async function newRecordingPage(context) {
  const page = await context.newPage()
  const log = []
  attachNetwork(page, log)
  await page.addInitScript(CSP_RECORDER)
  return { page, log }
}

// ── RUN 1+2: чистый профиль → «Разрешить» → reload с granted ────────────────
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, log } = await newRecordingPage(context)
  const docResponses = []
  page.on('response', (res) => {
    if (res.request().resourceType() === 'document') {
      docResponses.push({
        url: res.url(),
        status: res.status(),
        csp: res.headers()['content-security-policy'] ?? null,
        cspReportOnly: res.headers()['content-security-policy-report-only'] ?? null,
        server: res.headers()['server'] ?? null,
      })
    }
  })

  await page.goto(URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(5000)

  const prerender = await page.evaluate(
    async (u) => {
      const res = await fetch(u, { cache: 'no-store', credentials: 'omit' })
      const text = await res.text()
      return {
        status: res.status,
        bytes: text.length,
        yandexHits: (text.match(/yandex/gi) || []).length,
        metrikaIdHits: (text.match(/111913443/g) || []).length,
        preconnect: (text.match(/rel="(preconnect|dns-prefetch)"[^>]*>/g) || [])
          .filter((s) => /yandex/i.test(s)),
        verificationMeta: (
          text.match(/name="yandex-verification"[^>]*>/g) || []
        ).map((s) => s.slice(0, 90)),
      }
    },
    URL,
  )

  const beforeConsent = {
    requests: summarizeRequests(log),
    cookies: (await context.cookies(URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite,
    })),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    documents: docResponses,
    prerender,
  }

  // настоящий клик по «Разрешить»
  const markBeforeAccept = log.length
  await page.getByRole('button', { name: 'Разрешить' }).click()
  await page.waitForResponse(
    (r) => /metrika\/tag\.js/.test(r.url()),
    { timeout: 30000 },
  )
  await page.waitForTimeout(9000)

  const afterAcceptLog = log.slice(markBeforeAccept)
  const seededCookies = (await context.cookies(URL)).filter((c) =>
    /^(_ym_uid|_ym_d|_ym_isad|mdd)$/.test(c.name),
  )
  const afterConsent = {
    requests: summarizeRequests(afterAcceptLog),
    cookies: (await context.cookies(URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      httpOnly: c.httpOnly,
    })),
    metrikaCookieAttrs: seededCookies,
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    acceptLiveMessage: await page
      .locator('.consent__live')
      .textContent()
      .catch(() => null),
  }

  // ── RUN 2: reload с уже принятым решением ────────────────────────────────
  const markBeforeReload = log.length
  await page.reload({ waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(8000)
  const reloadLog = log.slice(markBeforeReload)
  const afterReload = {
    requests: summarizeRequests(reloadLog),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    metrikaScriptEls: await page
      .locator(`script[src*="metrika/tag.js?id=${METRIKA_ID}"]`)
      .count(),
    tagJsResponses: reloadLog
      .filter((r) => /metrika\/tag\.js/.test(r.url))
      .map((r) => r.url),
  }

  // первые 3 секунды после load: счётчик должен стартовать без клика
  const markEarly = log.length
  await page.reload({ waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(3500)
  const earlyStart = {
    requestsWithin3500ms: summarizeRequests(log.slice(markEarly)),
  }

  report.runs.cleanToGranted = { beforeConsent, afterConsent, afterReload, earlyStart }
  report.runs._seedCookiesForDecline = seededCookies
  dump()
  await context.close()
}

// ── RUN 3: instrumented-прогон — сколько раз реально вызван init ────────────
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const { page, log } = await newRecordingPage(context)
  await page.addInitScript(YM_SPY)
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: 'Разрешить' }).click()
  await page.waitForTimeout(10000)
  report.runs.ymSpy = {
    requests: summarizeRequests(log),
    log: await page.evaluate(() => ({
      calls: window.__ymLog,
      errors: window.__ymErr,
      queueLength: window.ym && window.ym.a ? window.ym.a.length : null,
      ymType: typeof window.ym,
    })),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
  }
  dump()
  await context.close()
}

// ── RUN 4: «Без cookie» после засева настоящих метрика-cookie ──────────────
{
  const seed = report.runs._seedCookiesForDecline
  const synthetic = ['_ym_uid', '_ym_d', '_ym_isad', 'mdd'].map((name) => ({
    name,
    value: name === 'mdd' ? 'eyJ2IjoxfQ' : `seeded.${name}`,
    domain: name === '_ym_uid' ? '.cof-board.com' : 'cof-board.com',
    path: '/',
    expires: Math.floor(Date.now() / 1000) + 86400,
  }))
  const seeds = seed.length
    ? seed.map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.domain,
        path: c.path,
        expires: Math.floor(Date.now() / 1000) + 86400,
      }))
    : synthetic
  // дополнительно host-only копии и mdd, чтобы проверить снятие по всем суффиксам
  const extras = ['_ym_uid', '_ym_d', '_ym_isad', 'mdd']
    .filter((n) => !seeds.some((s) => s.name === n))
    .map((name) => ({
      name,
      value: `seeded.${name}`,
      domain: '.cof-board.com',
      path: '/',
      expires: Math.floor(Date.now() / 1000) + 86400,
    }))

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addCookies([...seeds, ...extras])
  const { page, log } = await newRecordingPage(context)
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(3000)
  const beforeDecline = {
    seeded: [...seeds, ...extras].map((c) => ({ name: c.name, domain: c.domain })),
    visibleToJs: await page.evaluate(
      () =>
        document.cookie
          .split(';')
          .map((s) => s.trim().split('=')[0])
          .filter(Boolean),
    ),
    allCookies: (await context.cookies(URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
      httpOnly: c.httpOnly,
    })),
  }
  await page.getByRole('button', { name: 'Без cookie' }).click()
  await page.waitForTimeout(2500)
  const afterDecline = {
    allCookies: (await context.cookies(URL)).map((c) => ({
      name: c.name,
      domain: c.domain,
      path: c.path,
    })),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    liveMessage: await page.locator('.consent__live').textContent().catch(() => null),
    bannerVisible: await page.locator('.consent__panel').isVisible().catch(() => false),
    requests: summarizeRequests(log),
  }
  const markBeforeReload = log.length
  await page.reload({ waitUntil: 'load', timeout: 120000 })
  await page.waitForTimeout(6000)
  const reloadAfterDeny = {
    requests: summarizeRequests(log.slice(markBeforeReload)),
    state: await page.evaluate(PAGE_STATE, CONSENT_KEY),
    metrikaScriptEls: await page.locator('script[src*="metrika/tag.js"]').count(),
    cookies: (await context.cookies(URL)).map((c) => c.name),
  }
  report.runs.decline = { beforeDecline, afterDecline, reloadAfterDeny }
  dump()
  await context.close()
}

// ── RUN 5: мобильная ветка 390×844 — баннер, ссылка, сцена #collab ──────────
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    reducedMotion: 'no-preference',
  })
  const { page, log } = await newRecordingPage(context)
  await page.goto(MOBILE_URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('.consent__panel', { timeout: 60000 })
  await page.waitForTimeout(2500)

  const banner = await page.evaluate(() => {
    const panel = document.querySelector('.consent__panel')
    const r = panel.getBoundingClientRect()
    const short = panel.querySelector('.consent__text--short')
    const full = panel.querySelector('.consent__text--full')
    const link = panel.querySelector('.consent__link')
    const lr = link.getBoundingClientRect()
    const hit = document.elementFromPoint(
      lr.left + lr.width / 2,
      Math.max(0, Math.min(innerHeight - 1, lr.top + lr.height / 2)),
    )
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
      shortText: (short.textContent || '').trim().slice(0, 140),
      titleHidden: (() => {
        const t = panel.querySelector('.consent__title')
        const cs = getComputedStyle(t)
        return { clipPath: cs.clipPath, w: Math.round(t.getBoundingClientRect().width) }
      })(),
      link: {
        href: link.getAttribute('href'),
        text: (link.textContent || '').trim(),
        box: { x: Math.round(lr.x), y: Math.round(lr.y), w: Math.round(lr.width), h: Math.round(lr.height) },
        hitTarget: hit ? `${hit.tagName}.${(hit.className || '').toString().slice(0, 60)}` : null,
        hitIsLinkOrChild: !!hit && (hit === link || link.contains(hit)),
      },
      buttons: btns,
    }
  })
  await page.screenshot({ path: `${OUT_DIR}/mobile-banner-390x844.png` })

  // сцена #collab: раскатываем пины так же, как в локальном замере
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
        key: el.dataset.node ? `node:${el.dataset.node}` : el.className.toString().replace('collab-board__', 'cb:').slice(0, 46) + (el.dataset.collabBadge !== undefined ? ':badge' : '') + (el.dataset.collabRing !== undefined ? ':ring' : ''),
        distinct: new Set(),
        last: '',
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
          const rec = m.els[i]
          if (mm.e < rec.minDx) rec.minDx = mm.e
          if (mm.e > rec.maxDx) rec.maxDx = mm.e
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
    const uniqueRects = [...new Set(m.rects)]
    return {
      frames: m.frames,
      wallSec: Math.round(((Date.now() - m.startedAt) / 1000) * 10) / 10,
      boardTopUnique: uniqueRects.length,
      boardTops: uniqueRects.slice(0, 12),
      elements: m.els.map((e) => ({
        key: e.key,
        distinctTransforms: e.distinct.size,
        dxSpan: e.maxDx > e.minDx ? Math.round((e.maxDx - e.minDx) * 100) / 100 : 0,
        sample: [...e.distinct][0] ?? null,
      })),
    }
  })
  await page.screenshot({ path: `${OUT_DIR}/mobile-collab-390x844.png` })

  // кликабельность ссылки на политику в живом браузере
  await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }))
  await page.waitForTimeout(1200)
  const linkBox = await page.locator('.consent__panel .consent__link').boundingBox()
  let privacyNav = { clicked: false }
  if (linkBox) {
    await page.locator('.consent__panel .consent__link').click({ timeout: 5000 }).catch(() => {})
    await page
      .waitForURL(/\/privacy/, { timeout: 20000 })
      .catch(() => {})
    await page.waitForTimeout(4000)
    privacyNav = {
      clicked: true,
      href: await page.locator('.consent__panel .consent__link').getAttribute('href').catch(() => null),
      url: page.url(),
      heading: await page.locator('h1').first().textContent().catch(() => null),
    }
  }

  report.runs.mobile = {
    banner,
    motion,
    privacyNav,
    requests: summarizeRequests(log),
    consentState: await page.evaluate(PAGE_STATE, CONSENT_KEY).catch(() => null),
  }
  dump()
  await context.close()
}

await browser.close()
report.meta.finishedAt = new Date().toISOString()
writeFileSync(`${OUT_DIR}/prod-consent-qa.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
