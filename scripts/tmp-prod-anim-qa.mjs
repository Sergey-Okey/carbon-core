// Одноразовый QA-скрипт (НЕ КОММИТИТЬ): замер анимаций появления на /onboarding.
// Последовательные одиночные визиты, без параллели и нагрузки.
// Запуск: node scripts/tmp-prod-anim-qa.mjs <base-url> <out-json> [--light]
// --light = только desktop-вьюпорты (для экономии на проде второй проход).
import { chromium } from '@playwright/test'
import { writeFileSync } from 'node:fs'

const URL_BASE = process.argv[2] || 'https://cof-board.com/onboarding'
const OUT = process.argv[3] || 'test-results/anim-qa/out.json'
const LIGHT = process.argv.includes('--light')
const VPS_ARG = (process.argv.find((a) => a.startsWith('--vps=')) || '').split('=')[1]
const PAGE_URL = URL_BASE.replace(/\/$/, '') + '/onboarding'

const VIEWPORTS = [
  { name: 'desktop-900', width: 1280, height: 900 },
  { name: 'desktop-720', width: 1280, height: 720 },
  { name: 'tablet-1180', width: 820, height: 1180 },
  { name: 'tablet-1000', width: 820, height: 1000 },
  { name: 'mobile-844', width: 390, height: 844 },
]
const TARGET_VPS = VPS_ARG
  ? VIEWPORTS.filter((v) => VPS_ARG.split(',').includes(v.name))
  : LIGHT
    ? VIEWPORTS.slice(0, 1)
    : VIEWPORTS

const SELECTORS = [
  ['hero-line', '.hero__line-inner'],
  ['hero-lead', '[data-hero]'],
  ['flow-inner', '#flow .flow__inner'],
  ['rule-inner', '#rule .rule__inner'],
  ['showcase-card', '[data-showcase-card]'],
  ['collab-reveal', '[data-collab-reveal]'],
  ['handoff-reveal', '[data-handoff-reveal]'],
]

const MEASURE = (sel) => {
  const els = Array.from(document.querySelectorAll(sel))
  return els.map((el, i) => {
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    return {
      idx: i,
      opacity: cs.opacity,
      inlineOpacity: el.style.opacity || null,
      transform: cs.transform === 'none' ? null : cs.transform.slice(0, 60),
      inlineStyle: (el.getAttribute('style') || '').slice(0, 160),
      rectTop: Math.round(r.top),
      rectBottom: Math.round(r.bottom),
      display: cs.display,
      visibility: cs.visibility,
    }
  })
}

const BOOTSTRAP = () => {
  const out = {
    hasWindowGsap: typeof window.gsap === 'object' && !!window.gsap?.registerPlugin,
    hasWindowScrollTrigger: typeof window.ScrollTrigger !== 'undefined',
    pinSpacers: document.querySelectorAll('.pin-spacer').length,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    scrollY: Math.round(scrollY),
    docHeight: document.documentElement.scrollHeight,
  }
  if (out.hasWindowScrollTrigger && window.ScrollTrigger.getAll) {
    const all = window.ScrollTrigger.getAll()
    out.stCount = all.length
    out.st = all
      .map((t) => ({
        id: t.id || null,
        trigger: t.trigger
          ? (t.trigger.id ? '#' + t.trigger.id : t.trigger.className || '').toString().slice(0, 40)
          : null,
        start: Math.round(t.start),
        end: Math.round(t.end),
        progress: Math.round((t.progress || 0) * 100) / 100,
        isActive: !!t.isActive,
        pin: !!t.pin || t.pinType || null,
      }))
      .slice(0, 40)
  }
  return out
}

