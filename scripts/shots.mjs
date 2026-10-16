#!/usr/bin/env node

import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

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
const demo = process.argv.includes('--demo')
const nav = readArg('--nav')
const format = readArg('--format') || 'png'
const widths = (readArg('--widths') || '1440,900,390').split(',').map(Number).filter(Boolean)
const fullPage = process.argv.includes('--full')
const outDir = readArg('--out-dir')
  ? resolve(process.cwd(), readArg('--out-dir'))
  : join(process.cwd(), 'docs/design/shots')

mkdirSync(outDir, { recursive: true })

const browser = await chromium.launch()
const saved = []

for (const width of widths) {
  const height = width >= 1200 ? 900 : 1000
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url, { waitUntil: 'load', timeout: 60_000 })


  await page.waitForLoadState('networkidle').catch(() => undefined)
  if (waitFor) {
    await page.waitForSelector(waitFor, { state: 'visible', timeout: 20_000 }).catch(() => undefined)
  }
  await page.waitForTimeout(1_500)

  if (demo) {
    await page.getByRole('button', { name: /демо/i }).first().click()
    await page.waitForURL((current) => new URL(current).pathname === '/', { timeout: 45_000 })
    await page.waitForSelector('.dashboard', { state: 'visible', timeout: 30_000 })
    await page.waitForTimeout(1_500)

    if (nav) {
      const navigation = page.getByRole('navigation', { name: 'Основная навигация' })
      await navigation.getByRole('button', { name: nav }).click()
      const sectionSelector = {
        Доска: '.nav-view--board',
        Задачи: '.tasks-dashboard',
        Фокус: '.focus-page',
        Аналитика: '.analytics',
      }[nav]
      if (sectionSelector) {
        await page.waitForSelector(sectionSelector, { state: 'visible', timeout: 30_000 })
      }
      if (nav === 'Доска') {
        await page.getByRole('button', { name: 'Сбросить вид' }).click()
      }
      await page.waitForTimeout(1_000)
    }
  }

  let target = page
  if (selector) {
    const element = page.locator(selector).first()
    await element.scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)
    target = element
  }

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await page.mouse.move(0, 0)
  await page.addStyleTag({ content: '*, *::before, *::after { cursor: none !important; }' })
  await page.waitForTimeout(500)

  const extension = format === 'jpeg' ? 'jpg' : format
  const file = join(outDir, `${name}-${width}.${extension}`)
  await target.screenshot({
    path: file,
    fullPage: selector ? undefined : fullPage,
    animations: 'disabled',
    caret: 'hide',
    ...(format === 'jpg' || format === 'jpeg' ? { type: 'jpeg', quality: 90 } : {}),
  })
  saved.push(file)
  console.info(`saved ${file}`)
  await page.close()
}

await browser.close()
console.info(`\n${saved.length} скриншот(ов) в docs/design/shots`)
