// Одноразовый QA-замер (hound): фактическое поведение портов доски против
// http://127.0.0.1:3005. Ничего не чинит: только наблюдения, скриншоты и JSON.
// Не коммитить.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3005'
const OUT = 'C:/Users/serge/AppData/Local/Temp/hound-live'
mkdirSync(OUT, { recursive: true })

const report = {
  startedAt: new Date().toISOString(),
  baseUrl: BASE,
  q1_edgesAndHandles: null,
  q2_eighthConnection: null,
  q3_secondSameSide: null,
  q4_handleVisibility: null,
  q5_finalInvariants: null,
  notes: [],
}

const PARSE_FN = null

function parseInNode(handle) {
  if (!handle) return null
  const m = /^source-(top|right|bottom|left)(?:-s(\d+))?/.exec(handle)
  if (!m) return null
  const raw = m[2] ? Number(m[2]) : 0
  const slot = !Number.isFinite(raw) || raw <= 0 ? 0 : Math.min(Math.floor(raw), 6)
  return { side: m[1], slot }
}

async function readGraph(page) {
  return page.evaluate(() => {
    const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
    const pinia = el && el.__vue_app__ && el.__vue_app__.config.globalProperties.$pinia
    if (!pinia) return null
    const store = pinia._s.get('branches')
    if (!store) return null
    return {
      edges: JSON.parse(JSON.stringify(store.edges)),
      branches: JSON.parse(JSON.stringify(store.branches)).map((b) => ({
        id: b.id,
        milestones: b.milestones.map((m) => m.id),
      })),
    }
  })
}

async function nodeHandleInventory(page, nodeId) {
  return page.evaluate((id) => {
    const node = document.querySelector(`.vue-flow__node[data-id="${id}"]`)
    if (!node) return null
    const sides = { top: [], right: [], bottom: [], left: [] }
    node.querySelectorAll('.vue-flow__handle').forEach((h) => {
      const cls = Array.from(h.classList)
      const sideCls = cls.find((c) => /^vue-flow__handle-(top|right|bottom|left)$/.test(c))
      if (!sideCls) return
      const side = sideCls.replace('vue-flow__handle-', '')
      const st = getComputedStyle(h)
      sides[side].push({
        slotPos: h.style.getPropertyValue('--handle-slot-pos') || null,
        opacity: st.opacity,
        backgroundColor: st.backgroundColor,
        borderColor: st.borderColor,
        width: st.width,
        height: st.height,
        rect: h.getBoundingClientRect().toJSON(),
      })
    })
    return sides
  }, nodeId)
}

// Пунктир стороны узла: слот 0 — центр (50%).
async function centerHandleBox(page, nodeId, side) {
  return page.evaluate(
    ([id, s]) => {
      const node = document.querySelector(`.vue-flow__node[data-id="${id}"]`)
      if (!node) return null
      const handles = Array.from(node.querySelectorAll(`.vue-flow__handle-${s}`))
      const center = handles.find((h) => {
        const pos = h.style.getPropertyValue('--handle-slot-pos')
        return !pos || pos.trim() === '50%'
      })
      const target = center || handles[0]
      if (!target) return null
      return target.getBoundingClientRect().toJSON()
    },
    [nodeId, side]
  )
}

async function dragConnect(page, srcBox, dstBox) {
  await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(
    (srcBox.x + dstBox.x) / 2,
    (srcBox.y + dstBox.y) / 2,
    { steps: 8 }
  )
  await page.mouse.move(dstBox.x + dstBox.width / 2, dstBox.y + dstBox.height / 2, {
    steps: 12,
  })
  await page.waitForTimeout(200)
  await page.mouse.up()
  await page.waitForTimeout(600)
}

async function nodeRect(page, nodeId) {
  return page.evaluate((id) => {
    const node = document.querySelector(`.vue-flow__node[data-id="${id}"]`)
    return node ? node.getBoundingClientRect().toJSON() : null
  }, nodeId)
}

