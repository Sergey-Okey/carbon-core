// Одноразовая проверка после пуша e8991f2d (НЕ КОММИТИТЬ): моушен на живом проде.
// Три вьюпорта: 1440x900 (пины), 632x570 (окно владельца, fallback-хореография),
// 390x844 (мобильный баннер согласия поверх сцены).
// Запуск из корня репо: node scripts/tmp-prod-motion-check.mjs [out.json]
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'

const URL = 'https://cof-board.com/onboarding'
const OUT = process.argv[2] || 'C:/Users/serge/AppData/Local/Temp/prod-motion-check.json'

const VIEWS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'owner-632x570', width: 632, height: 570 },
  { name: 'mobile-390x844', width: 390, height: 844 },
]

// Снимаем кадры, пока секция #flow играет: рисунки дуг, прозрачность узлов и карт.
async function sampleFlow(page, height) {
  // Ставим #flow в начало кадра и прокручиваем чуть-чуть, чтобы триггер 'top 88%' сработал.
  await page.evaluate(() => {
    const f = document.querySelector('#flow')
    if (f) window.scrollTo(0, f.offsetTop - 100)
  })
  await page.waitForTimeout(400)

  const frames = []
  for (let i = 0; i < 45; i++) {
    const snap = await page.evaluate(() => {
      const wire = document.querySelector('#flow [data-flow-wire]')
      const heads = document.querySelectorAll('#flow [data-flow-head]').length
      const stage = document.querySelector('#flow [data-flow-card="stage"]')
      const note = document.querySelector('#flow [data-flow-note]')
      const goal = document.querySelector('#flow [data-flow-card="goal"] [data-flow-anchor="out"]')
      const dash = wire ? getComputedStyle(wire).strokeDasharray : null
      const da = wire ? getComputedStyle(wire).strokeDashoffset : null
      return {
        y: Math.round(window.scrollY),
        vis: document.visibilityState,
        dash: dash ? dash.slice(0, 40) : null,
        dashoffset: da ? da.slice(0, 30) : null,
        heads,
        goalOpacity: goal ? getComputedStyle(goal).opacity : null,
        stageOpacity: stage ? getComputedStyle(stage).opacity : null,
        stageX: stage ? (stage.getAttribute('style') || '').slice(0, 60) : null,
        noteOpacity: note ? getComputedStyle(note).opacity : null,
      }
    })
    frames.push(snap)
    await page.waitForTimeout(110)
    if (snap.vis === 'hidden') break
  }
  return frames
}

async function probe(browser, vp) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200))
  })
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(3000)

  const out = { ...vp, errors }
  out.pins = await page.evaluate(() => document.querySelectorAll('.pin-spacer').length)

  // Минимальный реально видимый глиф в сценах + --scene-fit и overlap с баннером.
  out.scenes = await page.evaluate(() => {
    const res = []
    for (const id of ['flow', 'rule', 'showcase']) {
      const sec = document.getElementById(id)
      if (!sec) continue
      const inner = sec.querySelector('.flow__inner, .rule__inner, .showcase__inner')
      const fit = inner ? getComputedStyle(inner).zoom : null
      let minPx = Infinity
      for (const el of sec.querySelectorAll('p,span,h1,h2,h3,h4,li,button')) {
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden' || !el.textContent.trim()) continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const px = parseFloat(cs.fontSize) * (parseFloat(fit) || 1)
        if (px < minPx) minPx = px
      }
      const note = sec.querySelector('[data-flow-note], .rule__note, .showcase__note')
      const banner = document.querySelector('.consent__panel')
      let overlap = 0
      if (note && banner) {
        const a = note.getBoundingClientRect()
        const b = banner.getBoundingClientRect()
        overlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
        if (b.height === 0) overlap = 0
      }
      const reserve = getComputedStyle(sec).getPropertyValue('--scene-bottom-reserve').trim()
      res.push({ id, fit, minPx: minPx === Infinity ? null : Math.round(minPx * 10) / 10, overlap: Math.round(overlap), reserve })
    }
    const bannerBox = document.querySelector('.consent__panel')?.getBoundingClientRect()
    return { scenes: res, bannerH: bannerBox ? Math.round(bannerBox.height) : null }
  })

  out.frames = await sampleFlow(page, vp.height)
  const d = new Set()
  const s = new Set()
  const n = new Set()
  for (const f of out.frames) {
    if (f.dash) d.add(f.dash)
    if (f.stageOpacity) s.add(f.stageOpacity)
    if (f.noteOpacity) n.add(f.noteOpacity)
  }
  out.motion = { dashVariants: d.size, stageOpacityVariants: s.size, noteOpacityVariants: n.size }
  out.frames = undefined

  await page.screenshot({ path: OUT.replace('.json', `-${vp.name}.png`) })
  await ctx.close()
  return out
}

const browser = await chromium.launch()
const results = []
for (const vp of VIEWS) {
  results.push(await probe(browser, vp))
  await new Promise((r) => setTimeout(r, 1500))
}
await browser.close()
writeFileSync(OUT, JSON.stringify(results, null, 2))
for (const r of results) {
  console.log(
    `${r.name}: pins=${r.pins} errors=${r.errors.length} dash=${r.motion.dashVariants} stage=${r.motion.stageOpacityVariants} note=${r.motion.noteOpacityVariants}`,
  )
  console.log('   bannerH=', r.scenes.bannerH, 'reserve=', r.scenes.bannerH === null ? 'n/a' : '')
  for (const sc of r.scenes.scenes) console.log(`   ${sc.id}: fit=${sc.fit} minPx=${sc.minPx} overlap=${sc.overlap} reserve=${sc.reserve}`)
  if (r.errors.length) console.log('   err:', r.errors.slice(0, 3).join(' | '))
}
console.log('saved', OUT)