async function runViewport(browser, vp) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  })
  const page = await ctx.newPage()
  const consoleMsgs = []
  const pageErrors = []
  const failedRequests = []
  const badResponses = []
  const csp = []
  await page.addInitScript(() => {
    window.__csp = []
    window.addEventListener(
      'securitypolicyviolation',
      (e) =>
        window.__csp.push({
          directive: e.effectiveDirective,
          blockedURI: (e.blockedURI || '').slice(0, 120),
          sourceFile: (e.sourceFile || '').slice(0, 120),
          disposition: e.disposition,
        }),
      true,
    )
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()))
      consoleMsgs.push({ type: m.type(), text: m.text().slice(0, 300) })
  })
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)))
  page.on('requestfailed', (r) =>
    failedRequests.push({ url: r.url().slice(0, 160), err: String(r.failure()?.errorText) })
  )
  page.on('response', (r) => {
    if (r.status() >= 400) badResponses.push({ url: r.url().slice(0, 160), status: r.status() })
  })

  const result = { vp: vp.name, width: vp.width, height: vp.height }
  try {
    await page.goto(PAGE_URL, { waitUntil: 'load', timeout: 60000 })
    await page.waitForTimeout(3500) //Suspense + rAF + GSAP-регистрация
    result.before = {}
    for (const [key, sel] of SELECTORS) result.before[key] = await page.evaluate(MEASURE, sel)
    result.bootstrapBefore = await page.evaluate(BOOTSTRAP)

    //мягкий скролл до низа шагами ~300px
    await page.evaluate(async () => {
      const step = 300
      const max = document.documentElement.scrollHeight
      for (let y = 0; y <= max; y += step) {
        window.scrollTo(0, y)
        await new Promise((r) => setTimeout(r, 120))
      }
    })
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight)
    )
    await page.waitForTimeout(2500)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(1000)

    result.after = {}
    for (const [key, sel] of SELECTORS) result.after[key] = await page.evaluate(MEASURE, sel)
    result.bootstrapAfter = await page.evaluate(BOOTSTRAP)
    //вернуть hero в кадр и проверить, не залип ли он в opacity 0
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(600)
    result.afterBackToTop = {}
    for (const key of ['hero-line', 'showcase-card'])
      result.afterBackToTop[key] = await page
        .evaluate(MEASURE, SELECTORS.find((s) => s[0] === key)[1])
        .catch(() => null)

    result.consoleMsgs = consoleMsgs.slice(0, 30)
    result.pageErrors = pageErrors.slice(0, 15)
    result.failedRequests = failedRequests.slice(0, 15)
    result.badResponses = badResponses.slice(0, 15)
    result.csp = (await page.evaluate(() => window.__csp || [])).slice(0, 15)
    await page.screenshot({ path: OUT.replace('.json', `-${vp.name}-bottom.png`) })
  } catch (e) {
    result.error = String(e).slice(0, 300)
  }
  await ctx.close()
  return result
}

const browser = await chromium.launch()
const results = []
for (const vp of TARGET_VPS) {
  results.push(await runViewport(browser, vp))
  await new Promise((r) => setTimeout(r, 1500)) //пауза между визитами — щадим хост
}
await browser.close()
writeFileSync(OUT, JSON.stringify({ pageUrl: PAGE_URL, results }, null, 2))
console.log('WROTE', OUT)
for (const r of results) {
  const line = (k) => {
    const b = (r.before?.[k] || []).map((e) => e.opacity).join(',')
    const a = (r.after?.[k] || []).map((e) => e.opacity).join(',')
    return `${k}: before[${b}] after[${a}]`
  }
  console.log('---', r.vp, r.error ? 'ERR ' + r.error : 'ok')
  console.log('   ', line('hero-line'))
  console.log('   ', line('flow-inner'))
  console.log('   ', line('showcase-card'))
  console.log('   ', line('collab-reveal'))
  console.log('   ', line('handoff-reveal'))
  console.log(
    '    gsap:',
    r.bootstrapAfter?.hasWindowGsap,
    'ST:',
    r.bootstrapAfter?.stCount ?? 'n/a',
    'pinSpacers:',
    r.bootstrapAfter?.pinSpacers,
    'csp:',
    (r.csp || []).length,
    'consoleErr:',
    (r.consoleMsgs || []).length + (r.pageErrors || []).length
  )
}
