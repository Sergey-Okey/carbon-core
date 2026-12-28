import { createHash } from 'node:crypto'
import { timiSyncFingerprintInput } from '../../shared/timiSyncFingerprint'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function readOnboardingSeen(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('carbon-onboarding')
    if (!raw) return false
    try {
      return Boolean(JSON.parse(raw).hasSeenOnboarding)
    } catch {
      return false
    }
  })
}

async function overflowX(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
}

async function waitForDocumentLayout(
  page: Page,
  options: { pinned?: boolean } = {}
): Promise<void> {
  const { pinned = true } = options

  await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })

  if (pinned) {
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const flow = document.querySelector('.flow')
            return flow?.parentElement?.classList.contains('pin-spacer') ?? false
          }),
        { timeout: 30_000 }
      )
      .toBe(true)
  }

  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const height = () => document.documentElement.scrollHeight
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
          const first = height()
          await new Promise((resolve) => setTimeout(resolve, 300))
          return Math.abs(height() - first)
        }),
      { timeout: 15_000, intervals: [300] }
    )
    .toBeLessThanOrEqual(1)
}

async function waitForChevronLayout(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const tops = () =>
            [...document.querySelectorAll('.fnode__chev')].map((button) =>
              Math.round(button.getBoundingClientRect().top)
            )
          const first = tops()
          await new Promise((resolve) => setTimeout(resolve, 300))
          const second = tops()
          return (
            first.length >= 4 &&
            first.length === second.length &&
            first.every((top, index) => top === second[index])
          )
        }),
      { timeout: 5000, intervals: [150, 250, 350] }
    )
    .toBe(true)
}

let serverReady: Promise<void> | null = null

async function waitForServer(page: Page) {
  const deadline = Date.now() + 60_000
  let lastError = 'нет ответа'
  while (Date.now() < deadline) {
    try {
      const response = await page.request.get('/')
      if (response.ok()) {
        await response.body()
        return
      }
      lastError = `HTTP ${response.status()}`
    } catch (error) {
      lastError = String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`dev-сервер не отдал 200 на / за 60 с: ${lastError}`)
}

async function ensureServerReady(page: Page) {
  if (!serverReady) {
    serverReady = waitForServer(page).catch((error) => {
      serverReady = null
      throw error
    })
  }
  return serverReady
}

const DOCUMENT_NETWORK_ERROR =
  /net::ERR_(ABORTED|CONNECTION_REFUSED|CONNECTION_RESET|EMPTY_RESPONSE|SOCKET_NOT_CONNECTED)/

async function waitForHydration(page: Page) {
  await page.waitForFunction(
    () => {
      const root = document.getElementById('__nuxt') as
        | (HTMLElement & { __vue_app__?: unknown })
        | null
      return Boolean(root?.__vue_app__) && document.documentElement.dataset.launchComplete === '1'
    },
    null,
    { timeout: 30_000 }
  )
}

async function gotoOnboarding(page: Page, options?: Parameters<Page['goto']>[1]) {
  await ensureServerReady(page)
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await page.goto('/', options)
      await waitForHydration(page)
      return response
    } catch (error) {
      if (attempt >= 2 || !DOCUMENT_NETWORK_ERROR.test(String(error))) throw error
      await page.waitForTimeout(500)
    }
  }
}

async function openAuthEntry(page: Page) {
  await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })

  const directCta = page.locator('.nav__login')
  if (await directCta.isVisible()) return directCta

  await page.getByRole('button', { name: 'Открыть меню' }).click()
  const panelCta = page.locator('#landing-menu .nav__panel-auth')
  await expect(panelCta).toBeVisible()
  return panelCta
}