// Клик-область скриншота обязана целиком лежать во вьюпорте (1440×900), иначе
// Playwright падает «Clipped area is … outside the resulting image» (run 3).
const VP = { width: 1440, height: 900 }
function clipNear(rect, padX, padY, maxW, maxH) {
  if (!rect) return null
  const x0 = Math.max(0, Math.min(VP.width - 8, rect.x - padX))
  const y0 = Math.max(0, Math.min(VP.height - 8, rect.y - padY))
  const x1 = Math.max(x0 + 8, Math.min(VP.width, rect.x + rect.width + padX, x0 + maxW))
  const y1 = Math.max(y0 + 8, Math.min(VP.height, rect.y + rect.height + padY, y0 + maxH))
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
}

// Vue Flow двигается transform'ом, а не scroll — поэтому панорамируем мышью по
// пустому фону (panOnDrag), а не scrollIntoView (run 4: cof-shape был за вьюпортом).
async function findPanePoint(page) {
  return page.evaluate(() => {
    const pts = [[400, 700], [300, 640], [500, 760], [220, 520], [720, 830], [150, 400]]
    for (const [x, y] of pts) {
      const el = document.elementFromPoint(x, y)
      if (el && el.classList && el.classList.contains('vue-flow__pane')) return { x, y }
    }
    return null
  })
}

async function panBy(page, dx, dy) {
  const grab = await findPanePoint(page)
  if (!grab) return false
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  await page.mouse.move(
    Math.max(20, Math.min(VP.width - 20, grab.x - dx)),
    Math.max(80, Math.min(VP.height - 20, grab.y - dy)),
    { steps: 10 }
  )
  await page.mouse.up()
  await page.waitForTimeout(350)
  return true
}

async function centerNode(page, id, cx = 720, cy = 520) {
  const r = await nodeRect(page, id)
  if (!r) return false
  const dx = r.x + r.width / 2 - cx
  const dy = r.y + r.height / 2 - cy
  if (Math.abs(dx) < 30 && Math.abs(dy) < 30) return true
  return panBy(page, dx, dy)
}

async function zoomOut(page, ticks) {
  const grab = await findPanePoint(page)
  if (!grab) return
  for (let i = 0; i < ticks; i++) {
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(160)
  }
  await page.waitForTimeout(400)
}

function inViewport(box, mx = 30, mt = 70, mb = 30) {
  if (!box) return false
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  return cx > mx && cx < VP.width - mx && cy > mt && cy < VP.height - mb
}

async function handleTopAt(page, box) {
  if (!box) return null
  return page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y)
      if (!el) return null
      return el.classList && el.classList.contains('vue-flow__handle')
        ? 'handle'
        : (String(el.className).slice(0, 60) || el.tagName)
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  )
}

const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
})
const page = await ctx.newPage()
page.setDefaultTimeout(120000)

await page.goto(`${BASE}/`, { waitUntil: 'load' })
// Согласие/оверлеи не нужны для замера — закрыть, если мешают.
try {
  const decline = page.getByRole('button', { name: 'Без cookie' })
  if (await decline.isVisible({ timeout: 3000 })) await decline.click()
} catch { /* баннера нет — ок */ }

// Демо-доска сидится только после входа в демо: на чистом клиенте '/' редиректит
// на /onboarding (hound, 2026-11-04). Редирект клиентский и случается ПОСЛЕ
// waitUntil:'load', поэтому жмём кнопку по явному ожиданию, а не по URL.
{
  const demoBtn = page.getByRole('button', { name: 'Попробовать демо' }).first()
  try {
    await demoBtn.waitFor({ state: 'visible', timeout: 20000 })
    await demoBtn.click()
    await page.waitForTimeout(4000)
  } catch { /* узел уже на месте — демо включено ранее */ }
}

// Баннер согласия возвращается после window.location.assign('/') в демо — жмём
// «Без cookie» ещё раз, иначе полоса лежит поверх доски и роняет drags (run 4).
async function dismissBanner(page) {
  try {
    const decline = page.getByRole('button', { name: 'Без cookie' })
    if (await decline.isVisible({ timeout: 2500 })) {
      await decline.click()
      await page.waitForTimeout(400)
      return true
    }
  } catch { /* нет баннера */ }
  return false
}
await dismissBanner(page)

await page.waitForSelector('.vue-flow__node[data-id="cof-shape"]', { timeout: 120000 })
await page.waitForSelector('.vue-flow__node[data-id="cof-shape"] .vue-flow__handle', {
  timeout: 30000,
})
await page.waitForTimeout(1500)
await dismissBanner(page)
// Приводим доску к читаемому виду: чуть отдалить и отцентровать cof-shape,
// иначе часть drags уходит за вьюпорт (run 4: 3/8 рёбер).
await zoomOut(page, 3)
await centerNode(page, 'cof-shape')
await dismissBanner(page)

