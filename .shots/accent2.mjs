import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => {
  localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: 'violet' }))
})
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(5000)
const info = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement)
  const btn = document.querySelector('.app-button.variant-primary')
  return {
    stored: localStorage.getItem('carbon-settings'),
    accent: root.getPropertyValue('--color-accent').trim(),
    accentInk: root.getPropertyValue('--color-accent-ink').trim(),
    primaryBtnBg: btn ? getComputedStyle(btn).backgroundColor : 'нет кнопки',
  }
})
console.log(JSON.stringify(info, null, 1))
await browser.close()
