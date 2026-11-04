// Одноразовый QA-замер (НЕ КОММИТИТЬ): scrub-анимации pinned-сцен на живом проде.
// Методика: пин доказывается геометрией — секция держит rect.top≈0 на длинном
// непрерывном прогоне scrollY (start 'top top'); окно сцены перечитывается перед
// каждым прогоном, чтобы пережить поздний ScrollTrigger.refresh от баннера согласия.
// GSAP на window не предполагается: свойства читаем из computed-стилей.
// Запуск из корня репо: node scripts/tmp-hound-scrub-verify.mjs 1440x900
// Вьюпорты: 1440x900 | 1280x800 | 390x844 (пины) | 632x570 (time fallback).
import { chromium } from 'playwright'
import { writeFileSync, mkdirSync } from 'node:fs'

const URL = 'https://cof-board.com/onboarding'
const OUT_DIR = 'C:/Users/serge/AppData/Local/Temp/hound-scenefit'
const VIEWS = {
  '1440x900': { width: 1440, height: 900 },
  '1280x800': { width: 1280, height: 800 },
  '390x844': { width: 390, height: 844 },
  '632x570': { width: 632, height: 570 },
}

const view = process.argv[2]
if (!VIEWS[view]) {
  console.error('unknown view, use one of: ' + Object.keys(VIEWS).join(' '))
  process.exit(1)
}
mkdirSync(OUT_DIR, { recursive: true })

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: VIEWS[view], reducedMotion: 'no-preference' })
const page = await ctx.newPage()

const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300))
})

await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
await page.waitForSelector('#flow [data-flow-wire]', { timeout: 60000 })
await page.waitForTimeout(6500)

const vis = await page.evaluate(() => document.visibilityState)
if (vis !== 'visible') {
  console.error('visibilityState = ' + vis + ' — замер прерван (rAF заморожен)')
  await browser.close()
  process.exit(2)
}

// Стабилизация: высота документа не меняется 3 проверки подряд (баннер согласия
// и поздние refresh'и двигают пины), максимум ~25 с.
let lastDocH = -1
let stableLoops = 0
for (let i = 0; i < 25 && stableLoops < 3; i++) {
  await page.waitForTimeout(1000)
  const h = await page.evaluate(() => document.documentElement.scrollHeight)
  if (h === lastDocH) stableLoops++
  else stableLoops = 0
  lastDocH = h
}
// Микро-дёргание скролла: все pending-обновления ScrollTrigger отработают до замеров.
await page.evaluate(() => window.scrollTo({ top: 140, behavior: 'instant' }))
await page.waitForTimeout(600)
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
await page.waitForTimeout(1500)

const meta = await page.evaluate(() => {
  const res = { scenes: {}, extras: {} }
  for (const id of ['flow', 'rule', 'showcase']) {
    const sec = document.getElementById(id)
    if (!sec) continue
    const spacer = sec.closest('.pin-spacer')
    const inner = sec.querySelector('.flow__inner, .rule__inner, .showcase__inner')
    res.scenes[id] = {
      spacerPresent: !!spacer,
      absTop: Math.round(sec.getBoundingClientRect().top + window.scrollY),
      secH: sec.offsetHeight,
      pinDist: spacer ? Math.round(spacer.offsetHeight - sec.offsetHeight) : 0,
      fit: inner ? getComputedStyle(inner).zoom : null,
      compact: inner ? /is-fit-compact|is-fit-axis/.test(inner.className) : null,
    }
  }
  res.extras.pinSpacers = document.querySelectorAll('.pin-spacer').length
  res.extras.gsapOnWindow = !!window.gsap
  res.extras.scrollTriggerOnWindow = !!window.ScrollTrigger
  res.extras.scrollTriggerGetAllCount =
    window.ScrollTrigger && window.ScrollTrigger.getAll ? window.ScrollTrigger.getAll().length : null
  res.extras.vh = window.innerHeight
  res.extras.docH = document.documentElement.scrollHeight
  return res
})