// ---------- Q1: рёбра на верхнюю сторону cof-shape и хендли в DOM ----------
const graph0 = await readGraph(page)
if (!graph0) throw new Error('Pinia store "branches" не найден')
const topEdges0 = graph0.edges.filter((e) => {
  const sp = parseInNode(e.sourceHandle)
  const tp = parseInNode(e.targetHandle)
  return (e.source === 'cof-shape' && sp && sp.side === 'top') ||
    (e.target === 'cof-shape' && tp && tp.side === 'top')
})
const allEdgesOfShape0 = graph0.edges.filter(
  (e) => e.source === 'cof-shape' || e.target === 'cof-shape'
)
const inv0 = await nodeHandleInventory(page, 'cof-shape')
report.q1_edgesAndHandles = {
  edgesBySideOnShape: allEdgesOfShape0.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    targetHandle: e.targetHandle,
  })),
  topEdgeCount: topEdges0.length,
  topSlotsUsed: topEdges0.map((e) => {
    const sp = parseInNode(e.sourceHandle)
    const tp = parseInNode(e.targetHandle)
    return (e.source === 'cof-shape' ? sp : tp)?.slot
  }),
  handlesBySideInDom: {
    top: inv0?.top.length ?? null,
    right: inv0?.right.length ?? null,
    bottom: inv0?.bottom.length ?? null,
    left: inv0?.left.length ?? null,
  },
}
await page.screenshot({ path: `${OUT}/q1-board-baseline.png` })
const shapeRect0 = await nodeRect(page, 'cof-shape')
{
  const clip = clipNear(shapeRect0, 120, 140, 700, 600)
  if (clip) {
    await page.screenshot({ path: `${OUT}/q1-node-cof-shape.png`, clip })
  } else {
    report.notes.push('q1-node-cof-shape: нет кликабельной области во вьюпорте, сохранён полный кадр')
    await page.screenshot({ path: `${OUT}/q1-node-cof-shape.png` })
  }
}

// ---------- Q4: видимость хендлов в покое и при наведении ----------
const restHandles = await nodeHandleInventory(page, 'cof-shape')
const shapeRect = await nodeRect(page, 'cof-shape')
const q4Clip = clipNear(shapeRect, 120, 140, 700, 600)
const pick = (h) => ({
  opacity: h.opacity,
  backgroundColor: h.backgroundColor,
  borderColor: h.borderColor,
  size: `${h.width}×${h.height}`,
  slotPos: h.slotPos,
})
if (shapeRect) {
  await page.mouse.move(shapeRect.x + shapeRect.width / 2, shapeRect.y + shapeRect.height / 2)
  await page.waitForTimeout(700)
}
const hoverHandles = await nodeHandleInventory(page, 'cof-shape')
report.q4_handleVisibility = {
  rest: restHandles ? { top: restHandles.top.map(pick), left: restHandles.left.map(pick) } : null,
  hover: hoverHandles ? { top: hoverHandles.top.map(pick), left: hoverHandles.left.map(pick) } : null,
  note: shapeRect ? null : 'cof-shape вне вьюпорта — наведение пропущено',
}
if (q4Clip) {
  await page.screenshot({ path: `${OUT}/q4-node-hover.png`, clip: q4Clip })
  await page.mouse.move(10, 10)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/q4-node-rest.png`, clip: q4Clip })
} else {
  await page.mouse.move(10, 10)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/q4-node-hover.png` })
  await page.screenshot({ path: `${OUT}/q4-node-rest.png` })
  report.notes.push('q4: клик вне вьюпорта, сохранены полные кадры hover/rest')
}

