// Одноразовая проверка (НЕ КОММИТИТЬ): какой элемент даёт 8 px при --scene-fit 0.8.
// Запуск из корня репо: node scripts/tmp-smallest-glyph.mjs
import { chromium } from 'playwright'

const URL = 'https://cof-board.com/onboarding'

async function probe(browser, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await ctx.newPage()
  await page.goto(URL, { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(3000)
  const res = await page.evaluate(() => {
    const out = []
    for (const id of ['flow', 'rule', 'showcase']) {
      const sec = document.getElementById(id)
      if (!sec) continue
      const inner = sec.querySelector('.flow__inner, .rule__inner, .showcase__inner')
      const fit = parseFloat(getComputedStyle(inner).zoom) || 1
      const items = []
      for (const el of sec.querySelectorAll('p,span,h1,h2,h3,h4,li,button')) {
        const cs = getComputedStyle(el)
        if (cs.display === 'none' || cs.visibility === 'hidden') continue
        if (!el.textContent.trim()) continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        items.push({
          px: Math.round(parseFloat(cs.fontSize) * fit * 10) / 10,
          base: cs.fontSize,
          cls: (el.className || '').toString().slice(0, 46),
          text: el.textContent.trim().slice(0, 34),
        })
      }
      items.sort((a, b) => a.px - b.px)
      out.push({ id, fit, smallest: items.slice(0, 3) })
    }
    return out
  })
  await ctx.close()
  return res
}

const browser = await chromium.launch()
for (const [w, h] of [[1440, 900], [390, 844]]) {
  console.log(`=== ${w}x${h}`)
  for (const s of await probe(browser, w, h)) {
    console.log(`  ${s.id} fit=${s.fit}`)
    for (const it of s.smallest) console.log(`    ${it.px}px (base ${it.base}) .${it.cls} «${it.text}»`)
  }
}
await browser.close()
