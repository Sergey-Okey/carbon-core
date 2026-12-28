import { expect, test } from '@playwright/test'

for (const width of [390, 1280]) {
  test(`public documents inherit and toggle both themes without horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => localStorage.setItem('cof-analytics-consent', 'denied'))
    await page.goto('/support')
    const nav = page.getByRole('navigation', { name: 'Публичная навигация' })
    await expect(nav).toBeVisible()
    const light = nav.getByRole('button', { name: 'Переключить на светлую тему' })
    if (await light.isVisible()) await light.click()
    await expect(page.locator('html')).toHaveClass(/light-theme/)
    await expect(nav.getByRole('link', { name: 'Условия' })).toBeVisible()
    const overflow = async () => page.locator('.public-page').evaluate(element => element.scrollWidth > element.clientWidth + 1)
    expect(await overflow()).toBe(false)
    await nav.getByRole('link', { name: 'Условия' }).click()
    await expect(page).toHaveURL(/\/terms$/)
    await expect(page.locator('html')).toHaveClass(/light-theme/)
    expect(await overflow()).toBe(false)
    await page.getByRole('navigation', { name: 'Публичная навигация' }).getByRole('button', { name: 'Переключить на тёмную тему' }).click()
    await expect(page.locator('html')).not.toHaveClass(/light-theme/)
    expect(await overflow()).toBe(false)
  })
}
