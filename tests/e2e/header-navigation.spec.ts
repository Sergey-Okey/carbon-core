import { expect, test } from '@playwright/test'

test('settings remain reachable from the profile, not the primary navigation', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString()
    localStorage.setItem('carbon-access', JSON.stringify({ mode: 'demo', activatedAt: now.toISOString(), expiresAt }))
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
    localStorage.setItem('cof-analytics-consent', 'denied')
    localStorage.setItem('carbon-demo-storage', JSON.stringify({
      expiresAt,
      values: {
        'carbon-notifications': JSON.stringify({
          inbox: [
            { id: 'notice-1', type: 'warning', category: 'system', title: 'План на сегодня', message: 'Не забудьте выделить время на главную задачу.', createdAt: now.toISOString(), read: false, important: true },
            { id: 'notice-2', type: 'success', category: 'system', title: 'Привычки', message: 'Вы выполнили три привычки.', createdAt: now.toISOString(), read: false, important: true },
            { id: 'notice-3', type: 'info', category: 'system', title: 'Тими · Поддержка', message: 'Сделайте небольшой шаг к цели.', createdAt: now.toISOString(), read: true, important: true },
          ], reminders: [],
        }),
      },
    }))
  })
  await page.goto('/app', { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.documentElement.dataset.launchComplete === '1', null, { timeout: 60_000 })
  const consent = page.getByRole('button', { name: 'Без аналитики' })
  if (await consent.isVisible()) await consent.click()
  const nav = page.getByRole('navigation', { name: 'Основная навигация' })
  await expect(nav.getByRole('button')).toHaveCount(5)
  await expect(nav.getByRole('button', { name: 'Настройки', exact: true })).toHaveCount(0)
  const trigger = page.locator('[data-tour="header-profile"]')
  await trigger.click()
  const profile = page.getByRole('dialog', { name: 'Меню профиля' })
  await expect(profile).toBeVisible()
  await expect(profile.locator('[data-tour="profile-settings"]')).toBeVisible()
  await expect(profile.locator('[data-tour="profile-account"]')).toBeVisible()
  await page.screenshot({path: info.outputPath('profile.png'), animations: 'disabled'})
  await page.locator('.notification-trigger').click()
  await expect(page.locator('.notification-panel')).toBeVisible()
  await expect(profile).not.toBeVisible()
  await trigger.click()
  await expect(profile).toBeVisible()
  await expect(page.locator('.notification-panel')).not.toBeVisible()
  await page.keyboard.press('Escape')
  await expect(profile).not.toBeVisible()
  await expect(trigger).toBeFocused()
  await trigger.click()
  await profile.locator('[data-tour="profile-settings"]').click()
  await expect(page.getByRole('region', { name: 'Настройки', exact: true })).toBeVisible()
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(0)
  await nav.getByRole('button', { name: info.project.name === 'mobile' ? 'Тими' : 'Доска', exact: true }).click()
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)
  await page.locator('.notification-trigger').click()
  const notices = page.getByRole('dialog', { name: 'Уведомления' })
  await expect(notices).toBeVisible()
  await expect(notices.getByText('План на сегодня', { exact: true })).toBeVisible()
  await page.screenshot({path: info.outputPath('notifications.png'), animations: 'disabled'})
  await notices.getByRole('button', { name: 'Прочитать всё' }).click()
  await expect(notices.getByRole('button', { name: 'Прочитать всё' })).toHaveCount(0)
  await notices.getByRole('button', { name: 'Закрыть', exact: true }).click()
  await expect(notices).not.toBeVisible()
  await expect(page.locator('.notification-trigger')).toBeFocused()
})
