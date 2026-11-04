// Одноразовый QA-скрипт: замер переполнения сцены #collab (nudge-фаза) на
// 390×844, 1440×900, 900×1000 + скриншот фазы nudge на мобильном.
// Не трогает прод-сервер: только клиентские замеры против http://127.0.0.1:3005.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const URL = 'http://127.0.0.1:3005/onboarding'
const OUT_DIR = 'test-results/collab-qa'

const SAMPLER = () => {
  const board = document.querySelector('.collab-board')
  const badge = board.querySelector('[data-collab-badge]')
  const ids = ['a', 'b', 'c', 'd']
  const getTx = (el) => {
    const t = getComputedStyle(el).transform
    if (!t || t === 'none') return [0, 0]
    const m = new DOMMatrix(t)
    return [m.e, m.f]
  }
  const Q = {
    startedAt: Date.now(),
    wallSec: 0,
    samples: 0,
    boardH: 0,
    boardW: 0,
    nodes: {},
    nudgeWindows: [],
    restRuns: [],
    inNudge: false,
    curRest: null,
    prevBadge: parseFloat(getComputedStyle(badge).opacity),
    deepNudgeNow: false,
    skippedUnstable: 0,
    maxBadge: 0,
    settleH: board.getBoundingClientRect().height,
    settleW: board.getBoundingClientRect().width,
  }
  for (const id of ids) {
    Q.nodes[id] = {
      visible: false,
      maxBottomOver: -1e9, maxRightOver: -1e9, maxLeftOver: -1e9, maxTopOver: -1e9,
      maxBottomAbs: -1e9, minBottomAbs: 1e9,
      minTx: 1e9, maxTx: -1e9, maxTy: -1e9, minTy: 1e9,
      layoutBottom: NaN, offsetBottom: NaN,
    }
  }
  function tick() {
    const nowWall = (Date.now() - Q.startedAt) / 1000
    const b = board.getBoundingClientRect()
    Q.boardH = b.height
    Q.boardW = b.width
    // кадры до устоявшейся layout-геометрии board не накапливаем:
    // на первых кадрах board ещё может менять размер (clamp/svh, шрифты)
    if (Math.abs(b.height - Q.settleH) > 1 || Math.abs(b.width - Q.settleW) > 1) {
      Q.skippedUnstable++
      requestAnimationFrame(tick)
      return
    }
    let minTx = 1e9
    for (const id of ids) {
      const el = board.querySelector(`[data-node="${id}"]`)
      if (!el) continue
      const cs = getComputedStyle(el)
      const vis = cs.display !== 'none' && el.offsetParent !== null
      const n = Q.nodes[id]
      n.visible = vis
      if (!vis) continue
      const r = el.getBoundingClientRect()
      const [tx0, ty0] = getTx(el)
      // layout (без transform) низ узла от верха board:
      n.layoutBottom = Math.round((r.bottom - b.top - ty0) * 100) / 100
      n.maxBottomOver = Math.max(n.maxBottomOver, r.bottom - b.bottom)
      n.maxRightOver = Math.max(n.maxRightOver, r.right - b.right)
      n.maxLeftOver = Math.max(n.maxLeftOver, b.left - r.left)
      n.maxTopOver = Math.max(n.maxTopOver, b.top - r.top)
      n.maxBottomAbs = Math.max(n.maxBottomAbs, r.bottom - b.top)
      n.minBottomAbs = Math.min(n.minBottomAbs, r.bottom - b.top)
      const [x, y] = getTx(el)
      if (x < n.minTx) n.minTx = x
      if (x > n.maxTx) n.maxTx = x
      if (y < n.minTy) n.minTy = y
      if (y > n.maxTy) n.maxTy = y
      if (x < minTx) minTx = x
    }
    const bo = parseFloat(getComputedStyle(badge).opacity)
    if (bo > Q.maxBadge) Q.maxBadge = bo
    const nudging = bo > 0.9 && minTx < -5
    if (nudging && !Q.inNudge) {
      Q.inNudge = true
      Q.nudgeWindows.push({ startWallSec: nowWall })
    }
    if (!nudging && Q.inNudge) {
      Q.inNudge = false
      Q.nudgeWindows[Q.nudgeWindows.length - 1].endWallSec = nowWall
    }
    Q.deepNudgeNow = Q.nudgeWindows.length >= 1 && minTx <= -32 && bo > 0.9
    // drift/покой: все transform видимых узлов ровно (0,0) и бейдж погашен
    let allZero = true
    for (const id of ids) {
      const el = board.querySelector(`[data-node="${id}"]`)
      if (!el) continue
      if (getComputedStyle(el).display === 'none' || el.offsetParent === null) continue
      const [x, y] = getTx(el)
      if (x !== 0 || y !== 0) allZero = false
    }
    if (allZero && bo < 0.02) {
      if (!Q.curRest) {
        Q.curRest = { startWallSec: nowWall, samples: 0 }
        Q.restRuns.push(Q.curRest)
      }
      Q.curRest.endWallSec = nowWall
      Q.curRest.samples++
    } else {
      Q.curRest = null
    }
    Q.prevBadge = bo
    Q.samples++
    Q.wallSec = nowWall
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.__Q = Q
}

async function runViewport(browser, width, height, opts = {}) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: opts.dpr ?? 1,
    reducedMotion: 'no-preference',
  })
  await page.goto(URL, { waitUntil: 'load', timeout: 120000 })
  await page.waitForSelector('.collab-board', { timeout: 60000 })
  await page.waitForTimeout(3000)
  await page.evaluate(() => document.querySelector('.collab-board').scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(1000)
  // resize-ипатка компонента (onResizeRefresh) пересчитывает range триггера
  // сцены после вставки pin-spacing — без неё в headless стартывал stale range
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(2500)
  await page.evaluate(() => document.querySelector('.collab-board').scrollIntoView({ block: 'center', behavior: 'instant' }))
  await page.waitForTimeout(5000)
  // ждём, пока размер board не перестанет меняться (первые кадры после
  // загрузки могут дасть layout-сдвиг clamp/svh/шрифтов)
  await page.waitForFunction(
    () => {
      const b = document.querySelector('.collab-board').getBoundingClientRect()
      const prev = window.__lastBoardSize
      window.__lastBoardSize = { h: b.height, w: b.width }
      return !!prev && Math.abs(prev.h - b.height) < 0.5 && Math.abs(prev.w - b.width) < 0.5
    },
    null,
    { polling: 500, timeout: 20000 },
  )
  await page.evaluate(SAMPLER)
  // ждём минимум два окна nudge (>=2 полных цикла)
  const t0 = Date.now()
  let shotPath = null
  let shotDone = !opts.screenshot
  while (Date.now() - t0 < 150000) {
    const st = await page.evaluate(() => ({
      windows: window.__Q.nudgeWindows.length,
      deep: window.__Q.deepNudgeNow,
      wall: window.__Q.wallSec,
    }))
    if (!shotDone && st.windows >= 2 && st.deep) {
      shotPath = `${OUT_DIR}/${opts.screenshot}`
      await page.locator('.collab-board').screenshot({ path: shotPath })
      shotDone = true
    }
    if (st.windows >= 3 && st.wall > 40) break
    await page.waitForTimeout(1000)
  }
  const q = await page.evaluate(() => {
    const Q = window.__Q
    const round = (v) => Math.round(v * 100) / 100
    const nodes = {}
    for (const [k, n] of Object.entries(Q.nodes)) {
      if (!n.visible) { nodes[k] = { visible: false }; continue }
      nodes[k] = {
        visible: true,
        layoutBottom: round(n.layoutBottom),
        maxBottomOver: round(n.maxBottomOver),
        maxRightOver: round(n.maxRightOver),
        maxLeftOver: round(n.maxLeftOver),
        maxTopOver: round(n.maxTopOver),
        maxBottomAbs: round(n.maxBottomAbs),
        minTx: round(n.minTx), maxTx: round(n.maxTx),
        minTy: round(n.minTy), maxTy: round(n.maxTy),
      }
    }
    return {
      wallSec: round(Q.wallSec),
      samples: Q.samples,
      skippedUnstable: Q.skippedUnstable,
      maxBadge: round(Q.maxBadge),
      boardW: round(Q.boardW),
      boardH: round(Q.boardH),
      nudgeWindows: Q.nudgeWindows.length,
      restRuns: Q.restRuns.map((r) => ({ s: round(r.startWallSec), e: round(r.endWallSec), n: r.samples })),
      nodes,
    }
  })
  await page.close()
  return { ...q, screenshot: shotPath }
}

mkdirSync(OUT_DIR, { recursive: true })
// channel:'chromium' = full headless: в chromium_headless_shell сцена
// ScrollTrigger не запускается (rAF ~10 fps, таймлайн замирает вне range).
const browser = await chromium.launch({ channel: 'chromium' })
const results = {
  mobile: await runViewport(browser, 390, 844, { dpr: 3, screenshot: 'collab-nudge-390x844.png' }),
  desktop: await runViewport(browser, 1440, 900),
  tablet: await runViewport(browser, 900, 1000),
}
const json = JSON.stringify(results, null, 2)
await browser.close()
writeFileSync(`${OUT_DIR}/qa-measurements.json`, json)
console.log(json)
