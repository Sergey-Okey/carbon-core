import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// Офлайн-сервис-воркер не должен подменять ответы во время проверки экрана.
test.use({ serviceWorkers: 'block' })

const CALENDAR_NAV = '.nav-item[aria-label="Календарь"]'
const GRID_CELL = '[role="gridcell"]'
const SELECTED_CELL = `${GRID_CELL}[aria-selected="true"]`

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day! + days))
  return date.toISOString().slice(0, 10)
}

// Вход в демо: на свежем устройстве '/' уводит на онбординг, где живёт кнопка демо.
async function openDemoCalendar(page: Page): Promise<void> {
  await page.goto('/')

  const demo = page.locator('.hero__actions').getByRole('button', { name: 'Попробовать демо' })
  await expect(demo).toBeVisible({ timeout: 30_000 })
  // Клик до гидратации Vue уходит в пустоту — ждём монтирование приложения.
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })

  await demo.click()
  await expect(page).toHaveURL(/\/$/, { timeout: 60_000 })
  await expect(page.locator(CALENDAR_NAV)).toHaveCount(1, { timeout: 60_000 })

  // Nav может быть перекрыт оверлеем запуска — кликаем напрямую в DOM.
  await page.evaluate((selector) => {
    document.querySelector<HTMLElement>(selector)?.click()
  }, CALENDAR_NAV)

  await expect(page.locator('.calendar')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator(GRID_CELL)).toHaveCount(42)
}

test.describe('календарь в приложении', () => {
  test('раздел открывается: 42 ячейки, живой заголовок месяца, один выбор', async ({
    page,
  }) => {
    await openDemoCalendar(page)

    await expect(page.locator('.calendar__title')).toHaveText('Календарь')

    const month = page.locator('.calendar__month')
    await expect(month).toBeVisible()
    await expect(month).toHaveAttribute('aria-live', 'polite')

    await expect(page.locator('[role="grid"]')).toHaveCount(1)
    await expect(page.locator('[role="grid"] [role="gridcell"]')).toHaveCount(42)

    await expect(page.locator(SELECTED_CELL)).toHaveCount(1)
  })

  test('клавиатура: ArrowRight переносит фокус, Enter выбирает соседний день', async ({
    page,
  }) => {
    await openDemoCalendar(page)

    const selected = page.locator(SELECTED_CELL)
    const selectedKey = await selected.getAttribute('data-date-key')
    expect(selectedKey).not.toBeNull()

    const panelDate = page.locator('.day-panel__date')
    const beforeDate = await panelDate.textContent()

    await selected.focus()
    await expect(selected).toBeFocused()

    const nextKey = addDays(selectedKey!, 1)
    await page.keyboard.press('ArrowRight')
    await expect(page.locator(`[role="gridcell"][data-date-key="${nextKey}"]`)).toBeFocused()

    await page.keyboard.press('Enter')
    await expect(page.locator(SELECTED_CELL)).toHaveAttribute('data-date-key', nextKey)
    await expect(panelDate).not.toHaveText(beforeDate ?? '')
  })

  test('кнопка «Сегодня» возвращает выбор на текущую дату', async ({ page }) => {
    await openDemoCalendar(page)

    const nextMonth = page.getByRole('button', { name: 'Следующий месяц', exact: true })
    await nextMonth.click()
    await nextMonth.click()

    await page.getByRole('button', { name: 'Сегодня', exact: true }).click()

    const today = page.locator(`${GRID_CELL}[aria-current="date"]`)
    await expect(today).toHaveCount(1)
    await expect(today).toHaveAttribute('aria-selected', 'true')
  })

  test('переключатель «Год» показывает 12 мини-месяцев', async ({ page }) => {
    await openDemoCalendar(page)

    await page
      .locator('.calendar__mode')
      .getByRole('radio', { name: 'Год', exact: true })
      .click()

    await expect(page.locator('.year-grid')).toBeVisible()
    await expect(page.locator('.year-grid .year-month')).toHaveCount(12)
    await expect(page.locator('.year-grid .year-month__title')).toHaveCount(12)
    await expect(page.locator('.calendar__month')).toHaveText(/^\d{4}$/)
  })

  test('на 390×844 нет горизонтального скролла и все 42 ячейки на месте', async ({
    page,
  }) => {
    await openDemoCalendar(page)

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator(GRID_CELL)).toHaveCount(42)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('в навигации есть «Календарь» и нет «Фокус»', async ({ page }) => {
    await openDemoCalendar(page)

    await expect(page.locator('.nav-item[aria-label="Календарь"]')).toHaveCount(1)
    await expect(page.locator('.nav-item[aria-label="Фокус"]')).toHaveCount(0)
  })

  test('группы панели дня разворачиваются и сворачиваются', async ({ page }) => {
    await openDemoCalendar(page)

    const toggles = page.locator('.day-group__toggle')
    await expect(toggles).toHaveCount(2)

    const tasks = toggles.nth(0)
    const habits = toggles.nth(1)

    // По умолчанию обе группы раскрыты: день открывают ради содержимого.
    await expect(tasks).toHaveAttribute('aria-expanded', 'true')
    await expect(habits).toHaveAttribute('aria-expanded', 'true')

    const habitsListId = await habits.getAttribute('aria-controls')
    expect(habitsListId).toBeTruthy()
    await expect(page.locator(`#${habitsListId}`)).toBeVisible()

    await habits.click()
    await expect(habits).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator(`#${habitsListId}`)).toBeHidden()

    await habits.click()
    await expect(habits).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator(`#${habitsListId}`)).toBeVisible()

    await tasks.click()
    await expect(tasks).toHaveAttribute('aria-expanded', 'false')
  })
})
