import { chromium } from 'playwright'
const browser = await chromium.launch()
for (let i = 0; i < 2; i += 1) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
  await ctx.addInitScript(() => { localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark' })) })
  const page = await ctx.newPage()
  await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.waitForFunction(() => document.documentElement.classList.contains('is-onboarding'), null, { timeout: 60000 })
  await page.waitForTimeout(3000)
  const m = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const p = document.querySelector('.nav .app-button.variant-primary')
    return {
      inline: document.documentElement.style.getPropertyValue('--color-accent'),
      css: root.getPropertyValue('--color-accent').trim(),
      navPrimaryBg: p ? getComputedStyle(p).backgroundColor : 'нет',
      navDonateColor: (() => { const b = document.querySelector('.nav__donate'); return b ? getComputedStyle(b).color : 'нет' })(),
    }
  })
  console.log(`прогон ${i + 1}:`, JSON.stringify(m))
  await ctx.close()
}
await browser.close()