test.describe('лендинг онбординга', () => {
  test('главная отдаёт индексируемый SSR-контент и полные OG-теги', async ({ page }) => {
    await ensureServerReady(page)
    const response = await page.request.get('/')
    expect(response.status()).toBe(200)
    expect(response.headers()['x-robots-tag']).toBeUndefined()

    const html = await response.text()
    const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
    expect(html.match(/<h1(?:\s|>)/gi) ?? []).toHaveLength(1)
    for (const path of ['/', '/roadmap', '/support', '/privacy', '/terms']) {
      const pageResponse = path === '/' ? response : await page.request.get(path)
      expect(pageResponse.status()).toBe(200)
      expect(pageResponse.headers()['x-robots-tag']).toBeUndefined()
      const pageHtml = path === '/' ? html : await pageResponse.text()
      const pageHead = pageHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ''
      const canonical = pageHead.match(/<link\b(?=[^>]*rel="canonical")[^>]*>/i)?.[0] ?? ''
      const canonicalUrl = `https://cof-board.com${path}`
      expect(canonical).toContain(`href="${canonicalUrl}"`)
      expect(pageHead).toContain(`content="${canonicalUrl}"`)
      for (const property of ['og:title', 'og:description', 'og:image', 'og:url', 'og:type']) {
        expect(pageHead).toContain(`property="${property}"`)
      }
      expect(pageHead).toContain('https://cof-board.com/images/og/cof-board-1200x630.jpg')
    }
    expect(head).toMatch(/name="robots"[^>]*content="index, follow"/i)

    const parameterized = await page.request.get('/?oauth=success&refresh=1&utm_source=seo-check')
    const parameterizedHtml = await parameterized.text()
    const parameterizedCanonical =
      parameterizedHtml.match(/<link\b(?=[^>]*rel="canonical")[^>]*>/i)?.[0] ?? ''
    expect(parameterizedCanonical).toContain('href="https://cof-board.com/"')

    // The current public landing replaced the old #product accordion with
    // seven product sections. Check meaningful SSR content, not client-only markup.
    const main = html.match(/<main\b(?=[^>]*\bid="main")[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? ''
    expect(main).not.toBe('')
    for (const [section, heading, level] of [
      ['top', 'hero-title', 1], ['flow', 'flow-title', 2], ['rule', 'rule-title', 2],
      ['showcase', 'showcase-title', 2], ['timi', 'timi-intro-title', 2],
      ['collab', 'collab-title', 2], ['cross-device', 'cross-device-title', 2],
    ] as const) {
      expect(main).toMatch(new RegExp('<section\\b(?=[^>]*\\bid="' + section + '")(?=[^>]*\\baria-labelledby="' + heading + '")[^>]*>'))
      expect(main).toMatch(new RegExp('<h' + level + '\\b(?=[^>]*\\bid="' + heading + '")[^>]*>[\\s\\S]*?<\\/h' + level + '>'))
    }
    const visibleText = main.replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|amp|quot|#39);/g, ' ').replace(/\s+/g, ' ')
    const words = visibleText.match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? []
    expect(words.length).toBeGreaterThanOrEqual(200)
    for (const content of [
      'От цели до плана на доске', 'Тими предложит этапы и задачи',
      'Этапы и задачи', 'Прогресс по дням', 'Познакомьтесь с Тими',
      'Планируйте вместе на одной доске', 'Совместные доски доступны по подписке',
      'Работайте с любого устройства',
    ]) expect(visibleText).toContain(content)
    expect(html).not.toMatch(/<(?:a|link)\b[^>]*\brel="[^"]*\bnofollow\b/i)

    const legacy = await page.request.get('/onboarding', { maxRedirects: 0 })
    expect(legacy.status()).toBe(301)
    expect(legacy.headers().location).toMatch(/\/$/)
  })

  test('открывается отдельно от оболочки приложения', async ({ page }) => {
    await gotoOnboarding(page)

    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('.landing')).toBeVisible()
    await expect(page.locator('.auth-layout')).toHaveCount(0)
    await expect(page.locator('.layout')).toHaveCount(0)
    await expect(page.locator('html')).toHaveClass(/is-onboarding/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /От цели\s*до плана на доске/
    )
    await expect(page.locator('.hero__lead')).toBeVisible()
    await expect(
      page.locator('.hero__actions').getByRole('button', { name: 'Попробовать демо' })
    ).toBeVisible()

    const overflow = await page
      .locator('#__nuxt')
      .evaluate((element) => getComputedStyle(element).overflowX)
    expect(overflow).toBe('visible')
  })

  test('гостя без состояния онбординга направляет к авторизации, а не на главную', async ({ page }) => {
    await page.addInitScript(() => localStorage.clear())
    await page.route('**/api/auth/session', (route) =>
      route.fulfill({ json: { user: null } })
    )

    await page.goto('/app')

    await expect(page).toHaveURL(/\/auth(?:\?|$)/)
  })

  test('показывает доступную интерактивную цель и скрывает вспомогательный текст в блоке этапов', async ({ page }) => {
    await gotoOnboarding(page)

    const goal = page.locator('[data-flow-card="goal"]')
    await expect(goal).toBeVisible()
    await expect(goal).not.toHaveAttribute('aria-hidden', 'true')
    await expect(goal).not.toHaveAttribute('inert', '')
    await expect(goal.getByRole('heading', { name: 'Запустить публичную бету' })).toBeVisible()
    const details = goal.getByRole('button', { name: 'Подробности цели' })
    await expect(details).toBeEnabled()
    await expect(details).toHaveAttribute('aria-controls', 'flow-goal-description')
    await expect(details).toHaveAttribute('aria-expanded', 'false')
    await details.click()
    await expect(details).toHaveAttribute('aria-expanded', 'true')
    await expect(goal.getByText('На доске виден весь путь: цель, этапы и задачи.')).toBeVisible()
    await details.click()
    await expect(details).toHaveAttribute('aria-expanded', 'false')

    const goalNote = page.locator('[data-flow-note]')
    await expect(goalNote).toHaveAttribute('aria-hidden', 'true')
    await expect(goalNote).toBeHidden()
  })

  test('переключается светлая и тёмная тема', async ({ page }) => {
    await gotoOnboarding(page)

    await page.getByRole('button', { name: 'Переключить на светлую тему' }).click()
    await expect(page.locator('html')).toHaveClass(/light-theme/)
    await expect(
      page.getByRole('button', { name: 'Переключить на тёмную тему' })
    ).toBeVisible()
  })

  test('вход запоминает просмотр и не возвращает на онбординг', async ({ page }) => {
    await gotoOnboarding(page)

    const authEntry = await openAuthEntry(page)
    await authEntry.click()

    await expect(page).toHaveURL(/\/auth(\?|$)/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('создание аккаунта запоминает просмотр', async ({ page }) => {
    await gotoOnboarding(page)

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Создать аккаунт' })
      .click()

    await expect(page).toHaveURL(/\/auth(\?|$)/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('демо запускается с лендинга', async ({ page }) => {
    await gotoOnboarding(page)

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Попробовать демо' })
      .click()

    await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 })
    await expect(page.locator('.layout')).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem('carbon-access') || '{}').mode
        )
      )
      .toBe('demo')
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('нет грубых нарушений доступности', async ({ page }) => {
    await gotoOnboarding(page)

    const contrastTargets = [page.locator('.footer__copy')]
    for (const target of contrastTargets) await expect(target).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()

    const blocking = results.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )

    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) =>
            `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y'
    ).toEqual([])

    const contrast = results.violations
      .filter((violation) => violation.id === 'color-contrast')
      .flatMap((violation) =>
        violation.nodes.map(
          (node) => `${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      )
    expect(contrast, 'контрастные падения').toEqual([])
  })

  test('страница не разъезжается по горизонтали', async ({ page }) => {
    await gotoOnboarding(page)
    await expect(page.locator('.landing')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})

test.describe('мобильная раскладка', () => {
  test('на 390 нет горизонтального скролла на всём пути, включая пины', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await expect(page.locator('.landing')).toBeVisible()
    await waitForDocumentLayout(page)

    const overflowCss = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overflowX,
      body: getComputedStyle(document.body).overflowX,
    }))
    expect(['clip', 'hidden']).toContain(overflowCss.html)
    expect(['clip', 'hidden']).toContain(overflowCss.body)

    const pageHeight = await page.evaluate(
      () => document.documentElement.scrollHeight
    )
    for (let y = 0; y <= pageHeight; y += 400) {
      await page.evaluate((top) => window.scrollTo(0, top), y)
      await page.waitForTimeout(120)
      const state = await page.evaluate(() => {
        window.scrollTo(400, window.scrollY)
        return {
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          scrollX: window.scrollX,
        }
      })
      expect(state.overflow, `переполнение html на ${y}px`).toBeLessThanOrEqual(1)
      expect(state.scrollX, `горизонтальный скролл на ${y}px`).toBe(0)
    }
  })

  test('меню: лист на весь экран поверх шапки с размытием, Esc возвращает фокус', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await waitForDocumentLayout(page)

    const burger = page.locator('.nav__burger')
    await burger.click()
    await expect(burger).toHaveAttribute('aria-expanded', 'true')
    await expect(burger).toHaveAccessibleName('Закрыть меню')

    const panel = page.locator('#landing-menu')
    await expect(panel).toBeVisible()
    const layer = await page.evaluate(() => {
      const nav = document.querySelector('.nav')!
      const menu = document.getElementById('landing-menu')!
      const menuBox = menu.getBoundingClientRect()
      const style = getComputedStyle(menu)
      return {
        navZ: Number(getComputedStyle(nav).zIndex),
        menuZ: Number(style.zIndex),
        blur: style.backdropFilter,
        top: menuBox.top,
        left: menuBox.left,
        width: menuBox.width,
        height: menuBox.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      }
    })
    expect(Math.abs(layer.top), 'лист не закрывает верх экрана').toBeLessThanOrEqual(1)
    expect(Math.abs(layer.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(layer.width - layer.vw), 'лист уже экрана').toBeLessThanOrEqual(1)
    expect(Math.abs(layer.height - layer.vh), 'лист ниже экрана').toBeLessThanOrEqual(1)
    expect(layer.menuZ, 'меню ушло под шапку').toBeGreaterThan(layer.navZ)
    expect(layer.blur, 'у листа нет размытия фона').toContain('blur(')

    await expect(panel.getByRole('button', { name: 'Закрыть меню' })).toBeFocused()

    const buttons = panel.locator('.app-button')
    await expect(buttons).toHaveCount(3)
    await expect(buttons).toHaveText(['Тарифы', 'Создать аккаунт', 'Попробовать демо'])
    await expect(panel.getByRole('link')).toHaveCount(1)
    const tariffs = panel.getByRole('link', { name: 'Тарифы', exact: true })
    await expect(tariffs).toHaveAttribute('href', '/subscription')
    await expect(panel.getByRole('button')).toHaveCount(3)
    await expect(panel.getByRole('button', { name: 'Создать аккаунт', exact: true })).toBeEnabled()
    await expect(panel.getByRole('button', { name: 'Попробовать демо', exact: true })).toBeEnabled()
    for (let index = 0; index < 3; index += 1) {
      const box = await buttons.nth(index).boundingBox()
      expect(box, `кнопка ${index} не отрисована`).not.toBeNull()
      expect(box!.height, `высота кнопки ${index}`).toBeGreaterThanOrEqual(44)
    }

    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    const blocking = axe.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )
    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y с открытым меню'
    ).toEqual([])

    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(burger).toHaveAttribute('aria-expanded', 'false')
    await expect(burger).toBeFocused()
    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })

  test('бренд из середины пина #flow возвращает наверх, а не оставляет в пине', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await page.addInitScript(() => localStorage.setItem('cof-analytics-consent', 'denied'))
    await gotoOnboarding(page)
    await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })
    await waitForDocumentLayout(page)

    const pin = await page.evaluate(() => {
      const section = document.getElementById('flow')
      const spacer = section?.parentElement
      if (!section || !spacer) return null
      const spacerRect = spacer.getBoundingClientRect()
      const sectionRect = section.getBoundingClientRect()
      return {
        spacerClass: spacer.className,
        start: spacerRect.top + window.scrollY,
        spacerHeight: spacerRect.height,
        sectionHeight: sectionRect.height,
      }
    })
    expect(pin, '#flow с pin-spacer не найден').not.toBeNull()
    expect(pin!.spacerClass).toContain('pin-spacer')
    const pinDistance = pin!.spacerHeight - pin!.sectionHeight
    expect(Math.abs(pinDistance - (viewport?.height ?? 844) * 0.42)).toBeLessThanOrEqual(2)

    await page.evaluate((y) => window.scrollTo(0, y), pin!.start + pinDistance / 2)
    await page.waitForTimeout(1000)
    const inPin = await page.evaluate(() => window.scrollY)
    expect(inPin).toBeGreaterThan(pin!.start + 100)
    expect(inPin).toBeLessThan(pin!.start + pinDistance - 100)

    await page.locator('.nav__brand').click()

    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 6000 })
      .toBe(0)

    const after = await page.evaluate(() => {
      const section = document.getElementById('flow')!
      const spacer = section.parentElement!
      return {
        scrollY: window.scrollY,
        heroTop: Math.round(document.getElementById('top')!.getBoundingClientRect().top),
        pinStart: spacer.getBoundingClientRect().top + window.scrollY,
      }
    })
    expect(after.scrollY).toBeLessThan(after.pinStart)
    expect(after.heroTop).toBeGreaterThanOrEqual(0)
  })

  test('холодная загрузка #cross-device: рамки не схлопываются, docH не прыгает', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')

    let releaseImages!: () => void
    const imagesGate = new Promise<void>((resolve) => {
      releaseImages = () => resolve()
    })
    const held: string[] = []
    await page.route('**/images/onboarding/**', async (route) => {
      held.push(new URL(route.request().url()).pathname)
      await imagesGate
      await route.continue()
    })

    await gotoOnboarding(page, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.landing')).toBeVisible()
    await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })
    await waitForDocumentLayout(page)

    const handoffY = await page.evaluate(() => {
      const section = document.getElementById('cross-device')!
      return section.getBoundingClientRect().top + window.scrollY - 40
    })
    await page.evaluate((y) => window.scrollTo(0, y), handoffY)
    await page.waitForTimeout(900)

    const measure = () =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector)
          if (!element) return null
          const rect = element.getBoundingClientRect()
          return { width: rect.width, height: rect.height }
        }
        return {
          docH: document.documentElement.scrollHeight,
          desk: box('.cross-device__device--laptop'),
          phone: box('.cross-device__device--mobile'),
          macbook: box('.device-mockup--laptop'),
          iphone: box('.device-mockup--mobile'),
          images: [...document.querySelectorAll<HTMLImageElement>('.cross-device img')].map(
            (image) => ({ complete: image.complete, naturalWidth: image.naturalWidth })
          ),
        }
      })

    const cold = await measure()
    expect(held.some((path) => path.includes('/images/onboarding/'))).toBe(true)
    expect(cold.images).toHaveLength(5)
    expect(
      cold.images.every((image) => !image.complete && image.naturalWidth === 0),
      'картинки #handoff должны быть ещё не загружены'
    ).toBe(true)
    expect(cold.desk, 'рамка ноутбука отсутствует').not.toBeNull()
    expect(cold.phone, 'рамка телефона отсутствует').not.toBeNull()
    expect(cold.desk!.width).toBeGreaterThan(300)
    expect(cold.desk!.height).toBeGreaterThan(100)
    // На мобильном телефон центрируется отдельным рядом: clamp(112px, 42%, 156px).
    expect(cold.phone!.width).toBeGreaterThanOrEqual(100)
    expect(cold.phone!.width).toBeLessThanOrEqual(160)
    expect(cold.phone!.height).toBeGreaterThan(200)
    expect(cold.macbook!.width).toBeCloseTo(cold.desk!.width, 1)
    expect(cold.iphone!.width).toBeCloseTo(cold.phone!.width, 1)

    releaseImages()
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll<HTMLImageElement>('.cross-device img')].every(
          (image) => image.complete
        ),
      null,
      { timeout: 30_000 }
    )
    await page.waitForTimeout(1200)
    const warm = await measure()
    expect(warm.images.every((image) => image.naturalWidth > 0)).toBe(true)
    expect(
      Math.abs(warm.docH - cold.docH),
      `docH: холод ${cold.docH} → тепло ${warm.docH}`
    ).toBeLessThanOrEqual(2)

    const axe = await new AxeBuilder({ page })
      .include('#cross-device')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    const blocking = axe.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )
    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y в #cross-device'
    ).toEqual([])
  })

  test('шеврон этапа: зона касания 44×44 и не перекрывает заголовок', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await page.addInitScript(() => localStorage.setItem('cof-analytics-consent', 'denied'))
    await gotoOnboarding(page)
    await waitForDocumentLayout(page)
    const pin = await page.locator('.flow').evaluate((section) => {
      const spacer = section.parentElement!
      const spacerRect = spacer.getBoundingClientRect()
      const sectionRect = section.getBoundingClientRect()
      return { start: spacerRect.top + window.scrollY, distance: spacerRect.height - sectionRect.height }
    })
    expect(Math.abs(pin.distance - (viewport?.height ?? 844) * 0.42)).toBeLessThanOrEqual(2)
    const pinEnd = pin.start + pin.distance - 1
    await page.evaluate((top) => window.scrollTo(0, top), pinEnd)
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 3000 })
      .toBe(Math.round(pinEnd))
    await page.waitForTimeout(1000)
    await waitForChevronLayout(page)

    const metrics = await page.$$eval('.fnode__chev', (buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        const before = getComputedStyle(button, '::before')
        const title = button
          .closest('.fnode__title-row')
          ?.querySelector('.fnode__title')
        const titleRect = title?.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        let hits = 0
        for (const dx of [-21, 0, 21]) {
          for (const dy of [-21, 0, 21]) {
            const hit = document.elementFromPoint(cx + dx, cy + dy)
            if (hit === button || button.contains(hit)) hits += 1
          }
        }
        return {
          hits,
          beforeWidth: Number.parseFloat(before.width),
          beforeHeight: Number.parseFloat(before.height),
          inViewport: rect.top >= 0 && rect.bottom <= window.innerHeight,
          titleGap: titleRect ? rect.left - titleRect.right : null,
        }
      })
    )

    expect(metrics.length).toBeGreaterThanOrEqual(4)
    for (const [index, metric] of metrics.entries()) {
      expect(metric.inViewport, `шеврон ${index} вне вьюпорта`).toBe(true)
      expect(metric.beforeWidth, `ширина зоны ${index}`).toBeGreaterThanOrEqual(44)
      expect(metric.beforeHeight, `высота зоны ${index}`).toBeGreaterThanOrEqual(44)
      expect(metric.hits, `elementFromPoint ${index}`).toBe(9)
      expect(metric.titleGap, `зазор до заголовка ${index}`).toBeGreaterThanOrEqual(11.5)
    }

    const first = page.locator('.fnode__chev').first()
    const box = await first.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(box!.x - 8, box!.y - 8)
    await expect(first).toHaveAttribute('aria-expanded', 'true')
  })

  test('ссылки мобильного футера не ниже 44px и не наезжают на копирайт', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await page.locator('.footer').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)

    const links = page.locator('.footer__nav a')
    const count = await links.count()
    expect(count).toBeGreaterThanOrEqual(3)
    for (let index = 0; index < count; index += 1) {
      const box = await links.nth(index).boundingBox()
      expect(box, `ссылка ${index} не отрисована`).not.toBeNull()
      expect(box!.height, `высота ссылки ${index}`).toBeGreaterThanOrEqual(44)
    }

    const geometry = await page.evaluate(() => {
      const nav = document.querySelector('.footer__nav')!.getBoundingClientRect()
      const copy = document.querySelector('.footer__copy')!.getBoundingClientRect()
      const social = document
        .querySelector('.footer__tail .social-links')!
        .getBoundingClientRect()
      const inner = document.querySelector('.footer__inner')!.getBoundingClientRect()
      return {
        navBottom: nav.bottom,
        copyTop: copy.top,
        copyRight: copy.right,
        socialLeft: social.left,
        innerLeft: inner.left,
        innerRight: inner.right,
      }
    })
    expect(geometry.copyTop, 'копирайт наезжает на ссылки').toBeGreaterThanOrEqual(
      geometry.navBottom - 1
    )
    expect(
      Math.abs(geometry.socialLeft - geometry.innerLeft),
      'соцсети не прижаты к левому краю подвала'
    ).toBeLessThanOrEqual(2)
    expect(
      Math.abs(geometry.copyRight - geometry.innerRight),
      'копирайт не прижат к правому краю подвала'
    ).toBeLessThanOrEqual(2)
  })
})

