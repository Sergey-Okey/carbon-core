// Живой замер Пиксельной правки баннера согласия (hound, 2026-11-04). Только
// наблюдения: реальная панель на /onboarding, три узкие ширины, резерв пинов и
// попадания по шевронам. Не коммитить. Доказательства: Temp/hound-live.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3005'
const OUT = 'C:/Users/serge/AppData/Local/Temp/hound-live'
mkdirSync(OUT, { recursive: true })

// 9-точечная сетка elementFromPoint вокруг центра контрола (тот же приём, что
// в e2e onboarding.spec.ts: ±21px, 9 точек, «все 9» = контрол не перекрыт).
const HIT_GRID = `
  (el) => {
    const r = el.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    let hits = 0
    const by = {}
    for (const dx of [-21, 0, 21]) for (const dy of [-21, 0, 21]) {
      const h = document.elementFromPoint(cx + dx, cy + dy)
      if (h === el || el.contains(h)) hits += 1
      else {
        const k = h ? (h.className && String(h.className).slice(0, 60)) || h.tagName : 'null'
        by[k] = (by[k] || 0) + 1
      }
    }
    return { hits, blockers: by, rect: { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1),
      left: +r.left.toFixed(1), right: +r.right.toFixed(1), h: +r.height.toFixed(1) } }
  }
`

const report = { startedAt: new Date().toISOString(), banner: [], toggleBug: [] }

const browser = await chromium.launch({ headless: true })

// ---------- Блок 2: реальная панель на трёх узких ширинах, обе темы ----------
for (const vp of [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
  { width: 320, height: 568 },
]) {
  for (const theme of ['dark', 'light']) {
    const ctx = await browser.newContext({ viewport: vp })
    const page = await ctx.newPage()
    page.setDefaultTimeout(60000)
    await page.goto(`${BASE}/onboarding`, { waitUntil: 'load' })
    await page.waitForSelector('.consent__panel', { timeout: 30000 })
    await page.waitForTimeout(2500)
    if (theme === 'light') {
      await page.evaluate(() => document.documentElement.classList.add('light-theme'))
      await page.waitForTimeout(700)
    }
    // Конец пина = последний кадр, где сцена ещё приклеена: низ #flow у низа
    // вьюпорта. Скролл до конца документа уводил за пин (chevrons на −5800).
    const pos = await page.evaluate(() => {
      const f = document.querySelector('#flow')
      if (!f) return 0
      const docTop = f.getBoundingClientRect().top + window.scrollY
      const y = Math.max(0, Math.round(docTop + f.offsetHeight - innerHeight))
      window.scrollTo({ top: y, behavior: 'instant' })
      return y
    })
    await page.waitForTimeout(1600)

    const m = await page.evaluate(([hitSrc, scrollMax]) => {
      const hitsOf = eval(hitSrc)
      const panel = document.querySelector('.consent__panel')
      const cs = getComputedStyle(panel)
      const visibleText = [...document.querySelectorAll('.consent__text')].find(
        (el) => getComputedStyle(el).display !== 'none'
      )
      const link = visibleText.querySelector('a, .consent__link')
      const buttons = [...document.querySelectorAll('.consent__button')]
      const pRect = panel.getBoundingClientRect()
      const intersects = (a, b) =>
        Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
        Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
      const chevrons = [...document.querySelectorAll('.fnode__chev')].map((el) => {
        const g = hitsOf(el)
        return { ...g, overlappedPx: Math.round(intersects(g.rect, pRect)) }
      })
      const flowSec = document.querySelector('#flow')
      const flowTop = flowSec ? flowSec.getBoundingClientRect().top : null
      const reserveEl = document.querySelector('[style*="scene-bottom-reserve"]') || flowSec
      const secCs = flowSec ? getComputedStyle(flowSec) : null
      const inner = flowSec?.querySelector('.pinn-scene__inner, .flow__inner') ||
        flowSec?.firstElementChild
      const dec = document.querySelector('.consent__button--decline')
      const acc = document.querySelector('.consent__button--accept')
      const t = visibleText.getBoundingClientRect()
      const l = link.getBoundingClientRect()
      return {
        panelH: +pRect.height.toFixed(1),
        panelTop: +pRect.top.toFixed(1),
        panelW: +pRect.width.toFixed(1),
        padTop: cs.paddingTop, padBottom: cs.paddingBottom, gap: cs.gap,
        textSize: getComputedStyle(visibleText).fontSize,
        textOverflowX: visibleText.scrollWidth - visibleText.clientWidth,
        textOverflowY: visibleText.scrollHeight - visibleText.clientHeight,
        textInsidePanel: t.top >= pRect.top - 0.5 && t.bottom <= pRect.bottom + 0.5,
        linkInsidePanel: l.bottom <= pRect.bottom + 0.5 && l.top >= pRect.top - 0.5,
        linkLastLineVisible: l.width > 0 && l.bottom <= pRect.bottom + 0.5,
        buttons: buttons.map((b) => {
          const br = b.getBoundingClientRect()
          return { h: +br.height.toFixed(1), insidePanel: br.bottom <= pRect.bottom + 0.5 && br.top >= pRect.top - 0.5 }
        }),
        declineHits: dec ? hitsOf(dec).hits : null,
        acceptHits: acc ? hitsOf(acc).hits : null,
        chevrons,
        chevronRowCount: chevrons.length,
        flowTop: flowTop === null ? null : +flowTop.toFixed(1),
        expectedChevronY: flowTop === null ? null : +(flowTop + 0.86 * innerHeight).toFixed(1),
        reserve: secCs ? secCs.getPropertyValue('--scene-bottom-reserve').trim() : null,
        reserveInline:
          (document.querySelector('#flow') &&
            document.querySelector('#flow').style.getPropertyValue('--scene-bottom-reserve')) ||
          (reserveEl && reserveEl.style
            ? reserveEl.style.getPropertyValue('--scene-bottom-reserve')
            : null) ||
          null,
        sceneBottom: inner ? +inner.getBoundingClientRect().bottom.toFixed(1) : null,
        docScrollMax: scrollMax,
      }
    }, [HIT_GRID, pos])

    // фото полосы крупно + весь экран
    await page.screenshot({ path: `${OUT}/banner-${vp.width}x${vp.height}-${theme}-end.png` })
    const pr = await page.locator('.consent__panel').boundingBox()
    if (pr) {
      await page.screenshot({
        path: `${OUT}/banner-panel-${vp.width}x${vp.height}-${theme}.png`,
        clip: { x: 0, y: Math.max(0, pr.y - 8), width: vp.width, height: Math.min(vp.height - Math.max(0, pr.y - 8), pr.height + 16) },
      })
    }
    report.banner.push({ vp: `${vp.width}x${vp.height}`, theme, scrollMax: pos, ...m })
    await ctx.close()
  }
}

