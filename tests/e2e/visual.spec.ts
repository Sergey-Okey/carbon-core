import { expect, test } from '@playwright/test'

// Якоря — реальные id секций лендинга (pages/onboarding.vue).
const scenes = [
  { name: 'hero', selector: '#top' },
  { name: 'flow', selector: '#flow' },
  { name: 'rule', selector: '#rule' },
  { name: 'showcase', selector: '#showcase' },
  { name: 'collab', selector: '#collab' },
  { name: 'handoff', selector: '#handoff' },
]

test.describe('визуальный эталон онбординга', () => {
  // Лендинг скроллится через Lenis + GSAP-пин: соседние кадры отличаются на 2–4 %
  // даже при погашенном движении. Допуск 6 % ловит сломанную вёрстку и смену контента,
  // но не дрожание параллакса.
    for (const scene of scenes) {
    test(`сцена ${scene.name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/onboarding')
      await page.waitForSelector('h1')

      // Гасим движение до замера: лендинг на Lenis + GSAP, без этого кадр плавает.
      await page.addStyleTag({
        content:
          '*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }',
      })

      const target = page.locator(scene.selector)
      await target.scrollIntoViewIfNeeded()

      // Ждём шрифты и все картинки: ленивые изображения давали до 23 % расхождения.
      // networkidle здесь не годится: на мобильном страница не перестаёт грузить и тест виснет.
      await page.evaluate(async () => {
        await document.fonts.ready
        window.scrollTo({ top: window.scrollY, behavior: 'auto' })
      })
      // Ленивые картинки в кадре грузятся не всегда: в одном прогоне мокап есть, в другом — нет.
      // Поэтому в тесте переводим их в eager и дожидаемся загрузки.
      await page.evaluate(() => {
        document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((image) => {
          image.loading = 'eager'
        })
      })

      // Ждём картинки внутри сцены (ленивые вне экрана не трогаем — иначе ожидание висит).
      await page
        .waitForFunction(
          (selector) =>
            Array.from(document.querySelectorAll<HTMLImageElement>(`${selector} img`)).every(
              (image) => image.complete,
            ),
          scene.selector,
          { timeout: 15_000 },
        )
        .catch(() => undefined)
      await page.waitForTimeout(700)

      await expect(target).toHaveScreenshot(`${scene.name}.png`, {
        // Допуск: лендинг на Lenis + GSAP-пине даёт 2–5 % дрожания даже при погашенном движении.
        maxDiffPixelRatio: 0.06,
        animations: 'disabled',
        caret: 'hide',
      })
    })
  }
})
