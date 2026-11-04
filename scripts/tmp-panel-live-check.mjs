// Разовая проверка: живой вид новой панели агента на 127.0.0.1:3005.
// Не коммитить.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const BASE = 'http://127.0.0.1:3005'
const OUT = 'C:/Users/serge/AppData/Local/Temp/panel-check'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ headless: true })
for (const [name, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  await page.addInitScript(() => {
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
  })
  await page.goto(`${BASE}/`, { waitUntil: 'load' })
  // Демо-вход: доска доступна без аккаунта (локальный режим).
  await page
    .getByRole('button', { name: /Демо/ })
    .first()
    .click({ timeout: 8000 })
    .catch(() => {})
  await page.waitForTimeout(1000)
  await page
    .getByRole('button', { name: 'Без cookie' })
    .click()
    .catch(() => {})
  await page.waitForSelector('.vue-flow__node', { timeout: 90000 }).catch(async () => {
    await page.screenshot({ path: `${OUT}/${name}-no-board.png` })
    console.log(name, 'URL=' + page.url())
    console.log(name, 'BODY=' + (await page.locator('body').innerText()).slice(0, 400).replace(/\n/g, ' | '))
    throw new Error('board not rendered')
  })
  await page.waitForTimeout(1500)
  // Штатный тап по кнопке агента на лендинге недоступен — открываем через store.
  await page.evaluate(() => {
    const el = document.querySelector('#nuxt-app') || document.querySelector('#__nuxt')
    const app = el && (el.__vue_app__ || el.closest('[data-v-app]')?.__vue_app__)
    const pinia = app.config.globalProperties.$pinia
    pinia._s.get('ui').openAiAgent()
  })
  await page.waitForSelector('.agent-head', { timeout: 15000 })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${OUT}/${name}-panel.png` })
  const info = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const head = q('.agent-head h3')
    const chips = Array.from(document.querySelectorAll('.agent-chip')).map((c) => {
      const r = c.getBoundingClientRect()
      return { text: c.textContent.trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) }
    })
    const caps = document.querySelectorAll('.agent-cap').length
    const emptyHead = q('.agent-empty__head h4')?.textContent?.trim() ?? null
    const status = q('.agent-head .panel-head-note')?.textContent?.trim() ?? null
    return {
      head: head?.textContent?.trim() ?? null,
      status,
      caps,
      chips,
      emptyHead,
      panelW: q('.ai-agent-panel, .agent-shell, .agent-panel')
        ? Math.round(q('.ai-agent-panel, .agent-shell, .agent-panel').getBoundingClientRect().width)
        : null,
    }
  })
  console.log(name, JSON.stringify(info, null, 1))
  await page.close()
}
await browser.close()
