import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function readOnboardingSeen(page: Page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('carbon-onboarding')
    if (!raw) return false
    try {
      return Boolean(JSON.parse(raw).hasSeenOnboarding)
    } catch {
      return false
    }
  })
}

async function overflowX(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  )
}

// Готовность раскладки лендинга — условие, а не время. Стартовый экран держит
// вьюпорт до гидратации; в том же onMounted ScrollTrigger создаёт pin-спейсеры.
// На загруженной машине между `load` и пином проходят секунды, поэтому замер,
// сделанный сразу после `goto`, попадает в документ без спейсеров: следующий
// refresh вырастает на высоту пина, scroll anchoring уводит scrollY, и секция
// уезжает из вьюпорта.
async function waitForDocumentLayout(
  page: Page,
  options: { pinned?: boolean } = {}
): Promise<void> {
  const { pinned = true } = options

  await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })

  if (pinned) {
    // Пин #flow на тестовых ширинах включается в той же ветке matchMedia, что и
    // пин #rule. Класс pin-spacer — наблюдаемый признак, что спейсер уже в DOM.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const flow = document.querySelector('.flow')
            return flow?.parentElement?.classList.contains('pin-spacer') ?? false
          }),
        { timeout: 30_000 }
      )
      .toBe(true)
  }

  // Последний refresh приходит от шрифтов и картинок. Два одинаковых замера
  // scrollHeight через два rAF и паузу означают, что высота документа встала.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const height = () => document.documentElement.scrollHeight
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          )
          const first = height()
          await new Promise((resolve) => setTimeout(resolve, 300))
          return Math.abs(height() - first)
        }),
      { timeout: 15_000, intervals: [300] }
    )
    .toBeLessThanOrEqual(1)
}

// Скролл внутри пина догоняет scrub-таймлайн не мгновенно. Ждём, пока позиции
// шевронов совпадут в двух замерах подряд: это конец анимации, а не «прошло N мс».
async function waitForChevronLayout(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const tops = () =>
            [...document.querySelectorAll('.fnode__chev')].map((button) =>
              Math.round(button.getBoundingClientRect().top)
            )
          const first = tops()
          await new Promise((resolve) => setTimeout(resolve, 300))
          const second = tops()
          return (
            first.length >= 4 &&
            first.length === second.length &&
            first.every((top, index) => top === second[index])
          )
        }),
      { timeout: 5000, intervals: [150, 250, 350] }
    )
    .toBe(true)
}

const BASE_URL = process.env.COF_E2E_BASE_URL || 'http://127.0.0.1:3005'

// Холодный старт dev-сервера: первый GET компилирует маршрут и иногда рвёт
// документ net::ERR_ABORTED. Один пинг на процесс ждёт 200, а goto повторяется
// только на сетевой ошибке документа. HTTP-ошибки и падения продукта не
// ретраятся — иначе гейт маскировал бы реальные поломки.
let serverReady: Promise<void> | null = null

