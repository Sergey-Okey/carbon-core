import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => {
  localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark', theme: 'dark' }))
})
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForSelector('.footer__donate', { timeout: 60000 })
await page.waitForTimeout(4000)
const info = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement)
  const el = (sel) => { const n = document.querySelector(sel); return n ? getComputedStyle(n).color : 'нет' }
  const primary = document.querySelector('.app-button.variant-primary')
  return {
    path: location.pathname,
    inlineAccent: document.documentElement.style.getPropertyValue('--color-accent'),
    cssAccent: root.getPropertyValue('--color-accent').trim(),
    primaryBg: primary ? getComputedStyle(primary).backgroundColor : 'нет',
    footer: el('.footer__donate'), burger: el('.nav__burger'), chev: el('.fnode__chev'),
  }
})
console.log(JSON.stringify(info, null, 1))
await page.locator('.nav').screenshot({ path: '.shots/accent-nav.png' })
await browser.close()
