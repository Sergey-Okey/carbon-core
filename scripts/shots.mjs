#!/usr/bin/env node
/**
 * Скриншоты для сверки дизайна: свои страницы и внешние референсы.
 *
 *   npm run shot -- --path /onboarding
 *   npm run shot -- --path /onboarding --selector "#scene-board" --name board
 *   npm run shot -- --url https://example.com --name ref-example
 *
 * Файлы падают в docs/design/shots/<имя>-<ширина>.png. Их видно глазами
 * и можно показать агенту как картинку — так референсы попадают в работу.
 *
 * Дев-сервер должен быть запущен (`npm run dev:local`).
 */
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

function readArg(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

function slugify(value) {
  return value
    .replace(/^https?:\/\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .toLowerCase()
}

const baseUrl = process.env.COF_E2E_BASE_URL || 'http://127.0.0.1:3005'
const route = readArg('--path')
const url = readArg('--url') || `${baseUrl}${route || '/onboarding'}`
const name = readArg('--name') || slugify(route || url)
const selector = readArg('--selector')
const waitFor = readArg('--wait') || 'h1'
const widths = (readArg('--widths') || '1440,900,390').split(',').map(Number).filter(Boolean)
const fullPage = process.argv.includes('--full')
const outDir = join(process.cwd(), 'docs/design/shots')

mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const saved = []

for (const width of widths) {
  const page = await browser.newPage({
    viewport: { width, height: width >= 1200 ? 900 : 1000 },
    deviceScaleFactor: 1,
  })
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 })

  // Приложение — SPA: без ожидания гидратации снимок выходит пустым.
  await page.waitForLoadState('networkidle').catch(() => undefined)
  if (waitFor) {
    await page.waitForSelector(waitFor, { state: 'visible', timeout: 20_000 }).catch(() => undefined)
  }
  await page.waitForTimeout(1_500)

  let target = page
  if (selector) {
    const element = page.locator(selector).first()
    await element.scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    target = element
  }

  const file = join(outDir, `${name}-${width}.png`)
  await target.screenshot({ path: file, fullPage: selector ? undefined : fullPage })
  saved.push(file)
  console.log(`saved ${file}`)
  await page.close()
}

await browser.close()
console.log(`\n${saved.length} скриншот(ов) в docs/design/shots`)
