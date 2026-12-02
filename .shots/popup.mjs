import { chromium } from 'playwright'
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(4000)
await page.getByRole('button', { name: /поддержать/i }).first().click()
await page.waitForTimeout(1500)
const rows = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement)
  const list = []
  document.querySelectorAll('.donate-panel button, .donate-panel .app-button').forEach((el) => {
    const cs = getComputedStyle(el)
    const parent = getComputedStyle(el.parentElement)
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)
    list.push({ label, color: cs.color, bg: cs.backgroundColor, parentColor: parent.color, parentCls: el.parentElement.className.toString().slice(0, 26) })
  })
  return { accent: root.getPropertyValue('--color-accent').trim(), ink: root.getPropertyValue('--color-accent-ink').trim(), list }
})
console.log('accent:', rows.accent, '• accent-ink:', rows.ink)
rows.list.forEach((r) => console.log(`  ${r.label.padEnd(24)} | color ${r.color.padEnd(20)} | bg ${r.bg.padEnd(22)} | родитель ${r.parentColor} (${r.parentCls})`))
await browser.close()