async function snapshot(y, id) {
  return page.evaluate(
    ({ targetY, secId }) => {
      const num = (s) => {
        const n = parseFloat(String(s))
        return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : String(s)
      }
      const secTops = {}
      for (const q of ['flow', 'rule', 'showcase']) {
        const sec = document.getElementById(q)
        secTops[q] = sec ? Math.round(sec.getBoundingClientRect().top * 100) / 100 : null
      }
      const wires = [...document.querySelectorAll('#flow [data-flow-wire]')].map((w) => {
        const cs = getComputedStyle(w)
        return { dasharray: cs.strokeDasharray, dashoffset: cs.strokeDashoffset }
      })
      const stageOpacities = [...document.querySelectorAll('#flow [data-flow-card="stage"]')].map((el) =>
        num(getComputedStyle(el).opacity),
      )
      const flowNote = document.querySelector('#flow [data-flow-note]')
      const slotCards = [...document.querySelectorAll('#rule [data-rule-slot] .rule-card')].map((el) => {
        const cs = getComputedStyle(el)
        return { o: num(cs.opacity), t: cs.transform }
      })
      const halo = document.querySelector('#rule [data-rule-halo]')
      const shelf = document.querySelector('#rule [data-rule-shelf-card]')
      const texts = [...document.querySelectorAll('#rule p, #rule span')].map((e) => e.textContent)
      const dayText = texts.find((t) => t && t.includes('из 3')) || null
      const archivedHint = texts.find((t) => t && t.includes('в архиве')) || null
      const shelfEmpty = !!document.querySelector('#rule [data-rule-shelf-empty]')
      const showcaseCards = [...document.querySelectorAll('#showcase [data-showcase-card]')].map((el) => {
        const cs = getComputedStyle(el)
        return { id: el.getAttribute('data-showcase-card'), o: num(cs.opacity), t: cs.transform }
      })
      return {
        y: Math.round(window.scrollY),
        askedY: targetY,
        held: secTops[secId] !== null && Math.abs(secTops[secId]) <= 2.5,
        tops: secTops,
        wires,
        stageOpacities,
        flowNoteO: flowNote ? num(getComputedStyle(flowNote).opacity) : null,
        slotCards,
        haloO: halo ? num(getComputedStyle(halo).opacity) : null,
        haloT: halo ? getComputedStyle(halo).transform : null,
        shelfO: shelf ? num(getComputedStyle(shelf).opacity) : null,
        dayText,
        archivedHint,
        shelfEmpty,
        showcaseCards,
      }
    },
    { targetY: y, secId: id },
  )
}

// Прогон сцены мелкими шагами от подхода до конца пина (+захват за краем).
// Окно перечитывается с нуля: absTop/spacer актуальны на момент прогона.
async function scrubScene(id) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.waitForTimeout(900)
  const s = await page.evaluate((secId) => {
    const sec = document.getElementById(secId)
    if (!sec) return null
    const spacer = sec.closest('.pin-spacer')
    return {
      absTop: Math.round(sec.getBoundingClientRect().top + window.scrollY),
      pinDist: spacer ? Math.round(spacer.offsetHeight - sec.offsetHeight) : 0,
      spacerPresent: !!spacer,
    }
  }, id)
  if (!s) return null
  const vh = meta.extras.vh
  const step = 32
  const from = Math.max(0, s.absTop - Math.round(vh * 0.3))
  const to = Math.min(meta.extras.docH - vh, s.absTop + Math.max(s.pinDist, 0) + Math.round(vh * 0.45))
  const frames = []
  let shotDone = false
  for (let y = from; y <= to; y += step) {
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), y)
    await page.waitForTimeout(105)
    const f = await snapshot(y, id)
    frames.push(f)
    if (!shotDone && f.held && frames.filter((x) => x.held).length >= 10) {
      await page.screenshot({ path: `${OUT_DIR}/${view}-${id}-midpin.png` })
      shotDone = true
    }
  }
  if (!shotDone) await page.screenshot({ path: `${OUT_DIR}/${view}-${id}-pass.png` })

  // Самый длинный непрерывный прогон held-кадров: доказательство пина.
  let run = 0
  let best = 0
  let curStart = null
  let bestStartY = null
  let bestEndY = null
  for (const f of frames) {
    if (f.held) {
      if (run === 0) curStart = f.y
      run++
      if (run > best) {
        best = run
        bestStartY = curStart
        bestEndY = f.y
      }
    } else run = 0
  }
  const pinHeld = best >= 8 && bestEndY - bestStartY >= vh * 0.5
  const inPin = pinHeld ? frames.filter((f) => f.held) : frames

  const wireVariants = [0, 1, 2].map((w) => ({
    wire: w,
    dasharray: new Set(inPin.map((f) => f.wires[w]?.dasharray ?? '')).size,
    dashoffset: new Set(inPin.map((f) => f.wires[w]?.dashoffset ?? '')).size,
  }))
  return {
    spacerPresent: s.spacerPresent,
    pinStartAbsTop: s.absTop,
    pinDistFromSpacer: s.pinDist,
    pinHeld,
    heldRunFrames: best,
    heldRunScrollPx: best > 0 ? Math.round(bestEndY - bestStartY) : 0,
    rectTopJitterPx: best > 0 ? Math.round(Math.max(...inPin.map((f) => Math.abs(f.tops[id])))) : null,
    framesTotal: frames.length,
    wireVariants,
    stageOpacityVariants: new Set(inPin.flatMap((f) => f.stageOpacities.map(String))).size,
    flowNoteVariants: new Set(inPin.map((f) => String(f.flowNoteO))).size,
    ruleSlotCardVariants: [0, 1, 2].map(
      (c) => new Set(inPin.map((f) => `${f.slotCards[c]?.o}|${(f.slotCards[c]?.t || '').slice(0, 44)}`)).size,
    ),
    ruleHaloVariants: new Set(inPin.map((f) => `${f.haloO}|${(f.haloT || '').slice(0, 44)}`)).size,
    ruleShelfVariants: new Set(inPin.map((f) => String(f.shelfO))).size,
    ruleDayTextVariants: new Set(inPin.map((f) => String(f.dayText))).size,
    ruleArchivedVariants: new Set(inPin.map((f) => `${f.archivedHint}|${f.shelfEmpty}`)).size,
    showcaseCardVariants: [0, 1, 2, 3, 4, 5, 6].map(
      (c) => new Set(inPin.map((f) => `${f.showcaseCards[c]?.o}|${(f.showcaseCards[c]?.t || '').slice(0, 48)}`)).size,
    ),
    frames,
  }
}

