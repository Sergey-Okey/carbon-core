import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { CalendarHoliday } from '../../utils/calendarHolidays'

test.use({ serviceWorkers: 'block' })

const CALENDAR_NAV = '.nav-item[aria-label="Календарь"]'
const GRID_CELL = '[role="gridcell"]'
const SELECTED_CELL = `${GRID_CELL}[aria-selected="true"]`

function addDays(key: string, days: number): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year!, month! - 1, day! + days))
  return date.toISOString().slice(0, 10)
}

// Synthetic holiday years keep the UI assertions independent of the host date
// and country/provider data. The real calendar API and grouping logic have separate unit coverage.
async function mockHolidayYears(page: Page, fixture: 'month-title' | 'january-preview'): Promise<void> {
  // Keep the browser clock real for demo launch; the requested years determine
  // the fixture response and the visible calendar determines weekday assertions.
  const january: CalendarHoliday[] = [
    { month: 0, day: 1, title: 'Новый год' },
    ...[2, 3, 4, 5, 6].map(day => ({ month: 0, day, title: 'Новогодние каникулы' })),
    { month: 0, day: 7, title: 'Рождество Христово' },
    { month: 0, day: 8, title: 'Новогодние каникулы' },
  ]
  const holidays = fixture === 'month-title'
    ? Array.from({ length: 12 }, (_, month) => ({ month, day: 1, title: 'Тестовый праздник' }))
    : january
  await page.route('**/api/calendar/holidays?*', route => {
    const year = Number(new URL(route.request().url()).searchParams.get('year'))
    return route.fulfill({ json: { year, country: 'RU', countries: ['RU'], holidays } })
  })
}

