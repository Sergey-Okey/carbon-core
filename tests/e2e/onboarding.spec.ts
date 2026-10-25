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

async function openLogin(page: Page) {
  const width = page.viewportSize()?.width ?? 1440
  if (width >= 1200) return page.getByRole('button', { name: 'Войти' }).first()

  await page.getByRole('button', { name: 'Открыть меню' }).click()
  const panelLogin = page.locator('#landing-menu').getByRole('button', { name: 'Войти' })
  await expect(panelLogin).toBeVisible()
  return panelLogin
}

test.describe('лендинг онбординга', () => {
  test('открывается отдельно от оболочки приложения', async ({ page }) => {
    await page.goto('/onboarding')

    await expect(page).toHaveURL(/\/onboarding$/)
    await expect(page.locator('.landing')).toBeVisible()
    await expect(page.locator('.auth-layout')).toHaveCount(0)
    await expect(page.locator('.layout')).toHaveCount(0)
    await expect(page.locator('html')).toHaveClass(/is-onboarding/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'От желания'
    )
    await expect(page.locator('.hero__lead')).toBeVisible()
    await expect(
      page.locator('.hero__actions').getByRole('button', { name: 'Попробовать демо' })
    ).toBeVisible()

    // Sticky-навигации нужен visible overflow у #__nuxt.
    const overflow = await page
      .locator('#__nuxt')
      .evaluate((element) => getComputedStyle(element).overflowX)
    expect(overflow).toBe('visible')
  })

  test('переключается светлая и тёмная тема', async ({ page }) => {
    await page.goto('/onboarding')

    await page.getByRole('button', { name: 'Переключить на светлую тему' }).click()
    await expect(page.locator('html')).toHaveClass(/light-theme/)
    await expect(
      page.getByRole('button', { name: 'Переключить на тёмную тему' })
    ).toBeVisible()
  })

  test('вход запоминает просмотр и не возвращает на онбординг', async ({ page }) => {
    await page.goto('/onboarding')

    const login = await openLogin(page)
    await login.click()

    await expect(page).toHaveURL(/\/auth$/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('создание аккаунта запоминает просмотр', async ({ page }) => {
    await page.goto('/onboarding')

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Создать аккаунт' })
      .click()

    await expect(page).toHaveURL(/\/register$/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('демо запускается с лендинга', async ({ page }) => {
    await page.goto('/onboarding')

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Попробовать демо' })
      .click()

    await expect(page).toHaveURL(/\/$/, { timeout: 60_000 })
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
    await page.goto('/onboarding')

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
  })

  test('страница не разъезжается по горизонтали', async ({ page }) => {
    await page.goto('/onboarding')
    await expect(page.locator('.landing')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})

test.describe('лендинг без анимаций', () => {
  test.use({ reducedMotion: 'reduce' })

  test('контент остаётся видимым при prefers-reduced-motion', async ({ page }) => {
    await page.goto('/onboarding')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.hero__lead')).toHaveCSS('opacity', '1')
    await expect(page.locator('.hero__stage')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})