const report = { view, vp: VIEWS[view], meta, scenes: {} }
await page.screenshot({ path: `${OUT_DIR}/${view}-top.png` })

if (view !== '632x570') {
  for (const id of ['flow', 'rule', 'showcase']) report.scenes[id] = await scrubScene(id)
} else {
  // Fallback-ветка: пина нет, хореография #flow идёт временем после входа секции.
  const flow = meta.scenes.flow
  report.fallback = { pins: meta.extras.pinSpacers, spacerPresentByScene: Object.fromEntries(Object.entries(meta.scenes).map(([k, v]) => [k, v.spacerPresent])) }
  const yTarget = Math.max(0, flow.absTop - meta.extras.vh * 0.7)
  await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), yTarget)
  const collected = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = []
        let i = 0
        const grab = () => {
          const wires = [...document.querySelectorAll('#flow [data-flow-wire]')].map((w) => {
            const cs = getComputedStyle(w)
            return cs.strokeDasharray + '//' + cs.strokeDashoffset
          })
          const st = [...document.querySelectorAll('#flow [data-flow-card="stage"]')].map((el) =>
            getComputedStyle(el).opacity,
          )
          const note = document.querySelector('#flow [data-flow-note]')
          const rule = [...document.querySelectorAll('#rule [data-rule-slot] .rule-card')].map((el) =>
            getComputedStyle(el).opacity,
          )
          const dayTxt = [...document.querySelectorAll('#rule p, #rule span')].map((e) => e.textContent).find((t) => t && t.includes('из 3'))
          frames.push({
            t: Date.now(),
            y: Math.round(window.scrollY),
            vis: document.visibilityState,
            wires,
            stage: st.join(','),
            note: note ? getComputedStyle(note).opacity : null,
            ruleSlots: rule.join(','),
            day: dayTxt,
          })
          if (++i < 34) setTimeout(grab, 100)
          else resolve(frames)
        }
        grab()
      }),
  )
  const dw = new Set()
  for (const f of collected) for (const w of f.wires) dw.add(w)
  report.fallback.flowTimeChoreography = {
    dashStateVariants: dw.size,
    stageOpacityVariants: new Set(collected.map((f) => f.stage)).size,
    noteOpacityVariants: new Set(collected.map((f) => String(f.note))).size,
    ruleSlotOpacityVariants: new Set(collected.map((f) => f.ruleSlots)).size,
    ruleDayVariants: new Set(collected.map((f) => String(f.day))).size,
    sampledMs: collected.length ? collected[collected.length - 1].t - collected[0].t : 0,
    hiddenFrames: collected.filter((f) => f.vis === 'hidden').length,
  }
  report.fallback.collected = collected
  await page.screenshot({ path: `${OUT_DIR}/${view}-flow-fallback.png` })
}

report.errors = { list: errors }
const outPath = `${OUT_DIR}/scrub-${view}-v2.json`
writeFileSync(outPath, JSON.stringify(report, null, 1))

console.log('VIEW', view)
console.log(
  'gsapOnWindow=', meta.extras.gsapOnWindow,
  'ScrollTriggerOnWindow=', meta.extras.scrollTriggerOnWindow,
  'stGetAll=', meta.extras.scrollTriggerGetAllCount,
  'pinSpacers=', meta.extras.pinSpacers,
  'docH=', meta.extras.docH,
  'vh=', meta.extras.vh,
)
for (const [id, sc] of Object.entries(report.scenes)) {
  if (!sc) continue
  console.log(
    `#${id}: spacer=${sc.spacerPresent} pinHeld=${sc.pinHeld} heldRun=${sc.heldRunFrames}f/${sc.heldRunScrollPx}px jitter=${sc.rectTopJitterPx}px | ` +
      `wires=${JSON.stringify(sc.wireVariants)} stage=${sc.stageOpacityVariants} note=${sc.flowNoteVariants} | ` +
      `rule slots=${JSON.stringify(sc.ruleSlotCardVariants)} halo=${sc.ruleHaloVariants} shelf=${sc.ruleShelfVariants} day=${sc.ruleDayTextVariants} arch=${sc.ruleArchivedVariants} | ` +
      `showcase=${JSON.stringify(sc.showcaseCardVariants)}`,
  )
}
if (report.fallback) {
  console.log('fallback pins=', report.fallback.pins, JSON.stringify(report.fallback.flowTimeChoreography))
}
console.log('errors:', errors.length)
for (const e of errors.slice(0, 8)) console.log('  -', e)
console.log('saved', outPath)

await browser.close()
