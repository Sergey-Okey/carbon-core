import { chromium } from 'playwright'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
await ctx.addInitScript(() => { localStorage.setItem('carbon-settings', JSON.stringify({ accentColor: '#7C3AED', themeMode: 'dark' })) })
const page = await ctx.newPage()
await page.goto('http://localhost:3000/onboarding', { waitUntil: 'domcontentloaded', timeout: 90000 })
await page.waitForSelector('.nav__demo, .nav', { timeout: 60000 })
await page.waitForTimeout(4000)
const chain = await page.evaluate(() => {
  const el = document.querySelector('.nav .app-button.variant-primary') || document.querySelector('.nav__demo')
  const out = []
  let n = el
  while (n) {
    const v = getComputedStyle(n).getPropertyValue('--color-accent').trim()
    out.push({ tag: n.tagName.toLowerCase() + '.' + (n.className || '').toString().split(' ').slice(0, 2).join('.'), accent: v, inline: n.style.getPropertyValue('--color-accent') })
    n = n.parentElement
  }
  return out
})
chain.forEach((c) => console.log(`${c.tag.padEnd(40)} | --color-accent: ${c.accent.padEnd(10)} | inline: ${c.inline || '—'}`))
await browser.close()
