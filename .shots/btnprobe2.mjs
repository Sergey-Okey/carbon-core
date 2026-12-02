import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => { localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark' })) })
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForSelector('.footer__donate', { timeout: 60000 })
await page.waitForTimeout(5000)
const rows = await page.evaluate(() => {
  const out = []
  document.querySelectorAll('button').forEach((el) => {
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)
    if (!label) return
    const cs = getComputedStyle(el)
    out.push({ label, cls: el.className.toString().slice(0, 34), color: cs.color, bg: cs.backgroundColor })
  })
  return { accent: getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim(), out: out.slice(0, 14) }
})
console.log('акцент:', rows.accent)
rows.out.forEach((r) => console.log(`  ${r.label.padEnd(24)} | ${r.cls.padEnd(34)} | color ${r.color.padEnd(22)} | bg ${r.bg}`))
await browser.close()