async function openDemoCalendar(page: Page): Promise<void> {
  await page.goto('/')

  const demo = page.locator('.hero__actions').getByRole('button', { name: 'Попробовать демо' })
  await expect(demo).toBeVisible({ timeout: 30_000 })
  await page.waitForFunction(() => {
    const root = document.getElementById('__nuxt') as
      | (HTMLElement & { __vue_app__?: unknown })
      | null
    return Boolean(root?.__vue_app__)
  })

  await demo.click()
  await expect(page).toHaveURL(/\/app$/, { timeout: 60_000 })
  await expect(page.locator(CALENDAR_NAV)).toHaveCount(1, { timeout: 60_000 })

  await page.evaluate((selector) => {
    document.querySelector<HTMLElement>(selector)?.click()
  }, CALENDAR_NAV)

  await expect(page.locator('.calendar')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator(GRID_CELL)).toHaveCount(42)

  const decline = page.getByRole('button', { name: 'Без аналитики' })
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
          (!(window.innerWidth >= 768 && window.innerWidth <= 1023) ||
            (markerWidth <= cellBox.width + 0.1 && markerHeight <= cellBox.height + 0.1)) &&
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

  test('кнопки листания на телефоне равномерно заполняют строку', async ({ page }) => {
    await openDemoCalendar(page)

    await page.setViewportSize({ width: 390, height: 844 })

    const period = await page.locator('.calendar__period').boundingBox()
    const mode = await page.locator('.calendar__mode').boundingBox()
    const arrows = await page.locator('.calendar__nav').boundingBox()
    const toolbar = await page.locator('.calendar__toolbar').boundingBox()
    expect(period && mode && arrows && toolbar).toBeTruthy()

    // Мобильная раскладка: три строки, кнопки заполняют ширину.
    expect(Math.abs(arrows!.x - toolbar!.x)).toBeLessThan(2)
    const widths = await page.locator('.calendar__nav button').evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().width))
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(2)
    expect(Math.abs(arrows!.x + arrows!.width - (toolbar!.x + toolbar!.width))).toBeLessThan(2)
    expect(arrows!.y).toBeGreaterThan(mode!.y)
    expect(mode!.y).toBeGreaterThan(period!.y)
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

    const arrows = page.locator('.calendar__nav')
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
    if (viewportWidth <= 767) {
      const weekdayOffsets = monthBoxes.map(month => month.weekdaysY - month.y)
      const dayOffsets = monthBoxes.map(month => month.daysY - month.y)
      expect(Math.max(...weekdayOffsets) - Math.min(...weekdayOffsets)).toBeLessThan(1)
      expect(Math.max(...dayOffsets) - Math.min(...dayOffsets)).toBeLessThan(1)
    }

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

  test('в навигации есть «Календарь», а шапка разделена на две панели', async ({
    page,
  }, testInfo) => {
    await openDemoCalendar(page)

    await expect(page.locator('.header__brand')).toHaveText(testInfo.project.name === 'mobile' ? 'COF' : 'COF Board')
    await expect(page.locator('.nav-item[aria-label="Календарь"]')).toHaveCount(1)
    await expect(page.locator('.nav-item[aria-label="Фокус"]')).toHaveCount(0)

    const identity = page.locator('.header__panel.header__identity')
    const actions = page.locator('.header__panel.header__actions')
    await expect(identity).toBeVisible()
    await expect(actions).toBeVisible()
    const left = await identity.boundingBox()
    const right = await actions.boundingBox()
    expect(left && right).toBeTruthy()
    expect(left!.x + left!.width).toBeLessThan(right!.x)
    if (testInfo.project.name !== 'mobile') {
      await expect(identity.locator('.section-title')).toBeVisible()
    }
  })

  test('справа праздники и один блок событий выбранного дня', async ({ page }) => {
    await mockHolidayYears(page, 'month-title')
    await openDemoCalendar(page)

    const cards = page.locator('.side-card')
    await expect(cards).toHaveCount(1)
    await expect(cards.nth(0).locator('.side-card__title')).toHaveText('Праздники')
    await expect(page.locator('.side-card--tim')).toHaveCount(0)

    const holidays = cards.nth(0)
    const dayPanel = page.locator('.day-panel')
    const holidaysToggle = holidays.locator('.side-card__toggle')
    const eventsToggle = dayPanel.getByRole('button', { name: 'События', exact: true })
    await expect(page.getByRole('button', { name: 'События за месяц', exact: true })).toHaveCount(0)
    await expect(holidaysToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(eventsToggle).toHaveAttribute('aria-expanded', 'false')
    await expect(dayPanel.locator('.day-panel__date')).toBeVisible()
    await expect(dayPanel.locator('.day-panel__toggle, .day-panel__stats')).toHaveCount(0)
    await expect(holidays.locator('.side-card__body')).toBeHidden()

    const holidaysBox = await holidaysToggle.boundingBox()
    const eventsBox = await eventsToggle.boundingBox()
    expect(holidaysBox && eventsBox).toBeTruthy()
    expect(Math.abs(holidaysBox!.height - eventsBox!.height)).toBeLessThan(1)

    await holidaysToggle.focus()
    await page.keyboard.press('Enter')
    await expect(holidaysToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(holidays.locator('.side-card__body')).toBeVisible()
  })

  test('праздники раскрываются плашками с датой, диапазоны склеены', async ({ page }) => {
    await mockHolidayYears(page, 'january-preview')
    await openDemoCalendar(page)

    const holidaysCard = page.locator('.side-card').first()
    const toggle = holidaysCard.locator('.side-card__toggle')
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const month = page.locator('.calendar__month')
    const nextMonth = page.getByRole('button', { name: 'Следующий месяц', exact: true })
    for (let step = 0; step < 12; step += 1) {
      if ((await month.textContent())?.includes('Декабрь')) break
      await nextMonth.click()
    }
    await expect(month).toHaveText(/Декабрь/)
    const decemberYear = Number((await month.textContent())?.match(/\d{4}/)?.[0])
    expect(Number.isInteger(decemberYear)).toBe(true)
    const previewYear = decemberYear + 1
    const weekdays = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']
    const previewWeekday = weekdays[new Date(Date.UTC(previewYear, 0, 1)).getUTCDay()]
    await expect(holidaysCard.locator('.side-card__title')).toHaveText(`Праздники января ${previewYear}`)
    const rows = holidaysCard.locator('.holiday-row')
    await expect(
      holidaysCard.locator(
        '.holiday-upcoming, .holiday-source, .holiday-country, .holiday-country__hint'
      )
    ).toHaveCount(0)
    await expect(rows.first().locator('.holiday-row__title')).toHaveText('Новый год')
    await expect(rows.first().locator('.holiday-row__meta')).toHaveText(`января, ${previewWeekday}`)

    await nextMonth.click()
    await expect(month).toHaveText(`Январь ${previewYear}`)
    await expect(holidaysCard.locator('.side-card__title')).toHaveText('Праздники')

    await expect(rows).toHaveCount(2)
    await expect(rows.nth(0).locator('.holiday-row__title')).toHaveText('Новый год')
    await expect(rows.nth(1).locator('.holiday-row__title')).toHaveText('Новогодние каникулы')
    await expect(rows.nth(1).locator('.holiday-row__day')).toHaveText('2–8')
    await expect(rows.nth(1).locator('.holiday-row__meta')).toHaveText(/января, 7 дней/)

    const displayedYear = (await month.textContent())?.match(/\d{4}/)?.[0] ?? ''
    expect(displayedYear).not.toBe('')
    const year = Number(displayedYear)
    expect(year).toBe(previewYear)
    const weekday = weekdays[new Date(Date.UTC(year, 0, 1)).getUTCDay()] ?? ''
    await expect(rows.nth(0).locator('.holiday-row__meta')).toHaveText(`января, ${weekday}`)

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(1)
  })

  test('задачу можно раскрыть и удалить из панели дня', async ({ page }) => {
    await openDemoCalendar(page)

    await page.locator('.day-panel').getByRole('button', { name: 'Добавить задачу' }).click()
    await page.locator('#task-title').fill('Календарная задача')
    await page.locator('[data-tour="task-save"]').click()

    await page.locator('.day-panel').getByRole('button', { name: 'Задачи', exact: true }).click()
    const task = page.locator('.task-entry').filter({ hasText: 'Календарная задача' })
    await expect(task).toBeVisible()

    const detailsToggle = task.locator('.calendar-item-card__toggle')
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'false')
    await detailsToggle.click()
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(task.locator('.calendar-item-card__details')).toContainText('Удалить задачу')

    await task.getByRole('button', { name: 'Удалить задачу' }).click()
    const confirmDialog = page.getByRole('alertdialog', { name: 'Подтверждение' })
    await expect(confirmDialog).toContainText('Удалить задачу «Календарная задача»?')
    await confirmDialog.getByRole('button', { name: 'Удалить', exact: true }).click()
    await expect(task).toHaveCount(0)
  })

  test('событие можно раскрыть и удалить из списка выбранного дня', async ({ page }) => {
    await openDemoCalendar(page)

    const eventsCard = page.locator('.day-panel').getByRole('region', { name: 'События' })
    const eventsToggle = eventsCard.getByRole('button', { name: 'События', exact: true })
    await expect(eventsToggle).toHaveAttribute('aria-expanded', 'false')
    await eventsCard.getByRole('button', { name: 'Добавить событие' }).click()
    const eventDialog = page.getByRole('dialog', { name: 'Новое событие' })
    await eventDialog.getByLabel('Название').fill('Планирование календаря')
    await eventDialog.getByRole('button', { name: 'Сохранить', exact: true }).click()

    await expect(eventsToggle).toHaveAttribute('aria-expanded', 'true')
    const event = eventsCard.locator('.calendar-item-card').filter({ hasText: 'Планирование календаря' })
    await expect(event).toBeVisible()
    const detailsToggle = event.locator('.calendar-item-card__toggle')
    await detailsToggle.click()
    await expect(detailsToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(event.locator('.calendar-item-card__details')).toContainText('Удалить событие')

    await event.getByRole('button', { name: 'Удалить событие' }).click()
    const confirmDialog = page.getByRole('alertdialog', { name: 'Подтверждение' })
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

  test('личная повестка разделяет задачи и события и не меняет контекст доски', async ({ page }) => {
    await openDemoCalendar(page)
    await expect(page.locator('.calendar__scope, .task-boards, .day-panel__stats')).toHaveCount(0)
    const panel = page.locator('.day-panel')
    const tasks = panel.getByRole('region', { name: 'Задачи' })
    const events = panel.getByRole('region', { name: 'События' })
    await expect(tasks.getByRole('button', { name: 'Добавить задачу' })).toBeVisible()
    await expect(tasks.getByRole('button', { name: 'Добавить событие' })).toHaveCount(0)
    await expect(events.getByRole('button', { name: 'Добавить событие' })).toBeVisible()

    await expect(tasks.getByRole('button', { name: 'Задачи', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await expect(events.getByRole('button', { name: 'События', exact: true })).toHaveAttribute('aria-expanded', 'false')
    await panel.getByRole('button', { name: 'Привычки', exact: true }).click()
    await events.getByRole('button', { name: 'События', exact: true }).click()
    const habit = panel.locator('.habit-row').first()
    await expect(habit).toBeVisible()
    const box = await habit.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(44)

    await events.getByRole('button', { name: 'Добавить событие' }).click()
    const dialog = page.getByRole('dialog', { name: 'Новое событие' })
    await dialog.getByLabel('Название').fill('Личное событие')
    await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await events.getByRole('button', { name: 'Изменить событие «Личное событие»' }).click()
    const editor = page.getByRole('dialog', { name: 'Изменить событие' })
    await editor.getByLabel('Название').fill('Переговоры')
    await editor.getByRole('button', { name: 'Сохранить', exact: true }).click()
    await expect(events.getByRole('button', { name: 'Изменить событие «Переговоры»' })).toBeVisible()
    await expect(events.getByText('Личное событие')).toHaveCount(0)
    await expect(tasks.getByText('Переговоры')).toHaveCount(0)
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  })
})
