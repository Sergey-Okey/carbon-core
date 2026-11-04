// Одноразовая проверка: работают ли reveal-анимации на проде после cddeb205.
// Два вьюпорта: высокий (пины должны зарегистрироваться) и 632x570 (окно владельца).
import { chromium } from 'playwright'

const URL = 'https://cof-board.com/onboarding'
const OUT = process.argv[2] || 'C:/Users/serge/AppData/Local/Temp/anim-check.json'

const targets = [
  '[data-collab-reveal]',
  '[data-handoff-reveal]',
  '.flow__inner',
  '.rule__inner',
  '.showcase',
  '.nav',
]

async function probe(browser, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200))
  })
  await page.goto(URL, { waitUntil: 'load' })
  await page.waitForTimeout(2500)

  const pins = await page.evaluate(() => document.querySelectorAll('.pin-spacer').length)

  // Прокручиваем колесом к хвосту и снимаем подпись inline-стилей целей.
  const samples = []
  for (let i = 0; i < 40; i++) {
    await page.mouse.wheel(0, 420)
    await page.waitForTimeout(120)
    const snap = await page.evaluate((sel) => {
      const out = []
      for (const s of sel) {
        const el = document.querySelector(s)
        if (!el) continue
        const st = el.getAttribute('style') || ''
        out.push({
          sel: s,
          style: st.slice(0, 90),
          opacity: getComputedStyle(el).opacity,
          y: Math.round(el.getBoundingClientRect().y),
        })
      }
      return {
        scrollY: Math.round(window.scrollY),
        docH: Math.round(document.body.scrollHeight),
        vis: document.visibilityState,
        items: out,
      }
    }, targets)
    samples.push(snap)
    if (snap.scrollY + height >= snap.docH) break
  }

  // Сколько промежуточных значений opacity встречалось (признак плавности)
  const ops = new Set()
  for (const s of samples) for (const it of s.items) ops.add(it.opacity)

  await ctx.close()
  return { width, height, pins, errors, ops: [...ops], tail: samples.slice(-3) }
}

const browser = await chromium.launch()
const results = []
results.push(await probe(browser, 1440, 900))
results.push(await probe(browser, 632, 570))
await browser.close()

const fs = await import('node:fs')
fs.writeFileSync(OUT, JSON.stringify(results, null, 2))
for (const r of results) {
  console.log(
    `${r.width}x${r.height}: pins=${r.pins} errors=${r.errors.length} distinct-opacity=${r.ops.length}`,
  )
  if (r.errors.length) console.log('  err:', r.errors.slice(0, 3).join(' | '))
  console.log('  ops:', r.ops.join(','))
  console.log('  tail:', JSON.stringify(r.tail.map((t) => ({ y: t.scrollY, i: t.items.map((x) => x.opacity + '@' + x.y) }))))
}
console.log('saved', OUT)
