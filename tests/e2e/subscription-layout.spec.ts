import { expect, test } from '@playwright/test'

test('guest subscription cards align their price, action and feature rows on desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop geometry')
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.clock.setFixedTime(new Date('2026-12-29T12:00:00+03:00'))
  await page.addInitScript(() => localStorage.setItem('cof-analytics-consent', 'denied'))
  // Explicit unavailable public offer fixture; no purchase, account or paid endpoint.
  await page.route('**/api/subscription/offer', route => route.fulfill({ json: { checkoutAvailable: false } }))
  await page.goto('/subscription')
  const free = page.locator('.plan--free')
  const paid = page.locator('.plan--premium')
  await expect(free.getByRole('link', { name: 'Начать бесплатно' })).toBeVisible()
  await expect(paid.getByRole('button', { name: 'Оформление временно недоступно' })).toBeDisabled()
  await expect(paid.locator('.plan-features li')).toHaveCount(4)
  await expect(paid.locator('.plan-features + .plan-note')).toHaveCount(0)
  for (const selector of ['.plan-hero', '.plan-action', '.plan-features', '.plan-features li:first-child']) {
    const a = await free.locator(selector).boundingBox()
    const b = await paid.locator(selector).boundingBox()
    expect(a).not.toBeNull()
    expect(b).not.toBeNull()
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1)
  }
  const a = await free.boundingBox()
  const b = await paid.boundingBox()
  expect(Math.abs((a!.y + a!.height) - (b!.y + b!.height))).toBeLessThanOrEqual(1)
})
