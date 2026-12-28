import { expect, test } from '@playwright/test'

test('запрос на доске проходит от ввода до ответа и полного чата без потери черновика', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'На телефоне сразу открыт чат')
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  // Keep the entire request lifecycle synthetic; the dock displays the real
  // server phase rather than the previous hard-coded generic status.
  await page.route('**/api/ai/demo-quota', route => route.fulfill({
    json: { limit: 3, remaining: 3, resetAt: 0 },
  }))
  await page.route(/\/api\/ai\/progress(?:\?|$)/, route => route.fulfill({
    json: { phase: 'model', label: 'Анализирую…' },
  }))
  await page.route('**/api/ai/act', async route => {
    await pending
    await route.fulfill({
      json: {
        persisted: false,
        memory: [],
        demoQuota: { limit: 3, remaining: 2, resetAt: Date.now() + 60_000 },
        reply: { message: 'Начните со встречи', question: null, options: [], actions: [] },
      },
    })
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.locator('.hero__actions button').filter({ hasText: 'Попробовать демо' }).first().click()
  await page.waitForURL(/\/app$/)
  const consent = page.getByRole('button', { name: 'Без аналитики' })
  if (await consent.isVisible()) await consent.click()
  const searchField = page.getByRole('combobox', { name: 'Поиск на доске' })
  await expect(searchField).toBeVisible()
  await expect(page.getByRole('button', { name: 'Подогнать вид' })).toBeVisible()
  const trigger = page.locator('.header-agent-trigger')
  const dockToolbar = page.locator('.board-controls-surface')
  const toolbarBox = await dockToolbar.boundingBox()
  const searchBox = await dockToolbar.locator('.board-search').boundingBox()
  const moreBox = await dockToolbar.getByRole('button', { name: 'Показать дополнительные инструменты' }).boundingBox()
  const edge = await dockToolbar.evaluate((el) => {
    const css = getComputedStyle(el)
    return parseFloat(css.paddingLeft) + parseFloat(css.borderLeftWidth)
  })
  if (!toolbarBox || !searchBox || !moreBox) throw new Error('Панель, поиск или кнопка инструментов не найдены')
  expect(Math.abs(searchBox.x - toolbarBox.x - edge)).toBeLessThan(2)
  expect(Math.abs(toolbarBox.x + toolbarBox.width - moreBox.x - moreBox.width - edge)).toBeLessThan(2)
  const callBox = await page.locator('.board-controls-agent').boundingBox()
  if (!toolbarBox || !callBox) throw new Error('Панель или кнопка Тими не найдены')
  expect(callBox.x).toBeGreaterThan(toolbarBox.x + toolbarBox.width)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await trigger.click()
  const hub = page.locator('.board-controls-shell .timi-hub.is-attached')
  const input = hub.getByRole('textbox', { name: 'Тими' })
  await expect(input).toBeFocused()
  await expect(trigger).toHaveCSS('opacity', '1')
  await expect(page.locator('.board-controls-agent')).toHaveCSS('opacity', '0')
  await expect(page.locator('.board-controls-drawer')).toHaveCSS('border-top-width', '1px')
  await expect(input).toHaveCSS('box-shadow', 'none')
  await expect(hub).toHaveCSS('animation-name', 'none')
  await expect(hub.locator('.timi-hub__feed')).toHaveCount(0)
  const toolbar = page.locator('.board-controls-surface')
  const boardTabs = page.locator('.board-tabs-surface')
  const inset = await boardTabs.evaluate((el) => getComputedStyle(el).paddingInlineStart)
  await expect(toolbar).toHaveCSS('padding-inline-start', inset)
  await expect(toolbar.locator('.board-controls-extra')).toHaveAttribute('inert', '')
  const composer = await page.locator('.board-controls-drawer').boundingBox()
  const controls = await toolbar.boundingBox()
  if (!composer || !controls) throw new Error('Панель или поле Тими не найдены')
  const orb = await hub.getByRole('button', { name: 'Свернуть Тими' }).locator('.timi-avatar').boundingBox()
  const send = await hub.getByRole('button', { name: 'Отправить' }).boundingBox()
  if (!orb || !send) throw new Error('В строке Тими нет шарика или кнопки отправки')
  expect(Math.abs(orb.width - send.width)).toBeLessThan(1)
  expect(Math.abs(orb.height - send.height)).toBeLessThan(1)
  expect(Math.abs(orb.y - send.y)).toBeLessThan(1)
  expect(Math.abs((orb.x - composer.x) - (composer.x + composer.width - send.x - send.width))).toBeLessThan(1)
  const gap = controls.y - (composer.y + composer.height)
  const leftInset = composer.x - controls.x
  const rightInset = controls.x + controls.width - (composer.x + composer.width)
  expect(gap).toBeLessThan(0)
  expect(gap).toBeGreaterThan(-8)
  expect(controls.width).toBeGreaterThan(composer.width)
  expect(Math.abs(leftInset - rightInset)).toBeLessThan(2)
  await toolbar.getByRole('button', { name: 'Показать дополнительные инструменты' }).click()
  await expect(toolbar.getByRole('button', { name: 'Скрыть дополнительные инструменты' })).toBeVisible()
  const expandedDock = await page.locator('.board-controls-drawer').boundingBox()
  if (!expandedDock) throw new Error('Панель Тими закрылась при расширении инструментов')
  expect(Math.abs(expandedDock.x - composer.x)).toBeLessThan(2)
  expect(Math.abs(expandedDock.y - composer.y)).toBeLessThan(2)
  expect(Math.abs(expandedDock.width - composer.width)).toBeLessThan(2)
  await toolbar.getByRole('button', { name: 'Скрыть дополнительные инструменты' }).click()
  await input.fill('С чего начать?')
  await input.press('Enter')
  try {
    await expect(hub.locator('.dock-status__request')).toHaveCount(0)
    const progress = hub.getByRole('region', { name: 'Ход выполнения' })
    await expect(progress).toBeVisible()
    await expect(progress.getByRole('status')).toHaveText('Анализирую…')
    await expect(hub.locator('.dock-status')).toHaveCount(0)
    await expect(hub.getByRole('button', { name: 'Свернуть Тими' })).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(page.locator('.board-controls-drawer')).toHaveCSS('border-top-width', '1px')
    const composerOrb = hub.getByRole('button', { name: 'Свернуть Тими' }).locator('.timi-avatar')
    await expect(composerOrb.locator('.timi-avatar__pattern')).toHaveCSS('animation-name', /^timi-avatar-orbit(?:-[0-9a-f]{8})?$/)
    await expect(composerOrb).toHaveClass(/is-thinking/)
    await expect.poll(() => composerOrb.locator('.timi-avatar__twist').evaluate((el) => el.getAnimations()[0]?.effect?.getTiming().iterations)).toBe(Infinity)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(composerOrb.locator('.timi-avatar__pattern')).toHaveCSS('animation-name', 'none')
  } finally {
    release()
  }
  await expect(hub.getByRole('region', { name: 'Ход выполнения' })).toHaveCount(0)
  await expect(hub.locator('.dock-status').getByRole('status')).toHaveText('Начните со встречи')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(hub.locator('.timi-avatar.is-thinking')).toHaveCount(0)
  await input.fill('Продолжим')
  await expect(hub.getByRole('button', { name: /Открыть чат Тими/ })).toHaveCount(0)
  await expect(hub.getByRole('log')).toHaveCount(0)
  await expect(input).toHaveValue('Продолжим')
  await expect(hub.locator('.dock-status__request')).toHaveCount(0)
  await input.press('Escape')
  await expect(hub).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
