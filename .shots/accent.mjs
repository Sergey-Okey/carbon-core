import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(4000)
const out = await page.evaluate(() => {
  const rootAccent = getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim()
  const rows = []
  document.querySelectorAll('button').forEach((el) => {
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 22)
    if (!label) return
    let node = el.parentElement
    let local = null
    while (node && node !== document.documentElement) {
      const v = getComputedStyle(node).getPropertyValue('--color-accent').trim()
      if (v && v !== rootAccent) { local = { cls: node.className.toString().slice(0, 34), value: v }; break }
      node = node.parentElement
    }
    const own = getComputedStyle(el).getPropertyValue('--color-accent').trim()
    rows.push({ label, own, local })
  })
  return { rootAccent, rows: rows.slice(0, 16) }
})
console.log('корневой акцент:', out.rootAccent)
out.rows.forEach((r) => console.log(`  ${r.label.padEnd(22)} | свой: ${r.own.padEnd(9)} | локальный предок: ${r.local ? r.local.value + ' @ ' + r.local.cls : '—'}`))
await browser.close()
