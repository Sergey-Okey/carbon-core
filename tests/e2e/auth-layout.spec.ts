import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'

const screenshotDir = join(process.cwd(), 'docs', 'design', 'shots')
mkdirSync(screenshotDir, { recursive: true })

const authPages = [
  { path: '/auth', name: 'login' },
  { path: '/register', name: 'register' },
]

test.describe('auth layout', () => {
  for (const authPage of authPages) {
    test(`${authPage.name} keeps control heights and spacing hierarchy`, async ({ page }, testInfo) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(() => {
        localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
      })
      await page.goto(authPage.path)
      await expect(page.locator('.launch-screen')).toBeHidden({ timeout: 30_000 })
      await expect(page).toHaveURL(new RegExp(`${authPage.path}$`))

      if (testInfo.project.name !== 'desktop') {
        await expect(page.locator('.auth-mobile-dock__btn--primary')).toHaveText('Регистрация')
        await page.locator('.auth-mobile-dock__btn--primary').click()
      }

      await expect(page.locator('.auth-card__form')).toBeVisible()
      await expect(page.locator('.auth-form')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Демо', exact: true })).toHaveCount(0)
      await expect(
        page.getByRole('heading', { name: 'Создайте аккаунт' })
      ).toBeVisible()

      const measurements = await page.evaluate(() => {
        const getGap = (selector: string) => {
          const element = document.querySelector(selector)
          if (!element) throw new Error(`Missing layout element: ${selector}`)
          return Number.parseFloat(getComputedStyle(element).rowGap)
        }
        const inputs = Array.from(
          document.querySelectorAll<HTMLElement>('.auth-form input.app-input')
        ).filter((input) => input.getClientRects().length > 0)
        if (inputs.length === 0) throw new Error('Missing visible auth inputs')

        const buttonHeights = Array.from(
          document.querySelectorAll<HTMLElement>('.auth-page .app-button, .auth-page button')
        ).map((button) => button.getBoundingClientRect().height)
        const formContainerWidths = [
          '.auth-card',
          '.auth-card__form-slot',
          '.auth-card__form',
          '.auth-card__intro',
          '.auth-card__content',
        ].map((selector) => {
          const element = document.querySelector(selector)
          if (!(element instanceof HTMLElement)) {
            throw new Error(`Missing layout element: ${selector}`)
          }
          return { scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }
        })
        const controlsWithinViewport = Array.from(
          document.querySelectorAll<HTMLElement>(
            '.auth-form input.app-input, .auth-page .app-button, .auth-page button'
          )
        )
          .filter((element) => element.getClientRects().length > 0)
          .every((element) => {
            const bounds = element.getBoundingClientRect()
            return bounds.left >= 0 && bounds.right <= window.innerWidth
          })
        const formSection = document.querySelector('.auth-card__form')
        const footer = document.querySelector('.auth-footer')
        const legalLinks = document.querySelector('.legal-links')
        if (!(formSection instanceof HTMLElement) || !(footer instanceof HTMLElement)) {
          throw new Error('Missing auth footer layout')
        }
        if (!(legalLinks instanceof HTMLElement)) throw new Error('Missing legal links')
        const footerBottomInset =
          formSection.getBoundingClientRect().bottom -
          Number.parseFloat(getComputedStyle(formSection).paddingBottom) -
          footer.getBoundingClientRect().bottom
        const formOverflows = formSection.scrollHeight > formSection.clientHeight + 1
        const forgotPasswordInCta = Boolean(
          document.querySelector('.auth-form__cta--primary .forgot')
        )
        const forgotPasswordInFields = Boolean(
          document.querySelector('.auth-form__fields .forgot')
        )
        const switchModeInSocialOptions = Boolean(
          document.querySelector('.oauth-options .switch-mode')
        )
        const switchModeText =
          document.querySelector('.oauth-options .switch-mode')?.textContent?.trim() ?? ''
        const switchModeInFooter = Boolean(document.querySelector('.auth-footer .switch-mode'))

        return {
          inputHeights: inputs.map((input) => input.getBoundingClientRect().height),
          buttonHeights,
          formContainerWidths,
          controlsWithinViewport,
          fieldGap: getGap('.auth-form__fields'),
          controlGap: getGap('.app-form-field'),
          formSectionGap: getGap('.auth-form'),
          cardSectionGap: getGap('.auth-card__form'),
          introGap: getGap('.auth-card__intro'),
          contentGap: getGap('.auth-card__content'),
          actionsGap: getGap('.auth-form__actions'),
          primaryCtaGap: getGap('.auth-form__cta--primary'),
          oauthGap: getGap('.oauth-section'),
          oauthOptionsGap: getGap('.oauth-options'),
          oauthButtonsGap: getGap('.oauth-actions'),
          footerGap: getGap('.auth-footer'),
          forgotPasswordInCta,
          forgotPasswordInFields,
          switchModeInSocialOptions,
          switchModeText,
          switchModeInFooter,
          hasDemoButton: Array.from(document.querySelectorAll('button')).some(
            (button) => button.textContent?.trim() === 'Демо'
          ),
          footerTextAlign: getComputedStyle(footer).textAlign,
          legalLinksJustify: getComputedStyle(legalLinks).justifyContent,
          footerBottomInset,
          formOverflows,
          hasPhoneInput: Boolean(document.querySelector('#auth-phone')),
          introText: document.querySelector('.form-header p')?.textContent?.trim() ?? '',
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
        }
      })

      expect(measurements.inputHeights.length).toBe(4)
      expect(measurements.inputHeights.every((height) => height === 56)).toBe(true)
      expect(measurements.buttonHeights.length).toBeGreaterThan(0)
      expect(
        measurements.buttonHeights.every((height) =>
          measurements.inputHeights.every((inputHeight) => height === inputHeight)
        )
      ).toBe(true)
      expect(measurements.controlGap).toBe(8)
      expect(measurements.fieldGap).toBe(16)
      expect(measurements.actionsGap).toBe(16)
      expect(measurements.primaryCtaGap).toBe(8)
      expect(measurements.formSectionGap).toBe(24)
      expect(measurements.contentGap).toBe(24)
      expect(measurements.introGap).toBe(authPage.name === 'register' ? 16 : 24)
      expect(measurements.oauthGap).toBe(16)
      expect(measurements.oauthOptionsGap).toBe(8)
      expect(measurements.oauthButtonsGap).toBe(12)
      expect(measurements.footerGap).toBe(16)
      expect(measurements.cardSectionGap).toBe(authPage.name === 'register' ? 24 : 32)
      expect(measurements.forgotPasswordInCta).toBe(false)
      expect(measurements.forgotPasswordInFields).toBe(false)
      expect(measurements.switchModeInSocialOptions).toBe(true)
      expect(measurements.switchModeText).toContain('Войти')
      expect(measurements.switchModeInFooter).toBe(false)
      expect(measurements.hasDemoButton).toBe(false)
      expect(measurements.footerTextAlign).toBe('center')
      expect(measurements.legalLinksJustify).toBe('center')
      expect(measurements.hasPhoneInput).toBe(false)
      expect(measurements.introText).not.toMatch(/телефон/i)
      // На высоком контенте регистрации форма скроллится, и футер ниже видимой
      // области — это ожидаемо. Когда контент помещается, футер обязан стоять внизу.
      if (testInfo.project.name === 'desktop' && !measurements.formOverflows) {
        expect(Math.abs(measurements.footerBottomInset)).toBeLessThan(1)
      }
      expect(measurements.documentWidth).toBeLessThanOrEqual(measurements.viewportWidth)
      expect(
        measurements.formContainerWidths.every(({ scrollWidth, clientWidth }) => scrollWidth <= clientWidth)
      ).toBe(true)
      expect(measurements.controlsWithinViewport).toBe(true)

      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      })
      await page.addStyleTag({
        content: '*, *::before, *::after { cursor: none !important; }',
      })
      await page.screenshot({
        path: join(screenshotDir, `auth-${authPage.name}-${testInfo.project.name}.png`),
        animations: 'disabled',
        caret: 'hide',
        fullPage: true,
      })
    })
  }

  test('switch «Войти» on register opens the login form', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
    })
    await page.goto('/register?mode=register')
    await expect(page.locator('.launch-screen')).toBeHidden({ timeout: 30_000 })

    if (testInfo.project.name !== 'desktop') {
      await page.locator('.auth-mobile-dock__btn--primary').click()
    }

    await expect(page.getByRole('heading', { name: 'Создайте аккаунт' })).toBeVisible()

    if (testInfo.project.name === 'desktop') {
      const switchLink = page.locator('.switch-mode a', { hasText: 'Войти' })
      await expect(switchLink).toHaveAttribute('href', '/auth?mode=login')
      await switchLink.click()
      await expect(page).toHaveURL(/\/auth\?mode=login$/)
    } else {
      // На узком экране переключатель — кнопка: режим меняется на месте.
      await page.locator('.switch-mode__link', { hasText: 'Войти' }).click()
    }

    await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible()
  })

  test('switch «Войти» on /auth swaps the form without leaving the page', async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
    })
    await page.goto('/auth?mode=register')
    await expect(page.locator('.launch-screen')).toBeHidden({ timeout: 30_000 })

    if (testInfo.project.name !== 'desktop') {
      await page.locator('.auth-mobile-dock__btn--primary').click()
    }

    await expect(page.getByRole('heading', { name: 'Создайте аккаунт' })).toBeVisible()

    if (testInfo.project.name === 'desktop') {
      const switchLink = page.locator('.switch-mode a', { hasText: 'Войти' })
      await expect(switchLink).toHaveAttribute('href', '/auth?mode=login')
      await switchLink.click()
      await expect(page).toHaveURL(/\/auth\?mode=login$/)
    } else {
      await page.locator('.switch-mode__link', { hasText: 'Войти' }).click()
    }

    await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible()
  })

  test('returning account opens login mode on /auth', async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
      localStorage.setItem('carbon-account-known', '1')
    })
    await page.goto('/auth')
    await expect(page.locator('.launch-screen')).toBeHidden({ timeout: 30_000 })
    await expect(page).toHaveURL(/\/auth$/)

    if (testInfo.project.name !== 'desktop') {
      await expect(page.locator('.auth-mobile-dock__btn--primary')).toHaveText('Войти')
      await page.locator('.auth-mobile-dock__btn--primary').click()
    }

    await expect(page.getByRole('heading', { name: 'С возвращением' })).toBeVisible()
    await expect(page.locator('.auth-form input.app-input')).toHaveCount(2)

    if (testInfo.project.name === 'desktop') {
      const footerBottomInset = await page.evaluate(() => {
        const form = document.querySelector('.auth-card__form')
        const footer = document.querySelector('.auth-footer')
        if (!(form instanceof HTMLElement) || !(footer instanceof HTMLElement)) {
          throw new Error('Missing auth footer layout')
        }
        return (
          form.getBoundingClientRect().bottom -
          Number.parseFloat(getComputedStyle(form).paddingBottom) -
          footer.getBoundingClientRect().bottom
        )
      })
      expect(Math.abs(footerBottomInset)).toBeLessThan(1)
    }
  })
})
