import { expect, test } from '@playwright/test'

const scenes = [
  { name: 'hero', selector: '#top' },
  { name: 'flow', selector: '#flow' },
  { name: 'rule', selector: '#rule' },
  { name: 'showcase', selector: '#showcase' },
  { name: 'collab', selector: '#collab' },
  { name: 'cross-device', selector: '#cross-device' },
]

test.describe('визуальный эталон онбординга', () => {
    for (const scene of scenes) {
    test(`сцена ${scene.name}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await page.waitForSelector('h1')

      await page.addStyleTag({
        content:
          '*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }',
      })

      const target = page.locator(scene.selector)
      await target.scrollIntoViewIfNeeded()

      await page.evaluate(async () => {
        await document.fonts.ready
        window.scrollTo({ top: window.scrollY, behavior: 'auto' })
      })
      await page.evaluate(() => {
        document.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((image) => {
          image.loading = 'eager'
        })
      })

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
        maxDiffPixelRatio: 0.06,
        animations: 'disabled',
        caret: 'hide',
      })
    })
  }
})
