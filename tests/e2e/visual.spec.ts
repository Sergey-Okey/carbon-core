import { expect, test } from '@playwright/test'

/**
 * Визуальная регрессия вёрстки: эталонные снимки по трём ширинам.
 *
 * Первый прогон создаёт эталоны, дальше тест ловит «поехало после правки»:
 *   npx playwright test tests/e2e/visual.spec.ts --update-snapshots
 *   npm run test:visual
 *
 * Анимации отключены, иначе снимок дрожит из-за орбиты и курсоров.
 */
const scenes = [
  { name: 'hero', selector: '#scene-hero' },
  { name: 'board', selector: '#scene-board' },
  { name: 'tasks', selector: '#scene-tasks' },
  { name: 'analytics', selector: '#scene-analytics' },
  { name: 'focus', selector: '#scene-focus' },
]

test.describe('визуальный эталон онбординга', () => {
  for (const scene of scenes) {
    test(`сцена ${scene.name}`, async ({ page }) => {
      // Страница сама гасит орбиту и курсоры по prefers-reduced-motion,
      // иначе кадр никогда не «устоится» и снимок падает по таймауту.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/onboarding')
      await page.waitForSelector('h1')

      const target = page.locator(scene.selector)
      await target.scrollIntoViewIfNeeded()
      await page.addStyleTag({
        content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
      })
      await page.waitForTimeout(500)

      await expect(target).toHaveScreenshot(`${scene.name}.png`, {
        animations: 'disabled',
        caret: 'hide',
      })
    })
  }
})
