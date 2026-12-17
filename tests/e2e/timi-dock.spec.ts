import { expect, test } from '@playwright/test'

test('запрос на доске проходит от ввода до ответа и полного чата без потери черновика', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'На телефоне сразу открыт чат')
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/ai/act', async route => {
    await pending
    await route.fulfill({
      json: {
        persisted: false,
        memory: [],
        reply: { message: 'Начните со встречи', question: null, options: [], actions: [] },
      },
    })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('.hero__actions button').filter({ hasText: 'Попробовать демо' }).first().click()
  await page.waitForURL(/\/app$/)
  const consent = page.getByRole('button', { name: 'Без cookie' })
  if (await consent.isVisible()) await consent.click()
  const trigger = page.locator('.header-agent-trigger')
  await trigger.click()
  const hub = page.locator('.timi-hub')
  const input = hub.getByRole('textbox', { name: 'Тими' })
  await expect(input).toBeFocused()
  await expect(hub).toHaveCSS('border-top-width', '0px')
  await expect(input).toHaveCSS('box-shadow', 'none')
  await expect(hub).toHaveCSS('animation-name', 'none')
  await expect(hub.locator('.timi-hub__feed')).toHaveCount(0)
  const composer = await hub.boundingBox()
  const controls = await page.locator('.board-controls-shell').boundingBox()
  if (!composer || !controls) throw new Error('Панель или поле Тими не найдены')
  const gap = controls.y - (composer.y + composer.height)
  const leftInset = composer.x - controls.x
  const rightInset = controls.x + controls.width - (composer.x + composer.width)
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(16)
  expect(leftInset).toBeGreaterThan(0)
  expect(Math.abs(leftInset - rightInset)).toBeLessThan(2)
  await input.fill('С чего начать?')
  await input.press('Enter')
  try {
    await expect(hub.locator('.dock-status__request')).toHaveText('С чего начать?')
    await expect(hub.getByRole('status')).toHaveText('Готовлю ответ…')
    await expect(hub.getByRole('button', { name: /Скрыть|Свернуть/ })).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(hub).toHaveCSS('animation-name', /dock-processing/)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(hub).toHaveCSS('animation-name', 'none')
  } finally {
    release()
  }
  await expect(hub.getByRole('status')).toHaveText('Начните со встречи')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(hub).toHaveCSS('animation-name', 'none')
  await input.fill('Продолжим')
  await expect(hub.getByRole('button', { name: /Открыть чат Тими/ })).toHaveCount(0)
  await expect(hub.getByRole('log')).toHaveCount(0)
  await expect(input).toHaveValue('Продолжим')
  await expect(hub.locator('.dock-status__request')).toBeVisible()
  await input.press('Escape')
  await expect(hub).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
