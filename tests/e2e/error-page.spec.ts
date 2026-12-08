import { expect, test } from '@playwright/test'

test('страница ошибки центрирует код и текст и показывает нижнее свечение', async ({ page }) => {
  await page.goto('/errordocs/404')

  const code = page.locator('.error-code')

  await expect(code).toHaveText('404')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  const presentation = await page.evaluate(() => {
    const contentElement = document.querySelector<HTMLElement>('.error-center')
    const codeElement = document.querySelector<HTMLElement>('.error-code')
    const glowElement = document.querySelector<HTMLElement>('.error-page__glow')
    if (!contentElement || !codeElement || !glowElement) return null

    const contentBox = contentElement.getBoundingClientRect()
    const glowStyle = getComputedStyle(glowElement)
    return {
      contentCenter: contentBox.left + contentBox.width / 2,
      viewportCenter: window.innerWidth / 2,
      textAlign: getComputedStyle(contentElement).textAlign,
      codeSize: Number.parseFloat(getComputedStyle(codeElement).fontSize),
      background: glowStyle.backgroundImage,
      mask: glowStyle.maskImage || glowStyle.webkitMaskImage,
    }
  })

  expect(presentation).not.toBeNull()
  expect(Math.abs(presentation!.contentCenter - presentation!.viewportCenter)).toBeLessThan(2)
  expect(presentation!.textAlign).toBe('center')
  expect(presentation!.codeSize).toBeGreaterThan(100)
  expect(presentation!.background).toContain('radial-gradient')
  expect(presentation!.mask).toContain('linear-gradient')
})