// ---------- Блок 4: шеврон против theme-toggle-button при 25% скролла ----------
for (const vp of [
  { width: 390, height: 844 },
  { width: 900, height: 1000 },
  { width: 768, height: 1024 },
]) {
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  page.setDefaultTimeout(60000)
  await page.goto(`${BASE}/onboarding`, { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  // «полностью скрытый баннер» — штатный путь: «Без cookie»
  try {
    const d = page.getByRole('button', { name: 'Без cookie' })
    if (await d.isVisible({ timeout: 4000 })) await d.click()
  } catch { /* уже скрыт */ }
  await page.waitForTimeout(800)
  const pos = await page.evaluate(() => {
    const max = Math.round(0.25 * (document.documentElement.scrollHeight - innerHeight))
    window.scrollTo({ top: max, behavior: 'instant' })
    return max
  })
  await page.waitForTimeout(1600)
  const m = await page.evaluate((hitSrc) => {
    const hitsOf = eval(hitSrc)
    const toggle = document.querySelector('.theme-toggle-button')
    if (!toggle) return { error: 'theme-toggle-button не найден' }
    const t = hitsOf(toggle)
    const chevrons = [...document.querySelectorAll('.fnode__chev')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        cls: el.getAttribute('aria-label') || 'chev',
        top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1),
        left: +r.left.toFixed(1), right: +r.right.toFixed(1),
      }
    })
    const over = chevrons.find((c) =>
      c.bottom > t.rect.top && c.top < t.rect.bottom && c.right > t.rect.left && c.left < t.rect.right
    )
    return { toggleHits: t.hits, toggleBlockers: t.blockers, toggleRect: t.rect, chevrons, overBy: over || null }
  }, HIT_GRID)
  await page.screenshot({ path: `${OUT}/toggle-overlap-${vp.width}x${vp.height}-25pct.png` })
  report.toggleBug.push({ vp: `${vp.width}x${vp.height}`, scroll25: pos, ...m })

  // Мини-свип 15–40% скролла: ищем худшеекрытие тумблера шевронами, чтобы
  // вердикт по находке Пикселя не зависел от одной точки «~25%».
  const sweep = []
  for (const f of [0.15, 0.2, 0.225, 0.25, 0.275, 0.3, 0.35, 0.4]) {
    const s = await page.evaluate((frac) => {
      const max = document.documentElement.scrollHeight - innerHeight
      window.scrollTo({ top: Math.round(frac * max), behavior: 'instant' })
      return Math.round(frac * max)
    }, f)
    await page.waitForTimeout(700)
    const sw = await page.evaluate((hitSrc) => {
      const hitsOf = eval(hitSrc)
      const toggle = document.querySelector('.theme-toggle-button')
      if (!toggle) return { error: 'no toggle' }
      const t = hitsOf(toggle)
      const chevs = [...document.querySelectorAll('.fnode__chev')].map((el) => {
        const r = el.getBoundingClientRect()
        return { top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), left: +r.left.toFixed(1), right: +r.right.toFixed(1) }
      })
      const over = chevs.filter((c) =>
        c.bottom > t.rect.top && c.top < t.rect.bottom && c.right > t.rect.left && c.left < t.rect.right
      )
      return { toggleHits: t.hits, blockers: t.blockers, chevronsOverToggle: over.length }
    }, HIT_GRID)
    sweep.push({ frac: f, scroll: s, ...sw })
  }
  report.toggleBug[report.toggleBug.length - 1].sweep = sweep
  await ctx.close()
}

report.finishedAt = new Date().toISOString()
writeFileSync(`${OUT}/consent-live.json`, JSON.stringify(report, null, 1))
console.log(JSON.stringify(report, null, 1))
await browser.close()
