import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
await ctx.addInitScript(() => {
  localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark' }))
})
const page = await ctx.newPage()
const errs = []
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text().slice(0, 160)) })
page.on('pageerror', (e) => errs.push('pageerror: ' + String(e).slice(0, 200)))
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForTimeout(9000)
const info = await page.evaluate(() => ({
  htmlClass: document.documentElement.className.slice(0, 70),
  stored: localStorage.getItem('carbon-settings'),
  inlineAccent: document.documentElement.style.getPropertyValue('--color-accent'),
  hasOnboarding: !!document.querySelector('.footer__donate'),
}))
console.log(JSON.stringify(info, null, 1))
console.log('ошибки:', JSON.stringify(errs.slice(0, 6), null, 1))
await browser.close()
