import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => {
  localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark', theme: 'dark' }))
  localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
})
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(9000)
const info = await page.evaluate(() => {
  const root = getComputedStyle(document.documentElement)
  const probe = ['footer__donate', 'nav__burger', 'nav__theme', 'fnode__chev'].map((cls) => {
    const el = document.querySelector('.' + cls)
    return { cls, color: el ? getComputedStyle(el).color : 'нет' }
  })
  const primary = document.querySelector('.app-button.variant-primary')
  return {
    htmlClass: document.documentElement.className.slice(0, 80),
    inlineAccent: document.documentElement.style.getPropertyValue('--color-accent'),
    cssAccent: root.getPropertyValue('--color-accent').trim(),
    primaryBg: primary ? getComputedStyle(primary).backgroundColor : 'нет',
    probe,
  }
})
console.log(JSON.stringify(info, null, 1))
await browser.close()
