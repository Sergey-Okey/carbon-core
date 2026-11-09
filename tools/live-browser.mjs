#!/usr/bin/env node
/**
 * Живая проверка интерфейса в браузере: реальные клики мышью, ввод с
 * клавиатуры, наведение и перетаскивание — не скриншоты.
 *
 * Использование:
 *   node tools/live-browser.mjs --scenario tools/live-scenarios/example.json
 *   node tools/live-browser.mjs --base http://127.0.0.1:3005 --viewport 390x844 --steps '[...]'
 *
 * Сценарий — JSON-объект { viewport?, demo?, steps: Step[] }.
 * Step: goto | wait | click | hover | dblclick | type | press | drag | mouse |
 *       assert | eval | screenshot.
 * Результат: JSON-отчёт в stdout + видео и trace в .tmp-live/.
 */
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const args = process.argv.slice(2)
const arg = (name, fallback = '') => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? fallback : args[index + 1] || fallback
}

const base = arg('base', 'http://127.0.0.1:3005')
const scenarioPath = arg('scenario')
const viewportArg = arg('viewport', '')
const stepsArg = arg('steps')
const demo = args.includes('--demo')
const outDir = arg('out', '.tmp-live')

const scenario = scenarioPath
  ? JSON.parse(readFileSync(scenarioPath, 'utf8'))
  : { steps: JSON.parse(stepsArg || '[]') }

const viewport = (() => {
  const raw = viewportArg || scenario.viewport || '1280x1000'
  const [width, height] = String(raw).toLowerCase().split('x').map(Number)
  return { width: width || 1280, height: height || 1000 }
})()

const mobile = Boolean(scenario.mobile)
mkdirSync(outDir, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const videoPath = join(outDir, `live-${stamp}.webm`)
const tracePath = join(outDir, `trace-${stamp}.zip`)

const browser = await chromium.launch({ headless: !args.includes('--headed') })
const context = await browser.newContext({
  viewport,
  isMobile: mobile,
  hasTouch: mobile,
  deviceScaleFactor: mobile ? 3 : 1,
  recordVideo: { dir: outDir, size: { width: viewport.width, height: viewport.height } },
})
if (demo || scenario.demo) {
  await context.addInitScript(() => {
    const now = Date.now()
    localStorage.setItem(
      'carbon-access',
      JSON.stringify({
        mode: 'demo',
        activatedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 3 * 3600e3).toISOString(),
      }),
    )
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
  })
}
await context.tracing.start({ screenshots: true, snapshots: true })

const page = await context.newPage()
const events = []
const errors = []
page.on('pageerror', (error) => errors.push(String(error).slice(0, 200)))
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(message.text().slice(0, 200))
})

const report = { base, viewport, steps: [], ok: true, video: videoPath, trace: tracePath }

async function runStep(step, index) {
  const entry = { index, action: step.action, ok: true }
  const started = Date.now()
  const target = step.selector || step.url || step.text || step.from || ''
  entry.target = String(target).slice(0, 120)

  switch (step.action) {
    case 'goto':
      await page.goto(step.url?.startsWith('http') ? step.url : `${base}${step.url || '/'}`, {
        waitUntil: 'domcontentloaded',
        timeout: step.timeout || 90000,
      })
      break
    case 'wait':
      await page.waitForTimeout(step.ms || 500)
      break
    case 'waitFor':
      await page.locator(step.selector).first().waitFor({
        state: step.state || 'visible',
        timeout: step.timeout || 30000,
      })
      break
    case 'click': {
      const locator = page.locator(step.selector).first()
      await locator.waitFor({ state: 'visible', timeout: step.timeout || 15000 })
      // Живой клик мышью: наводим, нажимаем, отпускаем.
      const box = await locator.boundingBox()
      if (!box) throw new Error(`нет boundingBox у ${step.selector}`)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 })
      await page.mouse.down()
      await page.waitForTimeout(40)
      await page.mouse.up()
      break
    }
    case 'hover': {
      const locator = page.locator(step.selector).first()
      const box = await locator.boundingBox()
      if (!box) throw new Error(`нет boundingBox у ${step.selector}`)
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 })
      break
    }
    case 'dblclick': {
      const locator = page.locator(step.selector).first()
      const box = await locator.boundingBox()
      if (!box) throw new Error(`нет boundingBox у ${step.selector}`)
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2)
      break
    }
    case 'type':
      await page.locator(step.selector).first().click()
      await page.keyboard.type(step.text || '', { delay: step.delay ?? 25 })
      break
    case 'press':
      await page.keyboard.press(step.key || 'Enter')
      break
    case 'drag': {
      const from = await page.locator(step.from).first().boundingBox()
      const to = await page.locator(step.to).first().boundingBox()
      if (!from || !to) throw new Error('нет boundingBox для drag')
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
      await page.mouse.down()
      await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 24 })
      await page.mouse.up()
      break
    }
    case 'mouse':
      await page.mouse.move(step.x || 0, step.y || 0, { steps: step.steps || 10 })
      if (step.down) await page.mouse.down()
      if (step.up) await page.mouse.up()
      break
    case 'assert': {
      const locator = page.locator(step.selector).first()
      const count = await locator.count()
      if (step.count !== undefined && count !== step.count) {
        throw new Error(`ожидали ${step.count} элементов, нашли ${count}`)
      }
      if (step.text !== undefined) {
        const actual = (await locator.textContent()) || ''
        if (!actual.includes(step.text)) {
          throw new Error(`в тексте нет «${step.text}»: «${actual.slice(0, 120)}»`)
        }
      }
      if (step.visible !== undefined) {
        const visible = await locator.isVisible()
        if (visible !== step.visible) throw new Error(`visible=${visible}, ждали ${step.visible}`)
      }
      if (step.state) await locator.waitFor({ state: step.state, timeout: step.timeout || 15000 })
      break
    }
    case 'eval': {
      const value = await page.evaluate(step.script)
      entry.value = typeof value === 'object' ? JSON.stringify(value).slice(0, 400) : String(value)
      break
    }
    case 'screenshot':
      await page.screenshot({ path: join(outDir, step.name || `shot-${stamp}-${index}.png`) })
      break
    default:
      throw new Error(`неизвестное действие: ${step.action}`)
  }

  entry.ms = Date.now() - started
  return entry
}

for (const [index, step] of (scenario.steps || []).entries()) {
  try {
    report.steps.push(await runStep(step, index))
  } catch (error) {
    report.ok = false
    report.steps.push({
      index,
      action: step.action,
      selector: step.selector || step.from || '',
      ok: false,
      error: String(error).slice(0, 200),
    })
    if (scenario.stopOnError !== false) break
  }
}

report.errors = errors.slice(0, 10)
try {
  await context.tracing.stop({ path: tracePath })
} catch {}
await context.close()
await browser.close()
writeFileSync(join(outDir, `report-${stamp}.json`), JSON.stringify({ ...report, video: videoPath }, null, 2))
console.log(JSON.stringify(report, null, 2))
process.exit(report.ok ? 0 : 1)