test.describe('сцена #collab на планшете', () => {
  test('доска коллаборации играет в окне скролл-триггера', async ({ page, viewport }) => {
    const width = viewport?.width ?? 0
        test.skip(width < 768 || width > 900, 'планшетный сценарий')

    await gotoOnboarding(page)
    await waitForDocumentLayout(page, { pinned: false })

    const geom = await page.evaluate(() => {
      const board = document.querySelector('.collab-board')!.getBoundingClientRect()
      return {
        boardDocTop: Math.round(board.top + window.scrollY),
        boardHeight: Math.round(board.height),
        vh: window.innerHeight,
        docHeight: document.documentElement.scrollHeight,
      }
    })
    const target = Math.min(
      geom.docHeight - geom.vh,
      Math.max(
        0,
        geom.boardDocTop - Math.round(geom.vh * 0.85) + Math.round(geom.vh * 0.4)
      )
    )

    let placed = false
    for (let attempt = 0; attempt < 5 && !placed; attempt += 1) {
      await page.evaluate((top) => window.scrollTo(0, top), target)
      await page.waitForTimeout(700)
      let stable = 0
      let last = -1
      for (let tick = 0; tick < 4; tick += 1) {
        const current = await page.evaluate(() => Math.round(window.scrollY))
        stable = current === last ? stable + 1 : 0
        last = current
        await page.waitForTimeout(200)
      }
      placed = Math.abs(last - target) <= 3 && stable >= 2
    }
    expect(placed, 'не удалось встать в окно игры сцены').toBe(true)

    const motion = await page.evaluate(
      () =>
        new Promise<{ elements: number; distinct: number; maxTransformMag: number }>(
          (resolve) => {
          const nodes = [
            ...document.querySelectorAll('.collab-board__node, .collab-board__cursor')
          ]
          if (nodes.length === 0) {
            resolve({ elements: 0, distinct: 0, maxTransformMag: 0 })
            return
          }
          const signature = () =>
            nodes
              .map((node) => {
                const transform = getComputedStyle(node).transform
                if (!transform || transform === 'none') return '0,0'
                const matrix = new DOMMatrix(transform)
                return `${Math.round(matrix.e)},${Math.round(matrix.f)}`
              })
              .join('|')
          const seen = new Set([signature()])
          let maxTransformMag = 0
          const deadline = performance.now() + 6000
          const tick = () => {
            const current = signature()
            seen.add(current)
            for (const part of current.split('|')) {
              const [x, y] = part.split(',').map(Number)
              maxTransformMag = Math.max(maxTransformMag, Math.abs(x), Math.abs(y))
            }
            if (performance.now() < deadline) {
              setTimeout(tick, 200)
              return
            }
            resolve({
              elements: nodes.length,
              distinct: seen.size,
              maxTransformMag
            })
          }
          tick()
        })
    )

    expect(motion.elements, 'узлов доски в DOM').toBeGreaterThanOrEqual(4)
    expect(motion.distinct, 'сигнатур transform за 6 с').toBeGreaterThanOrEqual(3)
    expect(motion.maxTransformMag, 'амплитуда движения, px').toBeGreaterThanOrEqual(3)
  })
})