// ---------- Q2: добиваем верхнюю сторону cof-shape до 8 подключений мышью ----------
const SOURCES = [
  'cof-checkup', 'cof-sleep', 'cof-strength', 'cof-cardio',
  'cof-recover', 'cof-body', 'cof-mind', 'cof-learn',
]
const drags = []
for (const src of SOURCES) {
  const before = await readGraph(page)
  let srcBox = await centerHandleBox(page, src, 'right')
  let dstBox = await centerHandleBox(page, 'cof-shape', 'top')
  if (!inViewport(srcBox)) {
    const r = await nodeRect(page, src)
    if (r) await panBy(page, r.x + r.width / 2 - 520, r.y + r.height / 2 - 520)
    srcBox = await centerHandleBox(page, src, 'right')
    dstBox = await centerHandleBox(page, 'cof-shape', 'top')
  }
  if (!srcBox || !dstBox) {
    drags.push({ from: src, skipped: 'handle не найден в DOM' })
    continue
  }
  if (!inViewport(srcBox) || !inViewport(dstBox)) {
    drags.push({
      from: src,
      skipped: 'src/dst не помещаются во вьюпорт одновременно',
      srcInViewport: inViewport(srcBox),
      dstInViewport: inViewport(dstBox),
    })
    continue
  }
  const dstTopmost = await handleTopAt(page, dstBox)
  await dragConnect(page, srcBox, dstBox)
  const after = await readGraph(page)
  const beforeIds = new Set(before.edges.map((e) => e.id))
  const newEdges = after.edges.filter((e) => !beforeIds.has(e.id))
  const removed = before.edges.filter((e) => !after.edges.some((x) => x.id === e.id))
  const inv = await nodeHandleInventory(page, 'cof-shape')
  drags.push({
    from: src,
    dstHandleTopmost: dstTopmost,
    newEdges: newEdges.map((e) => ({
      id: e.id, source: e.source, target: e.target,
      sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
      targetSlot: parseInNode(e.targetHandle)?.slot,
    })),
    removedEdges: removed.map((e) => e.id),
    shapeTopHandleCount: inv?.top?.length ?? null,
  })
}
// Итоговое состояние стороны top для cof-shape: сколько рёбер и какие слоты.
const graphAfterDrags = await readGraph(page)
const topEdgesAfter = graphAfterDrags.edges.filter((e) => {
  const sp = parseInNode(e.sourceHandle)
  const tp = parseInNode(e.targetHandle)
  return (e.source === 'cof-shape' && sp && sp.side === 'top') ||
    (e.target === 'cof-shape' && tp && tp.side === 'top')
})
const slotCounts = {}
topEdgesAfter.forEach((e) => {
  const sp = parseInNode(e.sourceHandle)
  const tp = parseInNode(e.targetHandle)
  const slot = (e.source === 'cof-shape' ? sp : tp)?.slot
  slotCounts[slot] = (slotCounts[slot] || 0) + 1
})
const invAfter = await nodeHandleInventory(page, 'cof-shape')
const shapeRectAfter = await nodeRect(page, 'cof-shape')
{
  const clip = clipNear(shapeRectAfter, 160, 180, 800, 700)
  if (clip) {
    await page.screenshot({ path: `${OUT}/q2-after-8-drags.png`, clip })
  } else {
    await page.screenshot({ path: `${OUT}/q2-after-8-drags.png` })
    report.notes.push('q2-after-8-drags: клик вне вьюпорта, сохранён полный кадр')
  }
}
await page.screenshot({ path: `${OUT}/q2-board-full.png` })
report.q2_eighthConnection = {
  drags,
  topEdgeCountAfter: topEdgesAfter.length,
  edgesPerSlot: slotCounts,
  topHandleCountAfter: invAfter?.top?.length ?? null,
}

// ---------- Q3a: повторное соединение той же пары (cof-food → cof-shape) ----------
{
  const before = await readGraph(page)
  const srcBox = await centerHandleBox(page, 'cof-food', 'right')
  const dstBox = await centerHandleBox(page, 'cof-shape', 'top')
  const ok = srcBox && dstBox && inViewport(srcBox) && inViewport(dstBox)
  if (ok) await dragConnect(page, srcBox, dstBox)
  const after = await readGraph(page)
  const added = after.edges.filter((e) => !before.edges.some((x) => x.id === e.id))
  report.q3_secondSameSide = {
    duplicatePair: {
      attempted: 'cof-food → cof-shape (пара уже соединена demo-ребром)',
      skipped: ok ? null : 'handle не найден или вне вьюпорта',
      edgesBefore: before.edges.length,
      edgesAfter: after.edges.length,
      newEdges: added.map((e) => e.id),
    },
  }
}

