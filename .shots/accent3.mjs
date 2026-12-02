import { chromium } from 'playwright'
const browser = await chromium.launch()
for (const url of ['/onboarding', '/profile']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
  await ctx.addInitScript(() => {
    localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', theme: 'light', themeMode: 'light' }))
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
  })
  const page = await ctx.newPage()
  await page.goto('http://localhost:3000' + url, { waitUntil: 'domcontentloaded', timeout: 90000 })
  await page.waitForTimeout(6000)
  const info = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const btn = document.querySelector('.app-button.variant-primary')
    return {
      path: location.pathname,
      cls: document.documentElement.className.slice(0, 60),
      accent: root.getPropertyValue('--color-accent').trim(),
      ink: root.getPropertyValue('--color-accent-ink').trim(),
      btnBg: btn ? getComputedStyle(btn).backgroundColor : 'нет primary-кнопки',
    }
  })
  console.log(JSON.stringify(info))
  await ctx.close()
}
await browser.close()