test.describe('cold mobile startup', () => {
  test.use({ reducedMotion: 'reduce' })

  async function stubStartup(page: Page, options: {
    authGate?: Promise<void>
    workspaceGate?: Promise<void>
    failFirstRestore?: boolean
    standalone?: boolean
  } = {}) {
    let restores = 0
    await page.addInitScript(({ standalone }) => {
      localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
      localStorage.setItem('carbon-ui', JSON.stringify({ activeNav: 'tasks', mobileMenuHidden: true }))
      localStorage.setItem('cof-analytics-consent', 'denied')
      if (standalone) Object.defineProperty(navigator, 'standalone', { value: true })
      let taskFrames = 0
      const sample = () => {
        const tasks = document.querySelector<HTMLElement>('.tasks-dashboard')
        if (tasks?.getClientRects().length) taskFrames += 1
        document.documentElement.dataset.coldTaskFrames = String(taskFrames)
        if (document.documentElement.dataset.launchComplete === '1') {
          document.documentElement.dataset.firstStartupFrame = JSON.stringify({
            tasks: Boolean(tasks?.getClientRects().length),
            timi: Boolean(document.querySelector('.timi-hub')),
            menu: Boolean(document.querySelector('.nav-island:not(.is-hidden)')),
          })
          return
        }
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    }, { standalone: Boolean(options.standalone) })
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/auth/session') {
        await options.authGate
        return route.fulfill({ json: {
          user: { id: 'startup-user', name: 'Startup test', email: 'startup@example.test',
            avatar: '', bio: '', createdAt: '2026-01-01T00:00:00.000Z', provider: 'local' },
          subscription: { active: true, expiresAt: '' },
        } })
      }
      if (path === '/api/sync') {
        const fingerprint = (state: Record<string, unknown>) => createHash('sha256').update(timiSyncFingerprintInput(state)).digest('hex')
        if (route.request().method() === 'POST') return route.fulfill({
          json: { persisted: true, baseFingerprint: fingerprint(route.request().postDataJSON()) },
        })
        restores += 1
        await options.workspaceGate
        if (options.failFirstRestore && restores === 1) {
          return route.fulfill({ status: 503, json: { message: 'Temporary startup failure' } })
        }
        const state = {
          ui: { activeNav: 'tasks', mobileMenuHidden: true, showAiAgent: true,
            pendingNavTarget: { kind: 'task', id: 'legacy-target' } },
        }
        return route.fulfill({ json: { state, baseFingerprint: fingerprint(state) } })
      }
      if (path === '/api/ai/chats') {
        return route.fulfill({ json: { persisted: true, chats: [{ id: 'saved-chat', title: 'Saved chat' }] } })
      }
      if (path === '/api/ai/chats/saved-chat') {
        return route.fulfill({ json: { messages: [{ role: 'user', text: 'Restored message' }] } })
      }
      return route.fulfill({ json: { friends: [], boards: [], invitations: [], notifications: [],
        reminders: [], items: [], messages: [], persisted: false } })
    })
    return () => restores
  }

  for (const width of [320, 390]) {
    for (const standalone of [false, true]) {
      test(`first frame is Timi with menu at ${width}px (standalone=${standalone})`, async ({ page }, testInfo) => {
        test.skip(testInfo.project.name !== 'mobile', 'Mobile startup regression')
        await page.setViewportSize({ width, height: 844 })
        let releaseAuth!: () => void
        let releaseWorkspace!: () => void
        const authGate = new Promise<void>((resolve) => { releaseAuth = resolve })
        const workspaceGate = new Promise<void>((resolve) => { releaseWorkspace = resolve })
        const restores = await stubStartup(page, { authGate, workspaceGate, standalone })
        await page.goto('/app', { waitUntil: 'domcontentloaded' })
        expect(restores()).toBe(0)
        await expect(page.locator('.tasks-dashboard')).toHaveCount(0)
        releaseAuth()
        await expect.poll(restores).toBe(1)
        await page.waitForTimeout(3100)
        await expect(page.locator('.launch-screen')).toBeVisible()
        await expect(page.locator('.tasks-dashboard')).toHaveCount(0)
        releaseWorkspace()
        await expect(page.locator('.launch-screen')).toHaveCount(0)
        await expect(page.locator('.timi-hub')).toBeVisible()
        await expect(page.locator('.timi-hub__feed')).toContainText('Restored message')
        await expect(page.locator('.nav-island')).not.toHaveClass(/is-hidden/)
        await expect(page.locator('html')).toHaveAttribute('data-cold-task-frames', '0')
        await expect(page.locator('html')).toHaveAttribute('data-first-startup-frame',
          JSON.stringify({ tasks: false, timi: true, menu: true }))
        await page.getByRole('button', { name: 'Задачи', exact: true }).click()
        await expect(page.locator('.tasks-dashboard')).toBeVisible()
        await page.setViewportSize({ width: 768, height: 844 })
        await page.setViewportSize({ width, height: 844 })
        await expect(page.locator('.tasks-dashboard')).toBeVisible()
        await page.reload()
        await expect(page.locator('.launch-screen')).toHaveCount(0)
        await expect(page.locator('.timi-hub')).toBeVisible()
        await expect(page.locator('.nav-island')).not.toHaveClass(/is-hidden/)
        await expect(page.locator('html')).toHaveAttribute('data-cold-task-frames', '0')
      })
    }
  }

  test('retry repeats the failed restore and opens a usable root', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile startup regression')
    const restores = await stubStartup(page, { failFirstRestore: true })
    await page.goto('/app')
    const retry = page.getByRole('button', { name: 'Повторить загрузку', exact: true })
    await expect(retry).toBeVisible()
    await expect(retry).toBeFocused()
    await expect(page.locator('.tasks-dashboard')).toHaveCount(0)
    await retry.click()
    await expect.poll(restores).toBe(2)
    await expect(page.locator('.launch-screen')).toHaveCount(0)
    await expect(page.locator('.timi-hub')).toBeVisible()
    await expect(page.locator('.nav-island')).not.toHaveClass(/is-hidden/)
  })

  test('direct app links retain the URL and selected section', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile startup regression')
    await stubStartup(page, { standalone: true })
    await page.goto('/app?task=requested-task#details')
    await expect(page.locator('.launch-screen')).toHaveCount(0)
    await expect(page).toHaveURL(/\/app\?task=requested-task#details$/)
    await expect(page.locator('.tasks-dashboard')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Задачи', exact: true })).toHaveAttribute('aria-current', 'page')
  })

  test('legacy app links from the root move to /app without losing their target', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Mobile startup regression')
    await stubStartup(page, { standalone: true })
    await page.goto('/?task=requested-task#details')
    await expect(page.locator('.launch-screen')).toHaveCount(0)
    await expect(page).toHaveURL(/\/app\?task=requested-task#details$/)
    await expect(page.locator('.tasks-dashboard')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Задачи', exact: true })).toHaveAttribute('aria-current', 'page')
  })

  test('768px preserves desktop startup selection', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Breakpoint boundary regression')
    await page.setViewportSize({ width: 768, height: 900 })
    await stubStartup(page)
    await page.goto('/app')
    await expect(page.locator('.launch-screen')).toHaveCount(0)
    await expect(page.locator('.tasks-dashboard')).toBeVisible()
    await expect(page.locator('.timi-hub')).toHaveCount(0)
  })
})

test.describe('лендинг без анимаций', () => {
  test.use({ reducedMotion: 'reduce' })

  test('контент остаётся видимым при prefers-reduced-motion', async ({ page }) => {
    await gotoOnboarding(page)

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.hero__lead')).toHaveCSS('opacity', '1')
    await expect(page.locator('.hero__stage')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})
