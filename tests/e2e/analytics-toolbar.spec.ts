import { expect, test } from '@playwright/test'

for (const theme of ['dark', 'light'] as const) {
  test(`all analytic categories remain visible in a short desktop window (${theme} theme)`, async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    test.skip(!await page.evaluate(() => matchMedia('(pointer: fine)').matches), 'fine-pointer window fixture')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(activeTheme => {
      const now = new Date()
      const expiresAt = new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString()
      localStorage.setItem('carbon-access', JSON.stringify({ mode: 'demo', activatedAt: now.toISOString(), expiresAt }))
      localStorage.setItem('carbon-demo-storage', JSON.stringify({ expiresAt, values: {
        'carbon-settings': JSON.stringify({ theme: activeTheme, themeMode: activeTheme }),
      } }))
      localStorage.setItem('carbon-device-appearance', JSON.stringify({ theme: activeTheme, themeMode: activeTheme }))
      localStorage.setItem('cof-analytics-consent', 'denied')
      localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
    }, theme)
    await page.goto('/app')
    await page.waitForFunction(() => document.documentElement.dataset.launchComplete === '1', null, { timeout: 60_000 })
    await page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('button', { name: 'Аналитика' }).click()
    const filters = page.getByRole('radiogroup', { name: 'Категории виджетов' })
    const period = page.getByRole('radiogroup', { name: 'Период аналитики' })
    await expect(filters).toBeVisible()
    await expect(filters.getByRole('radio')).toHaveCount(6)
    const fit = () => filters.evaluate(el => el.scrollWidth <= el.clientWidth + 1)
    await expect.poll(fit).toBe(true)
    const a = await filters.boundingBox()
    const b = await period.boundingBox()
    expect(a!.y + a!.height).toBeLessThanOrEqual(b!.y)
    await filters.getByRole('radio', { name: 'Теги', exact: true }).click()
    await expect(filters.getByRole('radio', { name: 'Теги', exact: true })).toHaveAttribute('aria-checked', 'true')
    if (theme === 'light') await expect(page.locator('html')).toHaveClass(/light-theme/)
    else await expect(page.locator('html')).not.toHaveClass(/light-theme/)
    expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    await page.setViewportSize({ width: 1280, height: 720 })
    await expect.poll(fit).toBe(true)
    await expect(filters.getByRole('radio', { name: 'Теги', exact: true })).toHaveAttribute('aria-checked', 'true')
  })
}