// ---------- Q3b: две новые вехи и два подключения к одной стороне ----------
{
  const created = await page.evaluate(() => {
    const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
    const store = el.__vue_app__.config.globalProperties.$pinia._s.get('branches')
    const branch = store.branches[0]
    // Ставим пробы рядом с видимым узлом cof-shape, чтобы мышью дотягивать
    // до хендлов внутри viewport.
    const anchor = branch.milestones.find((m) => m.id === 'cof-shape')?.position ||
      branch.position || { x: 100, y: 100 }
    const a = store.addMilestoneWithoutEdge(branch.id, 'QA probe A', { x: anchor.x + 260, y: anchor.y + 220 })
    const b = store.addMilestoneWithoutEdge(branch.id, 'QA probe B', { x: anchor.x + 20, y: anchor.y + 380 })
    const c = store.addMilestoneWithoutEdge(branch.id, 'QA probe C', { x: anchor.x + 480, y: anchor.y + 380 })
    return { a: a.id, b: b.id, c: c.id }
  })
  await page.waitForSelector(`.vue-flow__node[data-id="${created.a}"] .vue-flow__handle`, {
    timeout: 20000,
  }).catch(() => report.notes.push('Q3b: узел QA probe A не появился с хендлами за 20с'))
  await page.waitForTimeout(800)
  await centerNode(page, created.a, 720, 520)
  const seq = []
  for (const src of [created.b, created.c]) {
    const before = await readGraph(page)
    const srcBox = await centerHandleBox(page, src, 'right')
    const dstBox = await centerHandleBox(page, created.a, 'top')
    if (!srcBox || !dstBox) {
      seq.push({ from: src, skipped: 'handle не найден', srcBox: !!srcBox, dstBox: !!dstBox })
      continue
    }
    await dragConnect(page, srcBox, dstBox)
    const after = await readGraph(page)
    const newEdges = after.edges.filter((e) => !before.edges.some((x) => x.id === e.id))
    const inv = await nodeHandleInventory(page, created.a)
    seq.push({
      from: src,
      newEdges: newEdges.map((e) => ({
        source: e.source, target: e.target,
        targetHandle: e.targetHandle,
        targetSlot: parseInNode(e.targetHandle)?.slot,
      })),
      topHandleCountOnA: inv?.top?.length ?? null,
    })
  }
  const aRect = await nodeRect(page, created.a)
  const aClip = clipNear(aRect, 140, 160, 720, 640)
  if (aClip) {
    await page.screenshot({ path: `${OUT}/q3-two-connections-same-side.png`, clip: aClip })
  } else if (aRect) {
    await page.screenshot({ path: `${OUT}/q3-two-connections-same-side.png` })
    report.notes.push('q3: клик вне вьюпорта, сохранён полный кадр')
  }
  report.q3_secondSameSide = report.q3_secondSameSide || {}
  report.q3_secondSameSide.twoFreshMilestones = { created, seq }
}

// ---------- Q5: финальные инварианты стора и DOM ----------
{
  const g = await readGraph(page)
  const slotRe = /-s\d+-/
  const legacy = g.edges.filter((e) =>
    slotRe.test(e.sourceHandle || '') || slotRe.test(e.targetHandle || '')
  )
  const topHandles = new Set()
  g.edges.forEach((e) => {
    if (e.source === 'cof-shape' && parseInNode(e.sourceHandle)?.side === 'top')
      topHandles.add(e.sourceHandle)
    if (e.target === 'cof-shape' && parseInNode(e.targetHandle)?.side === 'top')
      topHandles.add(e.targetHandle)
  })
  const dom = await nodeHandleInventory(page, 'cof-shape')
  report.q5_finalInvariants = {
    totalEdges: g.edges.length,
    legacySlotHandleEdges: legacy.map((e) => ({
      id: e.id, sourceHandle: e.sourceHandle, targetHandle: e.targetHandle,
    })),
    distinctTopHandlesOnShape: [...topHandles],
    domHandleCounts: dom && {
      total: dom.top.length + dom.right.length + dom.bottom.length + dom.left.length,
      top: dom.top.length, right: dom.right.length,
      bottom: dom.bottom.length, left: dom.left.length,
    },
  }
}

report.finishedAt = new Date().toISOString()
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
await browser.close()
