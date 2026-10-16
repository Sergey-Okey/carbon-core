import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'


test.describe('онбординг', () => {
  test('лендинг открывается отдельно от оболочки приложения', async ({ page }) => {
    await page.goto('/onboarding')

    await expect(page).toHaveURL(/\/onboarding$/)
    await expect(page.locator('.cof-page')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Хватит копить задачи')
    await expect(page.locator('.nav')).toBeVisible()
    await expect(page.locator('.layout')).toHaveCount(0)
    await expect(page.locator('.nav-island')).toHaveCount(0)
    await expect(page.locator('.theme-toggle-button')).toHaveCount(0)
    await expect(page.locator('#reviews, #pricing')).toHaveCount(0)
    await expect(page.locator('footer a')).toHaveCount(0)
  })

  test('колесо мыши прокручивает страницу на desktop', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Колесо мыши проверяется в desktop-проекте')
    await page.goto('/onboarding')

    await expect(page.locator('html')).toHaveClass(/is-onboarding/)
    await expect(page.locator('html')).toHaveClass(/launch-ready/)
    await expect(page.locator('.launch-screen')).toHaveCount(0)
    await expect(page.locator('.page-loading')).toHaveCount(0)

    const scrollBefore = await page.evaluate(() => window.scrollY)
    await page.mouse.move(700, 500)
    await page.mouse.wheel(0, 700)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore)
  })

  test('закрытие drawer снимает блокировку прокрутки', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'Проверка мобильного drawer')
    await page.goto('/onboarding')

    await page.getByRole('button', { name: 'Меню' }).click()
    await expect(page.locator('body')).toHaveClass(/is-locked/)
    await page.keyboard.press('Escape')
    await expect(page.locator('body')).not.toHaveClass(/is-locked/)
  })

  test('основные секции лендинга доступны при прокрутке', async ({ page }) => {
    await page.goto('/onboarding')

    for (const selector of ['#problem', '#how', '#agent', '#apps', '#stats', '#features', '#faq', '#cta']) {
      await page.locator(selector).scrollIntoViewIfNeeded()
      await expect(page.locator(`${selector} h2`).first()).toBeVisible()
    }
  })

  test('кнопка «Посмотреть демо» открывает деморежим', async ({ page }) => {
    await page.goto('/onboarding')
    await expect(page.locator('html')).toHaveClass(/launch-ready/)
    await expect(page.locator('.launch-screen')).toHaveCount(0)

    await page.getByRole('button', { name: 'Посмотреть демо' }).first().click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.locator('.layout')).toBeVisible()
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('carbon-access') || '{}').mode))
      .toBe('demo')
  })

  test('переключатель платформ поддерживает клавиатуру', async ({ page }) => {
    await page.goto('/onboarding')

    const webOption = page.getByRole('radio', { name: 'Web-приложение' })
    const mobileOption = page.getByRole('radio', { name: 'Мобильное приложение' })
    await webOption.focus()
    await page.keyboard.press('ArrowRight')

    await expect(mobileOption).toHaveAttribute('aria-checked', 'true')
    await expect(mobileOption).toBeFocused()
    await expect(page.locator('#panel-mobile')).toBeVisible()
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
      blocking.flatMap((violation) =>
        violation.nodes.map((node) => `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`)
      ),
      'грубые нарушения a11y'
    ).toEqual([])
  })

  test('страница не разъезжается по горизонтали', async ({ page }) => {
    await page.goto('/onboarding')

    const overflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth - document.documentElement.clientWidth
    })

    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('главная страница сохраняет оболочку приложения', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('carbon-access', JSON.stringify({
        mode: 'demo',
        activatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      }))
    })

    await page.goto('/')

    await expect(page.locator('.layout')).toBeVisible()
    await expect(page.locator('.dashboard')).toBeVisible()
    await expect(page.locator('.nav-island')).toBeVisible()
  })
})
