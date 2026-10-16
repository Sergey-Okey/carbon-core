import { expect, test } from '@playwright/test'


const scenes = [
  { name: 'hero', selector: '#scene-hero' },
  { name: 'board', selector: '#scene-board' },
  { name: 'tasks', selector: '#scene-tasks' },
  { name: 'agent', selector: '#scene-agent' },
  { name: 'showcase', selector: '#scene-showcase' },
  { name: 'final', selector: '#scene-final' },
]

test.describe('визуальный эталон онбординга', () => {
  for (const scene of scenes) {
    test(`сцена ${scene.name}`, async ({ page }) => {
      
      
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
