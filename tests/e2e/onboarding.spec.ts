import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/**
 * Смоук публичного лендинга: он один индексируется и первым встречает людей,
 * поэтому проверяем три ширины, интерактив сцен и отсутствие грубых
 * нарушений доступности.
 */
test.describe('онбординг', () => {
  test('первый экран несёт главный заголовок и оба действия', async ({ page }) => {
    await page.goto('/onboarding')

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Соберите жизнь как доску')
    await expect(page.getByRole('button', { name: 'Создать аккаунт' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Посмотреть демо' }).first()).toBeVisible()
  })

  test('сцены доски, аналитики и агента доезжают до экрана', async ({ page }) => {
    await page.goto('/onboarding')

    for (const selector of ['#scene-board', '#scene-analytics', '#scene-agent', '#scene-focus']) {
      await page.locator(selector).scrollIntoViewIfNeeded()
      await expect(page.locator(`${selector} .scene-title, ${selector} h2`).first()).toBeVisible()
    }
  })

  test('таймер фокуса тикает по нажатию Старт', async ({ page }) => {
    await page.goto('/onboarding')
    await page.locator('#scene-focus').scrollIntoViewIfNeeded()

    const time = page.locator('.timer-center strong')
    const initial = await time.textContent()

    await page.getByRole('button', { name: 'Старт' }).click()
    await expect
      .poll(async () => time.textContent(), { timeout: 5_000 })
      .not.toBe(initial)
  })

  test('свой цвет выбирается в колор-пикере', async ({ page }) => {
    await page.goto('/onboarding')
    await page.locator('#scene-tasks').scrollIntoViewIfNeeded()

    const swatches = page.locator('#scene-tasks .swatch')
    await swatches.nth(1).click()
    await expect(swatches.nth(1)).toHaveClass(/active/)
  })

  test('нет грубых нарушений доступности на первом экране', async ({ page }) => {
    await page.goto('/onboarding')

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()

    const blocking = results.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )

    expect(
      blocking.map((violation) => `${violation.id}: ${violation.nodes.length}`),
      'грубые нарушения a11y'
    ).toEqual([])
  })

  test('страница не разъезжается по горизонтали', async ({ page }) => {
    await page.goto('/onboarding')
    await page.locator('#scene-final').scrollIntoViewIfNeeded()

    const overflow = await page.evaluate(() => {
      const container = document.querySelector('.scroll-container')
      if (!container) return 0
      return container.scrollWidth - container.clientWidth
    })

    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('страница рендерится без ошибок Vue', async ({ page }) => {
    // Ловит то, что не видят typecheck и линтеры: неразрешённый компонент
    // обрывает рендер сцены, и полстраницы просто исчезает.
    const problems: string[] = []
    const ignorable = /yandex|Content Security Policy|net::ERR|Failed to load resource/i

    page.on('console', (msg) => {
      const text = msg.text()
      if (ignorable.test(text)) return
      if (msg.type() === 'error' || text.includes('Failed to resolve component')) {
        problems.push(text.slice(0, 200))
      }
    })
    page.on('pageerror', (error) => problems.push(String(error).slice(0, 200)))

    await page.goto('/onboarding')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    for (const selector of ['#scene-board', '#scene-analytics', '#scene-final']) {
      await page.locator(selector).scrollIntoViewIfNeeded()
      await page.waitForTimeout(200)
    }

    expect(problems).toEqual([])
  })
})
