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

  // Баннер cookie лежит поверх нижней части экрана и на телефоне
  // перехватывает нажатия по карточкам справа — закрываем его сразу.
  const decline = page.getByRole('button', { name: 'Без cookie' })
  if (await decline.count()) await decline.click()
}

test.describe('календарь в приложении', () => {
  test('раздел открывается: 42 ячейки, живой заголовок месяца, один выбор', async ({
    page,
  }) => {
    await openDemoCalendar(page)

    // Заголовок раздела и кнопка «Сегодня» убраны: их дублирует шапка приложения
    // и листание к текущему месяцу.
    await expect(page.locator('.calendar__title')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Сегодня', exact: true })).toHaveCount(0)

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

  test('кнопки листания на телефоне прижаты к правому краю', async ({ page }) => {
    await openDemoCalendar(page)

    await page.setViewportSize({ width: 390, height: 844 })

    const period = await page.locator('.calendar__period').boundingBox()
    const arrows = await page.locator('.calendar__arrows').boundingBox()
    const toolbar = await page.locator('.calendar__toolbar').boundingBox()
    expect(period && arrows && toolbar).toBeTruthy()

    // Листание стоит вплотную к правому краю рабочей строки.
    expect(Math.abs(arrows!.x + arrows!.width - (toolbar!.x + toolbar!.width))).toBeLessThan(2)
    expect(period!.width).toBeGreaterThan(0)
  })

  test('стрелки листания не двигаются при смене длины названия месяца', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Проверка десктопной раскладки')

    await openDemoCalendar(page)

    const arrows = page.locator('.calendar__arrows')
    const before = await arrows.boundingBox()
    expect(before).toBeTruthy()

    const nextMonth = page.getByRole('button', { name: 'Следующий месяц', exact: true })
    for (let step = 0; step < 5; step += 1) {
      await nextMonth.click()
      const current = await arrows.boundingBox()
      expect(current).toBeTruthy()
      expect(Math.abs(current!.x - before!.x)).toBeLessThan(1)
    }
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

  test('справа карточки праздников и событий в системном стиле', async ({ page }) => {
    await openDemoCalendar(page)

    const cards = page.locator('.side-card')
    await expect(cards).toHaveCount(2)
    await expect(cards.nth(0).locator('.side-card__title')).toHaveText('Праздники')
    await expect(cards.nth(1).locator('.side-card__title')).toHaveText('События')
    await expect(page.locator('.side-card--tim')).toHaveCount(0)

    // Карточки стоят стопкой свёрнутыми и одной высоты, как списки задач.
    const holidays = cards.nth(0)
    const events = cards.nth(1)
    const holidaysToggle = holidays.locator('.side-card__toggle')
    const eventsToggle = events.locator('.side-card__toggle')
    await expect(holidaysToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(eventsToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(holidays.locator('.side-card__body')).toBeHidden()

    const holidaysBox = await holidaysToggle.boundingBox()
    const eventsBox = await eventsToggle.boundingBox()
    expect(holidaysBox && eventsBox).toBeTruthy()
    expect(Math.abs(holidaysBox!.height - eventsBox!.height)).toBeLessThan(1)

    // На телефоне нижнюю карточку перекрывает плавающий навбар, клик мышью
    // уходит в него. Открываем с клавиатуры — так проверяется и доступность.
    await holidaysToggle.focus()
    await page.keyboard.press('Enter')
    await expect(holidaysToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(holidays.locator('.side-card__body')).toBeVisible()
  })

  test('праздники раскрываются плашками с датой, диапазоны склеены', async ({ page }) => {
    await openDemoCalendar(page)

    const holidaysCard = page.locator('.side-card').first()
    const toggle = holidaysCard.locator('.side-card__toggle')
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    // Январь — месяц с каникулами: диапазон 2–6 стоит одной плашкой,
    // а не шестью одинаковыми строками.
    const month = page.locator('.calendar__month')
    const nextMonth = page.getByRole('button', { name: 'Следующий месяц', exact: true })
    for (let step = 0; step < 12; step += 1) {
      if ((await month.textContent())?.includes('Январь')) break
      await nextMonth.click()
    }
    await expect(month).toHaveText(/Январь/)

    const pills = holidaysCard.locator('.holiday-pill')
    await expect(pills).toHaveCount(4)
    await expect(pills.nth(0).locator('.holiday-pill__title')).toHaveText('Новый год')
    await expect(pills.nth(1).locator('.holiday-pill__title')).toHaveText('Новогодние каникулы')
    await expect(pills.nth(1).locator('.holiday-pill__day')).toHaveText('2–6')
    await expect(pills.nth(1).locator('.holiday-pill__meta')).toHaveText(/января, 5 дней/)

    // Дата и день недели видны у одиночного праздника: 1 января 2027 — пятница.
    await expect(pills.nth(0).locator('.holiday-pill__meta')).toHaveText('января, пт')

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('сетка месяца занимает всю ширину колонки на десктопе', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Проверка десктопной раскладки')

    await openDemoCalendar(page)

    const grid = await page.locator('.calendar-grid').boundingBox()
    const frame = await page.locator('.calendar-grid__frame').boundingBox()
    expect(grid && frame).toBeTruthy()
    expect(Math.abs(frame!.width - grid!.width)).toBeLessThan(2)
    expect(Math.abs(frame!.x - grid!.x)).toBeLessThan(2)
  })

  test('панель дня сворачивается в карточку и группы внутри разворачиваются', async ({
    page,
  }) => {
    await openDemoCalendar(page)

    const panelToggle = page.locator('.day-panel__toggle')
    await expect(panelToggle).toHaveAttribute('aria-expanded', 'false')
    // Свёрнутая карточка того же вида, что списки задач: дата + сводка.
    await expect(panelToggle.locator('.day-panel__date')).toBeVisible()
    await expect(panelToggle.locator('.day-panel__status')).toContainText('привыч')

    await panelToggle.click()
    await expect(panelToggle).toHaveAttribute('aria-expanded', 'true')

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
