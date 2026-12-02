import { chromium } from 'playwright'
const browser = await chromium.launch()
for (const theme of ['dark', 'light']) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.waitForTimeout(3500)
  if (theme === 'light') await page.evaluate(() => document.documentElement.classList.add('light-theme'))
  await page.waitForTimeout(500)
  const data = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const rows = []
    document.querySelectorAll('button, .app-button').forEach((el) => {
      const cs = getComputedStyle(el)
      const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 26)
      if (!label) return
      rows.push({ label, cls: el.className.toString().slice(0, 40), color: cs.color, bg: cs.backgroundColor })
    })
    return { accent: root.getPropertyValue('--color-accent').trim(), accentInk: root.getPropertyValue('--color-accent-ink').trim(), rows: rows.slice(0, 14) }
  })
  console.log('---', theme, 'accent:', data.accent, 'ink:', data.accentInk)
  data.rows.forEach((r) => console.log(`  ${r.label.padEnd(26)} | ${r.cls.padEnd(40)} | color ${r.color} | bg ${r.bg}`))
  await page.close()
}
await browser.close()
