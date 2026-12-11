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

// Вход в демо начинается с публичной главной, где доступна кнопка демо.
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
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 })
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

async function yearGridColumnsAlign(page: Page): Promise<boolean> {
  return page.locator('.year-month').evaluateAll((months) =>
    months.every((month) => {
      const grid = month.querySelector('.year-month__grid')!
      const gridBox = grid.getBoundingClientRect()
      const weekdays = [...month.querySelectorAll('.year-month__weekdays > span')]
      const blanks = grid.querySelectorAll('.mini-day.is-blank').length
      const days = [...grid.querySelectorAll('.mini-day:not(.is-blank) .mini-day__num')]
      const weekdayCenters = weekdays.map((weekday) => {
        const box = weekday.getBoundingClientRect()
        return box.left + box.width / 2
      })
      return days.every((day, index) => {
        const box = day.getBoundingClientRect()
        const center = box.left + box.width / 2
        const cell = day.parentElement!
        const cellBox = cell.getBoundingClientRect()
        const marker = getComputedStyle(cell, '::before')
        const markerWidth = Number.parseFloat(marker.width)
        const markerHeight = Number.parseFloat(marker.height)
        const markerLeft = cellBox.left + (cellBox.width - markerWidth) / 2
        const markerTop = cellBox.top + (cellBox.height - markerHeight) / 2
        const column = (blanks + index) % weekdayCenters.length
        return (
          box.left >= gridBox.left &&
          box.right <= gridBox.right &&
          markerLeft >= gridBox.left &&
          markerLeft + markerWidth <= gridBox.right &&
          markerTop >= gridBox.top &&
          markerTop + markerHeight <= gridBox.bottom &&
          Math.abs(center - weekdayCenters[column]!) < 1
        )
      })
    })
  )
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
    const mode = await page.locator('.calendar__mode').boundingBox()
    const arrows = await page.locator('.calendar__arrows').boundingBox()
    const toolbar = await page.locator('.calendar__toolbar').boundingBox()
    expect(period && mode && arrows && toolbar).toBeTruthy()

    expect(Math.abs(arrows!.x + arrows!.width - (toolbar!.x + toolbar!.width))).toBeLessThan(2)
    expect(arrows!.x).toBeGreaterThanOrEqual(mode!.x + mode!.width)
    expect(arrows!.y).toBeGreaterThan(period!.y)
    expect(period!.width).toBeGreaterThan(0)
    const arrowButton = page.locator('.calendar__arrow-button').first()
    await expect(arrowButton).toBeVisible()
    const background = await arrowButton.evaluate(
      (element) => getComputedStyle(element).backgroundColor
    )
    expect(background).not.toBe('rgba(0, 0, 0, 0)')
  })

  test('стрелки листания не двигаются при смене длины названия месяца', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Проверка десктопной раскладки')

    await openDemoCalendar(page)

    const arrows = page.locator('.calendar__arrows')
    const before = await arrows.boundingBox()
    expect(before).toBeTruthy()
    await expect(arrows).toBeVisible()
    await expect(page.locator('.calendar__arrow-button').first()).toBeVisible()
    const mode = await page.locator('.calendar__mode').boundingBox()
    expect(mode).toBeTruthy()
    expect(before!.x).toBeGreaterThanOrEqual(mode!.x + mode!.width)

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
    await expect(page.locator('.year-grid__legend')).toHaveCount(0)
    await expect(page.locator('.mini-day[style*="--activity-color"]').first()).toBeVisible()
    await expect(page.locator('.year-month__weekdays').first().locator('span')).toHaveCount(7)
    await expect(page.locator('.calendar__month')).toHaveText(/^\d{4}$/)

    const activeMonth = page.locator('.year-month[aria-current="true"]')
    await expect(activeMonth).toHaveCount(1)
    await expect(activeMonth.locator('.year-month__selected')).toHaveText('Активный')
    const activityLabels = await page.locator('.year-month__count').allTextContents()
    expect(activityLabels.some((label) => label.trim() === '0 дел')).toBe(false)
    const accessibleLabels = await page.locator('.year-month').evaluateAll((months) =>
      months.map((month) => month.getAttribute('aria-label') ?? '')
    )
    expect(accessibleLabels.some((label) => label.endsWith(', 0 дел'))).toBe(false)
    await expect(page.locator('.year-month.is-past')).not.toHaveCount(0)
    const activeDay = page.locator('.mini-day.level-4').first()
    await expect(activeDay).toBeVisible()
    const activeMarkerSize = await activeDay.evaluate((element) => {
      const marker = getComputedStyle(element, '::before')
      return { width: Number.parseFloat(marker.width), height: Number.parseFloat(marker.height) }
    })
    expect(Math.abs(activeMarkerSize.width - activeMarkerSize.height)).toBeLessThan(1)
    const monthBoxes = await page.locator('.year-month').evaluateAll((months) =>
      months.map((month) => {
        const box = month.getBoundingClientRect()
        const weekdays = month.querySelector('.year-month__weekdays')!.getBoundingClientRect()
        const days = month.querySelector('.year-month__grid')!.getBoundingClientRect()
        return {
          x: box.x,
          y: box.y,
          height: box.height,
          weekdaysY: weekdays.y,
          daysY: days.y,
          daysHeight: days.height,
        }
      })
    )
    const viewportWidth = page.viewportSize()!.width
    const expectedColumns = viewportWidth >= 1024 ? 4 : viewportWidth <= 767 ? 2 : 3
    expect(new Set(monthBoxes.map((month) => Math.round(month.x))).size).toBe(expectedColumns)
    expect(Math.max(...monthBoxes.map((month) => month.height)) -
      Math.min(...monthBoxes.map((month) => month.height))).toBeLessThan(1)
    expect(Math.max(...monthBoxes.map((month) => month.daysHeight)) -
      Math.min(...monthBoxes.map((month) => month.daysHeight))).toBeLessThan(1)
    const rowTops = [...new Set(monthBoxes.map((month) => Math.round(month.y)))]
    for (const rowTop of rowTops) {
      const row = monthBoxes.filter((month) => Math.round(month.y) === rowTop)
      expect(Math.max(...row.map((month) => month.weekdaysY)) -
        Math.min(...row.map((month) => month.weekdaysY))).toBeLessThan(1)
      expect(Math.max(...row.map((month) => month.daysY)) -
        Math.min(...row.map((month) => month.daysY))).toBeLessThan(1)
    }
    expect(await yearGridColumnsAlign(page)).toBe(true)

    if (page.viewportSize()!.width >= 1100) {
      const gridBox = await page.locator('.year-grid').boundingBox()
      const calendarBox = await page.locator('.calendar').boundingBox()
      expect(gridBox && calendarBox).toBeTruthy()
      expect(Math.abs(gridBox!.y + gridBox!.height - (calendarBox!.y + calendarBox!.height)))
        .toBeLessThan(2)
    }

    await page.setViewportSize({ width: 320, height: 844 })
    expect(await yearGridColumnsAlign(page)).toBe(true)
    const narrowColumns = await page.locator('.year-month').evaluateAll(
      (months) => new Set(months.map((month) => Math.round(month.getBoundingClientRect().x))).size
    )
    expect(narrowColumns).toBe(2)
    const narrowOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(narrowOverflow).toBeLessThanOrEqual(1)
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

  test('в навигации есть «Календарь», а заголовок шапки центрирован', async ({
    page,
  }, testInfo) => {
    await openDemoCalendar(page)

    await expect(page.locator('.header__brand')).toHaveText('COF Board')
    await expect(page.locator('.nav-item[aria-label="Календарь"]')).toHaveCount(1)
    await expect(page.locator('.nav-item[aria-label="Фокус"]')).toHaveCount(0)

    if (testInfo.project.name !== 'mobile') {
      const header = await page.locator('.header').boundingBox()
      const title = await page.locator('.section-title').boundingBox()
      expect(header && title).toBeTruthy()
      expect(
        Math.abs(title!.x + title!.width / 2 - (header!.x + header!.width / 2))
      ).toBeLessThan(2)
    }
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
    const dayPanel = page.locator('.day-panel')
    const holidaysToggle = holidays.locator('.side-card__toggle')
    const eventsToggle = events.locator('.side-card__toggle')
    const dayPanelToggle = dayPanel.locator('.day-panel__toggle')
    await expect(holidaysToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(eventsToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(dayPanelToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(holidays.locator('.side-card__body')).toBeHidden()
    await expect(dayPanel.locator('.day-panel__body')).toBeHidden()

    const holidaysBox = await holidaysToggle.boundingBox()
    const eventsBox = await eventsToggle.boundingBox()
    const dayPanelBox = await dayPanelToggle.boundingBox()
    expect(holidaysBox && eventsBox && dayPanelBox).toBeTruthy()
    expect(Math.abs(holidaysBox!.height - eventsBox!.height)).toBeLessThan(1)
    expect(Math.abs(holidaysBox!.height - dayPanelBox!.height)).toBeLessThan(1)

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

    // В декабре показываются ближайшие январские праздники следующего года.
    const month = page.locator('.calendar__month')
    const nextMonth = page.getByRole('button', { name: 'Следующий месяц', exact: true })
    for (let step = 0; step < 12; step += 1) {
      if ((await month.textContent())?.includes('Декабрь')) break
      await nextMonth.click()
    }
    await expect(month).toHaveText(/Декабрь/)
    const pills = holidaysCard.locator('.holiday-pill')
    await expect(
      holidaysCard.locator(
        '.holiday-upcoming, .holiday-source, .holiday-country, .holiday-country__hint'
      )
    ).toHaveCount(0)
    await expect(pills.first().locator('.holiday-pill__title')).toHaveText('Новый год')

    await nextMonth.click()
    await expect(month).toHaveText(/Январь/)

    await expect(pills).toHaveCount(4)
    await expect(pills.nth(0).locator('.holiday-pill__title')).toHaveText('Новый год')
    await expect(pills.nth(1).locator('.holiday-pill__title')).toHaveText('Новогодние каникулы')
    await expect(pills.nth(1).locator('.holiday-pill__day')).toHaveText('2–6')
    await expect(pills.nth(1).locator('.holiday-pill__meta')).toHaveText(/января, 5 дней/)

    const displayedYear = (await month.textContent())?.match(/\d{4}/)?.[0] ?? ''
    expect(displayedYear).not.toBe('')
    const year = Number(displayedYear)
    const weekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
    const weekday = weekdays[new Date(Date.UTC(year, 0, 1)).getUTCDay()] ?? ''
    await expect(pills.nth(0).locator('.holiday-pill__meta')).toHaveText(`января, ${weekday}`)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('задачу можно раскрыть и удалить из панели дня', async ({ page }) => {
    await openDemoCalendar(page)

    const selectedDay = page.locator(SELECTED_CELL)
    await selectedDay.hover()
    await selectedDay.getByRole('button', { name: 'Добавить задачу' }).click()
    await page.locator('#task-title').fill('Календарная задача')
    await page.locator('[data-tour="task-save"]').click()

    await page.locator('.day-panel__toggle').click()
    const task = page.locator('.task-entry').filter({ hasText: 'Календарная задача' })
    await expect(task).toBeVisible()

    const detailsToggle = task.locator('.task-row__toggle')
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'false')
    await detailsToggle.click()
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(task.locator('.task-row__details')).toContainText('Дата')

    await task.getByRole('button', { name: 'Удалить задачу' }).click()
    const confirmDialog = page.getByRole('dialog', { name: 'Подтверждение' })
    await expect(confirmDialog).toContainText('Удалить задачу «Календарная задача»?')
    await confirmDialog.getByRole('button', { name: 'Удалить', exact: true }).click()
    await expect(task).toHaveCount(0)
  })

  test('событие можно раскрыть и удалить из списка месяца', async ({ page }) => {
    await openDemoCalendar(page)

    const eventsCard = page.locator('.side-card').nth(1)
    await eventsCard.locator('.side-card__toggle').click()
    await eventsCard.getByRole('button', { name: 'Добавить событие' }).click()
    const eventDialog = page.getByRole('dialog', { name: 'Новое событие' })
    await eventDialog.getByLabel('Название').fill('Планирование календаря')
    await eventDialog.getByRole('button', { name: 'Сохранить', exact: true }).click()

    const event = eventsCard.locator('.event-card').filter({ hasText: 'Планирование календаря' })
    await expect(event).toBeVisible()
    const detailsToggle = event.locator('.event-card__toggle')
    await detailsToggle.click()
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(event.locator('.event-card__details')).toContainText('Дата')

    await event.getByRole('button', { name: 'Удалить событие' }).click()
    const confirmDialog = page.getByRole('dialog', { name: 'Подтверждение' })
    await expect(confirmDialog).toContainText('Удалить событие «Планирование календаря»?')
    await confirmDialog.getByRole('button', { name: 'Удалить', exact: true }).click()
    await expect(event).toHaveCount(0)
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
    const firstHabit = page.locator('.habit-row').first()
    await expect(firstHabit).toBeVisible()
    await expect(firstHabit.locator('.habit-row__icon')).toHaveCount(1)
    const habitCard = await firstHabit.boundingBox()
    expect(habitCard?.height).toBeGreaterThanOrEqual(56)

    await habits.click()
    await expect(habits).toHaveAttribute('aria-expanded', 'false')
    await expect(page.locator(`#${habitsListId}`)).toBeHidden()
    const taskToggleBox = await tasks.boundingBox()
    const habitToggleBox = await habits.boundingBox()
    expect(taskToggleBox && habitToggleBox).toBeTruthy()
    expect(Math.abs(taskToggleBox!.height - habitToggleBox!.height)).toBeLessThan(1)

    await habits.click()
    await expect(habits).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator(`#${habitsListId}`)).toBeVisible()

    await tasks.click()
    await expect(tasks).toHaveAttribute('aria-expanded', 'false')
  })
})
