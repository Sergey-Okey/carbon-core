// Одноразовая проверка (НЕ КОММИТИТЬ): scrub-моушен пина на проде.
// Пин управляется скроллом, поэтому ждём недостаточно — крутим колесо через #flow
// и считаем вариации stroke-dasharray дуги и прогресс ScrollTrigger.
// Запуск из корня репо: node scripts/tmp-prod-pin-scrub.mjs [w] [h]
import { chromium } from 'playwright'

const URL = 'https://cof-board.com/onboarding'
const W = Number(process.argv[2] || 1440)
const H = Number(process.argv[3] || 900)

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: W, height: H } })
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))

await page.goto(URL, { waitUntil: 'load', timeout: 60000 })
await page.waitForTimeout(3000)

await page.evaluate(() => {
  const f = document.getElementById('flow')
  if (f) window.scrollTo(0, f.offsetTop - 40)
})
await page.waitForTimeout(600)

const dashes = new Set()
const notes = new Set()
const probes = new Set()
let pinnedFrames = 0

for (let i = 0; i < 60; i++) {
  await page.mouse.wheel(0, 260)
  await page.waitForTimeout(90)
  const s = await page.evaluate(() => {
    const wire = document.querySelector('#flow [data-flow-wire]')
    const note = document.querySelector('#flow [data-flow-note]')
    const spacer = document.querySelector('#flow .pin-spacer')
    const inner = document.querySelector('.flow__inner')
    const st = window.ScrollTrigger?.getAll?.() || []
    const mine = st.find((t) => t.pin && t.trigger && t.trigger.id === 'flow')
    return {
      dash: wire ? getComputedStyle(wire).strokeDasharray.slice(0, 34) : null,
      note: note ? getComputedStyle(note).opacity : null,
      isPinned: !!spacer && getComputedStyle(inner).position === 'fixed',
      progress: mine ? Math.round(mine.progress * 100) / 100 : null,
    }
  })
  if (s.dash) dashes.add(s.dash)
  if (s.note) notes.add(s.note)
  if (s.progress !== null) probes.add(s.progress)
  if (s.isPinned) pinnedFrames++
}

console.log(`${W}x${H}: pinnedFrames=${pinnedFrames} dashVariants=${dashes.size} noteVariants=${notes.size} progressSteps=${probes.size}`)
console.log('progress:', [...probes].join(','))
console.log('notes:', [...notes].join(','))
console.log('errors:', errors.length, errors.slice(0, 2).join(' | '))
await browser.close()
