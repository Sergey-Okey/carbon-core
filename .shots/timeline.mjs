import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => {
  localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark' }))
  window.__log = []
  const read = () => document.documentElement ? (document.documentElement.style.getPropertyValue('--color-accent') || '(пусто)') : '(нет html)'
  setInterval(() => window.__log.push([Math.round(performance.now()), read(), document.documentElement.className.slice(0, 24)]), 250)
})
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(6000)
const log = await page.evaluate(() => window.__log.filter((r) => r[0] < 6000).filter((_, i) => i % 4 === 0).slice(0, 18))
log.forEach((r) => console.log(`${String(r[0]).padStart(5)} мс | accent: ${String(r[1]).padEnd(9)} | class: ${r[2]}`))
await browser.close()