async function waitForServer() {
  const deadline = Date.now() + 60_000
  let lastError = 'нет ответа'
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE_URL}/onboarding`)
      if (response.ok) {
        await response.arrayBuffer()
        return
      }
      lastError = `HTTP ${response.status}`
    } catch (error) {
      lastError = String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`dev-сервер не отдал 200 на /onboarding за 60 с: ${lastError}`)
}

async function ensureServerReady() {
  if (!serverReady) {
    serverReady = waitForServer().catch((error) => {
      serverReady = null
      throw error
    })
  }
  return serverReady
}

const DOCUMENT_NETWORK_ERROR =
  /net::ERR_(ABORTED|CONNECTION_REFUSED|CONNECTION_RESET|EMPTY_RESPONSE|SOCKET_NOT_CONNECTED)/

async function gotoOnboarding(page: Page, options?: Parameters<Page['goto']>[1]) {
  await ensureServerReady()
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await page.goto('/onboarding', options)
    } catch (error) {
      if (attempt >= 2 || !DOCUMENT_NETWORK_ERROR.test(String(error))) throw error
      await page.waitForTimeout(500)
    }
  }
}

async function openLogin(page: Page) {
  // Мобильные правила (@media max-width:767px) применяются к шапке не раньше
  // гидратации: до неё .nav__login ещё виден, после — display:none, и клик по
  // уже выбранному узлу висит до таймаута. Стартовый экран снимается только
  // после гидратации — ждём это условие, а не фиксированную паузу.
  await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })

  // «Войти» в шапке виден выше мобильного порога, бургер — только на ≤767.
  // Ориентируемся на фактическую видимость, а не на ширину: helper не
  // разойдётся с CSS, если порог сдвинут.
  const directLogin = page.locator('.nav__login')
  if (await directLogin.isVisible()) return directLogin

  await page.getByRole('button', { name: 'Открыть меню' }).click()
  const panelLogin = page.locator('#landing-menu').getByRole('button', { name: 'Войти' })
  await expect(panelLogin).toBeVisible()
  return panelLogin
}

test.describe('лендинг онбординга', () => {
  test('открывается отдельно от оболочки приложения', async ({ page }) => {
    await gotoOnboarding(page)

    await expect(page).toHaveURL(/\/onboarding$/)
    await expect(page.locator('.landing')).toBeVisible()
    await expect(page.locator('.auth-layout')).toHaveCount(0)
    await expect(page.locator('.layout')).toHaveCount(0)
    await expect(page.locator('html')).toHaveClass(/is-onboarding/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /От цели\s*до плана на доске/
    )
    await expect(page.locator('.hero__lead')).toBeVisible()
    await expect(
      page.locator('.hero__actions').getByRole('button', { name: 'Попробовать демо' })
    ).toBeVisible()

    // Sticky-навигации нужен visible overflow у #__nuxt.
    const overflow = await page
      .locator('#__nuxt')
      .evaluate((element) => getComputedStyle(element).overflowX)
    expect(overflow).toBe('visible')
  })

  test('переключается светлая и тёмная тема', async ({ page }) => {
    await gotoOnboarding(page)

    await page.getByRole('button', { name: 'Переключить на светлую тему' }).click()
    await expect(page.locator('html')).toHaveClass(/light-theme/)
    await expect(
      page.getByRole('button', { name: 'Переключить на тёмную тему' })
    ).toBeVisible()
  })

  test('вход запоминает просмотр и не возвращает на онбординг', async ({ page }) => {
    await gotoOnboarding(page)

    const login = await openLogin(page)
    await login.click()

    await expect(page).toHaveURL(/\/auth$/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('создание аккаунта запоминает просмотр', async ({ page }) => {
    await gotoOnboarding(page)

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Создать аккаунт' })
      .click()

    await expect(page).toHaveURL(/\/register$/)
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('демо запускается с лендинга', async ({ page }) => {
    await gotoOnboarding(page)

    await page
      .locator('.hero__actions')
      .getByRole('button', { name: 'Попробовать демо' })
      .click()

    await expect(page).toHaveURL(/\/$/, { timeout: 60_000 })
    await expect(page.locator('.layout')).toBeVisible({ timeout: 60_000 })
    await expect
      .poll(() =>
        page.evaluate(
          () => JSON.parse(localStorage.getItem('carbon-access') || '{}').mode
        )
      )
      .toBe('demo')
    await expect.poll(() => readOnboardingSeen(page)).toBe(true)
  })

  test('нет грубых нарушений доступности', async ({ page }) => {
    await gotoOnboarding(page)

    // Узлы, которые падали по контрасту в прошлом прогоне: копирайт футера.
    // Проверяем видимость до axe, иначе «нет нарушений» могло бы означать
    // «нарушения нечего было проверять».
    const contrastTargets = [page.locator('.footer__copy')]
    for (const target of contrastTargets) await expect(target).toBeVisible()

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()

    const blocking = results.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )

    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) =>
            `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y'
    ).toEqual([])

    // Явный контрастный гейт: новое падение color-contrast обязано быть видно
    // отдельно от общей сводки.
    const contrast = results.violations
      .filter((violation) => violation.id === 'color-contrast')
      .flatMap((violation) =>
        violation.nodes.map(
          (node) => `${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      )
    expect(contrast, 'контрастные падения').toEqual([])
  })

  test('страница не разъезжается по горизонтали', async ({ page }) => {
    await gotoOnboarding(page)
    await expect(page.locator('.landing')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})

test.describe('мобильная раскладка', () => {
  test('на 390 нет горизонтального скролла на всём пути, включая пины', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await expect(page.locator('.landing')).toBeVisible()
    // Pin-спейсеры появляются после инициализации ScrollTrigger: без ожидания
    // высота документа меньше финальной и низ страницы (футер, хвост пина)
    // выпадает из обхода.
    await waitForDocumentLayout(page)

    // Декоративные выносы (rail ::before, въезд карточек) шире вьюпорта,
    // поэтому их режет clip на html/body. Проверяем и сам clip: без него
    // замер scrollWidth был бы зелёным только на коротком участке.
    const overflowCss = await page.evaluate(() => ({
      html: getComputedStyle(document.documentElement).overflowX,
      body: getComputedStyle(document.body).overflowX,
    }))
    expect(['clip', 'hidden']).toContain(overflowCss.html)
    expect(['clip', 'hidden']).toContain(overflowCss.body)

    const pageHeight = await page.evaluate(
      () => document.documentElement.scrollHeight
    )
    for (let y = 0; y <= pageHeight; y += 400) {
      await page.evaluate((top) => window.scrollTo(0, top), y)
      await page.waitForTimeout(120)
      const state = await page.evaluate(() => {
        // Принудительный жест вправо: clip обязан оставить scrollX нулевым.
        window.scrollTo(400, window.scrollY)
        return {
          overflow:
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
          scrollX: window.scrollX,
        }
      })
      expect(state.overflow, `переполнение html на ${y}px`).toBeLessThanOrEqual(1)
      expect(state.scrollX, `горизонтальный скролл на ${y}px`).toBe(0)
    }
  })

  test('меню: две кнопки от 44px, панель прижата к шапке, Esc возвращает фокус', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    // Стартовый экран перехватывает указатель; пины появляются после
    // инициализации ScrollTrigger и сдвигают документ.
    await waitForDocumentLayout(page)

    const burger = page.locator('.nav__burger')
    await burger.click()
    await expect(burger).toHaveAttribute('aria-expanded', 'true')
    await expect(burger).toHaveAccessibleName('Закрыть меню')

    const panel = page.locator('#landing-menu')
    await expect(panel).toBeVisible()
    // Панель продолжает шапку без щели.
    const flush = await page.evaluate(() => {
      const nav = document.querySelector('.nav')!.getBoundingClientRect()
      const menu = document.getElementById('landing-menu')!.getBoundingClientRect()
      return { navBottom: nav.bottom, panelTop: menu.top, w: menu.width }
    })
    expect(Math.abs(flush.panelTop - flush.navBottom)).toBeLessThanOrEqual(1)

    // Состав панели — вход и демо. Ссылок на разделы в шапке нет: навигация по
    // лендингу живёт в самой странице, шапка остаётся парой действий.
    const buttons = panel.locator('.app-button')
    await expect(buttons).toHaveCount(2)
    await expect(buttons).toHaveText(['Войти', 'Попробовать демо'])
    await expect(panel.getByRole('link')).toHaveCount(0)
    for (let index = 0; index < 2; index += 1) {
      const box = await buttons.nth(index).boundingBox()
      expect(box, `кнопка ${index} не отрисована`).not.toBeNull()
      expect(box!.height, `высота кнопки ${index}`).toBeGreaterThanOrEqual(44)
    }

    // Открытая панель — часть страницы: axe обязан пройти и в этом состоянии.
    const axe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    const blocking = axe.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )
    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y с открытым меню'
    ).toEqual([])

    // Esc закрывает панель и оставляет фокус на кнопке, которая её открыла:
    // панель размонтируется, и без переноса фокус падал бы в body.
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(burger).toHaveAttribute('aria-expanded', 'false')
    await expect(burger).toBeFocused()
    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })

  test('бренд из середины пина #flow возвращает наверх, а не оставляет в пине', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })
    // На 390×844 высота вьюпорта проходит порог пина #flow (min-height: 520),
    // и до инициализации ScrollTrigger spacer ещё не создан.
    await waitForDocumentLayout(page)

    const pin = await page.evaluate(() => {
      const section = document.getElementById('flow')
      const spacer = section?.parentElement
      if (!section || !spacer) return null
      const spacerRect = spacer.getBoundingClientRect()
      const sectionRect = section.getBoundingClientRect()
      return {
        spacerClass: spacer.className,
        start: spacerRect.top + window.scrollY,
        spacerHeight: spacerRect.height,
        sectionHeight: sectionRect.height,
      }
    })
    expect(pin, '#flow с pin-spacer не найден').not.toBeNull()
    expect(pin!.spacerClass).toContain('pin-spacer')
    // Дистанция пина — 90% вьюпорта: spacer выше секции ровно на неё.
    const pinDistance = pin!.spacerHeight - pin!.sectionHeight
    expect(pinDistance).toBeGreaterThan(500)

    // Середина пина: секция уже position: fixed, её rect.top = 0. Именно здесь
    // старая формула `lenis.scrollTo(target)` оставалась в пине, потому что
    // абсолютная цель считалась от текущего скролла и нулевого rect.
    await page.evaluate((y) => window.scrollTo(0, y), pin!.start + pinDistance / 2)
    await page.waitForTimeout(1000)
    const inPin = await page.evaluate(() => window.scrollY)
    expect(inPin).toBeGreaterThan(pin!.start + 100)
    expect(inPin).toBeLessThan(pin!.start + pinDistance - 100)

    // Единственный якорь в шапке — бренд наверх. Сценарий тот же, что был у
    // ссылок панели: цель обязана считаться от входа в пин (st.start), а не от
    // смещённого фиксом rect секции, иначе страница остаётся в середине пина.
    await page.locator('.nav__brand').click()

    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 6000 })
      .toBe(0)

    const after = await page.evaluate(() => {
      const section = document.getElementById('flow')!
      const spacer = section.parentElement!
      return {
        scrollY: window.scrollY,
        heroTop: Math.round(document.getElementById('top')!.getBoundingClientRect().top),
        pinStart: spacer.getBoundingClientRect().top + window.scrollY,
      }
    })
    // Выход из пина: вход в #flow снова ниже вьюпорта, герой стоит вверху.
    expect(after.scrollY).toBeLessThan(after.pinStart)
    expect(after.heroTop).toBeGreaterThanOrEqual(0)
  })

  test('холодная загрузка #handoff: рамки не схлопываются, docH не прыгает', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')

    // Держим запросы картинок до замера: именно в этом состоянии рамки были
    // 0×0 (auto-ширина figure + циклический процент у .device). Отпускаем их
    // после замера и требуем, чтобы высота документа не изменилась.
    let releaseImages!: () => void
    const imagesGate = new Promise<void>((resolve) => {
      releaseImages = () => resolve()
    })
    const held: string[] = []
    await page.route('**/images/onboarding/**', async (route) => {
      held.push(new URL(route.request().url()).pathname)
      await imagesGate
      await route.continue()
    })

    await gotoOnboarding(page, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.landing')).toBeVisible()
    await expect(page.locator('.launch-screen')).toHaveCount(0, { timeout: 30_000 })
    await waitForDocumentLayout(page)

    const handoffY = await page.evaluate(() => {
      const section = document.getElementById('handoff')!
      return section.getBoundingClientRect().top + window.scrollY - 40
    })
    await page.evaluate((y) => window.scrollTo(0, y), handoffY)
    await page.waitForTimeout(900)

    const measure = () =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector)
          if (!element) return null
          const rect = element.getBoundingClientRect()
          return { width: rect.width, height: rect.height }
        }
        return {
          docH: document.documentElement.scrollHeight,
          desk: box('.handoff__frame--desk'),
          phone: box('.handoff__frame--phone'),
          macbook: box('.device--macbook'),
          iphone: box('.device--iphone'),
          images: [...document.querySelectorAll<HTMLImageElement>('.handoff img')].map(
            (image) => ({ complete: image.complete, naturalWidth: image.naturalWidth })
          ),
        }
      })

    const cold = await measure()
    expect(held.some((path) => path.includes('/images/onboarding/'))).toBe(true)
    expect(cold.images).toHaveLength(4)
    expect(
      cold.images.every((image) => !image.complete && image.naturalWidth === 0),
      'картинки #handoff должны быть ещё не загружены'
    ).toBe(true)
    expect(cold.desk, 'рамка ноутбука отсутствует').not.toBeNull()
    expect(cold.phone, 'рамка телефона отсутствует').not.toBeNull()
    expect(cold.desk!.width).toBeGreaterThan(300)
    expect(cold.desk!.height).toBeGreaterThan(100)
    expect(cold.phone!.width).toBeGreaterThanOrEqual(280)
    expect(cold.phone!.height).toBeGreaterThan(300)
    // .device получает ширину рамки, а не схлопывается в ноль.
    expect(cold.macbook!.width).toBeCloseTo(cold.desk!.width, 1)
    expect(cold.iphone!.width).toBeCloseTo(cold.phone!.width, 1)

    releaseImages()
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll<HTMLImageElement>('.handoff img')].every(
          (image) => image.complete
        ),
      null,
      { timeout: 30_000 }
    )
    // ScrollTrigger.refresh() после Promise.all(images) пересчитывает пины.
    await page.waitForTimeout(1200)
    const warm = await measure()
    expect(warm.images.every((image) => image.naturalWidth > 0)).toBe(true)
    expect(
      Math.abs(warm.docH - cold.docH),
      `docH: холод ${cold.docH} → тепло ${warm.docH}`
    ).toBeLessThanOrEqual(2)

    // Сама секция — часть a11y-гейта: меню проверяется отдельным тестом,
    // #handoff — здесь, уже с загруженными изображениями.
    const axe = await new AxeBuilder({ page })
      .include('#handoff')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    const blocking = axe.violations.filter(
      (violation) => violation.impact === 'critical' || violation.impact === 'serious'
    )
    expect(
      blocking.flatMap((violation) =>
        violation.nodes.map(
          (node) => `${violation.id}: ${node.target.join(', ')} ${node.failureSummary || ''}`
        )
      ),
      'грубые нарушения a11y в #handoff'
    ).toEqual([])
  })

  test('шеврон этапа: зона касания 44×44 и не перекрывает заголовок', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    // ScrollTrigger добавляет pin-спейсеры после инициализации и сдвигает
    // документ примерно на высоту пина. Замер до этого уводил бы скролл мимо
    // секции: спейсер появлялся позже, scroll anchoring поднимал scrollY, и
    // шевроны оказывались выше вьюпорта.
    await waitForDocumentLayout(page)
    const flowTop = await page
      .locator('.flow')
      .evaluate((element) => element.getBoundingClientRect().top + window.scrollY)
    // Пин «потока» идёт до +90% вьюпорта; у конца все карточки уже въехали.
    const pinEnd = flowTop + Math.round((viewport?.height ?? 844) * 0.86)
    await page.evaluate((top) => window.scrollTo(0, top), pinEnd)
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 3000 })
      .toBe(Math.round(pinEnd))
    await waitForChevronLayout(page)

    const metrics = await page.$$eval('.fnode__chev', (buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        const before = getComputedStyle(button, '::before')
        const title = button
          .closest('.fnode__title-row')
          ?.querySelector('.fnode__title')
        const titleRect = title?.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        let hits = 0
        for (const dx of [-21, 0, 21]) {
          for (const dy of [-21, 0, 21]) {
            const hit = document.elementFromPoint(cx + dx, cy + dy)
            if (hit === button || button.contains(hit)) hits += 1
          }
        }
        return {
          hits,
          beforeWidth: Number.parseFloat(before.width),
          beforeHeight: Number.parseFloat(before.height),
          inViewport: rect.top >= 0 && rect.bottom <= window.innerHeight,
          titleGap: titleRect ? rect.left - titleRect.right : null,
        }
      })
    )

    expect(metrics.length).toBeGreaterThanOrEqual(4)
    for (const [index, metric] of metrics.entries()) {
      expect(metric.inViewport, `шеврон ${index} вне вьюпорта`).toBe(true)
      expect(metric.beforeWidth, `ширина зоны ${index}`).toBeGreaterThanOrEqual(44)
      expect(metric.beforeHeight, `высота зоны ${index}`).toBeGreaterThanOrEqual(44)
      expect(metric.hits, `elementFromPoint ${index}`).toBe(9)
      expect(metric.titleGap, `зазор до заголовка ${index}`).toBeGreaterThanOrEqual(11.5)
    }

    // Угол расширенной зоны (вне видимых 20×20) обязан открывать описание.
    const first = page.locator('.fnode__chev').first()
    const box = await first.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click(box!.x - 8, box!.y - 8)
    await expect(first).toHaveAttribute('aria-expanded', 'true')
  })

  test('ссылки мобильного футера не ниже 44px и не наезжают на копирайт', async ({
    page,
    viewport,
  }) => {
    test.skip((viewport?.width ?? 0) > 767, 'мобильный сценарий')
    await gotoOnboarding(page)
    await page.locator('.footer').scrollIntoViewIfNeeded()
    await page.waitForTimeout(600)

    const links = page.locator('.footer__nav a')
    const count = await links.count()
    expect(count).toBeGreaterThanOrEqual(3)
    for (let index = 0; index < count; index += 1) {
      const box = await links.nth(index).boundingBox()
      expect(box, `ссылка ${index} не отрисована`).not.toBeNull()
      expect(box!.height, `высота ссылки ${index}`).toBeGreaterThanOrEqual(44)
    }

    const geometry = await page.evaluate(() => {
      const nav = document.querySelector('.footer__nav')!.getBoundingClientRect()
      const copy = document.querySelector('.footer__copy')!.getBoundingClientRect()
      return {
        navBottom: nav.bottom,
        copyTop: copy.top,
        copyLeft: copy.left,
        footerLeft: document
          .querySelector('.footer__inner')!
          .getBoundingClientRect().left,
      }
    })
    expect(geometry.copyTop).toBeGreaterThanOrEqual(geometry.navBottom - 1)
    expect(geometry.copyLeft - geometry.footerLeft).toBeLessThanOrEqual(2)
  })
})

test.describe('сцена #collab на планшете', () => {
  // Регресс на гонку регистрации: onNuxtReady ставил колбэк на
  // requestIdleCallback, который на планшетной fallback-ветке не доживал до
  // исполнения — ScrollTrigger не создавался и доска стояла мёртвой на
  // 768–900px. Замер transform в динамике ловит именно это: без регистрации
  // сигнатуры не меняются вообще.
  test('доска коллаборации играет в окне скролл-триггера', async ({ page, viewport }) => {
    const width = viewport?.width ?? 0
    const height = viewport?.height ?? 0
    test.skip(width < 768 || width > 900, 'планшетный сценарий')

    await gotoOnboarding(page)
    await waitForDocumentLayout(page, { pinned: false })

    const geom = await page.evaluate(() => {
      const board = document.querySelector('.collab-board')!.getBoundingClientRect()
      return {
        boardDocTop: Math.round(board.top + window.scrollY),
        boardHeight: Math.round(board.height),
        vh: window.innerHeight,
        docHeight: document.documentElement.scrollHeight,
      }
    })
    // Экран «двигается» между start 'top 85%' и end 'bottom 15%'; цель —
    // середина окна, плюс запас на прогрев твида после входа.
    const target = Math.min(
      geom.docHeight - geom.vh,
      Math.max(
        0,
        geom.boardDocTop - Math.round(geom.vh * 0.85) + Math.round(geom.vh * 0.4)
      )
    )

    // Посадка: pin-спейсеры и появление баннера сдвигают документ, скролл-
    // якорь может вернуть scrollY назад. Переставляемся, пока позиция не
    // сойдётся в двух замерах подряд.
    let placed = false
    for (let attempt = 0; attempt < 5 && !placed; attempt += 1) {
      await page.evaluate((top) => window.scrollTo(0, top), target)
      await page.waitForTimeout(700)
      let stable = 0
      let last = -1
      for (let tick = 0; tick < 4; tick += 1) {
        const current = await page.evaluate(() => Math.round(window.scrollY))
        stable = current === last ? stable + 1 : 0
        last = current
        await page.waitForTimeout(200)
      }
      placed = Math.abs(last - target) <= 3 && stable >= 2
    }
    expect(placed, 'не удалось встать в окно игры сцены').toBe(true)

    const motion = await page.evaluate(
      () =>
        new Promise<{ elements: number; distinct: number; maxTransformMag: number }>(
          (resolve) => {
          const nodes = [
            ...document.querySelectorAll('.collab-board__node, .collab-board__cursor')
          ]
          if (nodes.length === 0) {
            resolve({ elements: 0, distinct: 0, maxTransformMag: 0 })
            return
          }
          const signature = () =>
            nodes
              .map((node) => {
                const transform = getComputedStyle(node).transform
                if (!transform || transform === 'none') return '0,0'
                const matrix = new DOMMatrix(transform)
                return `${Math.round(matrix.e)},${Math.round(matrix.f)}`
              })
              .join('|')
          const seen = new Set([signature()])
          let maxTransformMag = 0
          const deadline = performance.now() + 6000
          const tick = () => {
            const current = signature()
            seen.add(current)
            for (const part of current.split('|')) {
              const [x, y] = part.split(',').map(Number)
              maxTransformMag = Math.max(maxTransformMag, Math.abs(x), Math.abs(y))
            }
            if (performance.now() < deadline) {
              setTimeout(tick, 200)
              return
            }
            resolve({
              elements: nodes.length,
              distinct: seen.size,
              maxTransformMag
            })
          }
          tick()
        })
    )

    expect(motion.elements, 'узлов доски в DOM').toBeGreaterThanOrEqual(4)
    expect(motion.distinct, 'сигнатур transform за 6 с').toBeGreaterThanOrEqual(3)
    expect(motion.maxTransformMag, 'амплитуда движения, px').toBeGreaterThanOrEqual(3)
  })
})

test.describe('лендинг без анимаций', () => {
  test.use({ reducedMotion: 'reduce' })

  test('контент остаётся видимым при prefers-reduced-motion', async ({ page }) => {
    await gotoOnboarding(page)

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('.hero__lead')).toHaveCSS('opacity', '1')
    await expect(page.locator('.hero__stage')).toBeVisible()

    expect(await overflowX(page)).toBeLessThanOrEqual(1)
  })
})
