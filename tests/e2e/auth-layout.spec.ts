import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ reducedMotion: 'reduce', screenshot: 'off', trace: 'off', video: 'off' })

const modes = {
  register: {
    title: 'Регистрация',
    methods: ['Продолжить с Google', 'Продолжить с Яндексом', 'Зарегистрироваться по почте'],
    emailTitle: 'Регистрация по почте',
    submit: 'Создать аккаунт',
    change: 'Войти',
  },
  login: {
    title: 'Вход',
    methods: ['Войти через Google', 'Войти через Яндекс', 'Войти по почте'],
    emailTitle: 'Вход по почте',
    submit: 'Войти',
    change: 'Зарегистрироваться',
  },
} as const

type Mode = keyof typeof modes

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
    localStorage.setItem('cof-analytics-consent', 'denied')
  })
})

async function expectMethods(page: Page, mode: Mode) {
  const panel = page.getByRole('main').getByRole('region', { name: modes[mode].title, exact: true })
  await expect(panel.getByRole('heading', { level: 1 })).toHaveText(modes[mode].title)
  const buttons = panel.getByRole('group').getByRole('button')
  await expect(buttons).toHaveCount(modes[mode].methods.length)
  for (const [index, name] of modes[mode].methods.entries()) {
    await expect(buttons.nth(index)).toHaveAccessibleName(name)
  }
  await expect(panel.locator('input[autocomplete], button[type=submit]')).toHaveCount(0)
  return panel
}

async function open(page: Page, path: string, mode: Mode) {
  await page.goto(path)
  await expect(page).toHaveURL(path)
  await expect(page.getByRole('status', { name: /^(Загрузка|Ошибка загрузки)$/ })).toBeHidden({ timeout: 30_000 })
  return expectMethods(page, mode)
}

function changeMode(panel: Locator, mode: Mode) {
  return panel.getByRole('link', { name: modes[mode].change, exact: true })
}

async function checkLayout(panel: Locator, controls: Locator, count: number) {
  await expect(controls).toHaveCount(count)
  const rects = await controls.evaluateAll(elements => elements.map(element => {
    const { left, width, top, bottom, height } = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return { left, width, top, bottom, height, token: parseFloat(style.getPropertyValue('--control-height')) }
  }))
  for (const [index, rect] of rects.entries()) {
    expect(rect.token).toBeGreaterThan(0)
    expect(rect.height).toBeCloseTo(rect.token)
    if (rect.width < rects[0].width && index === rects.length - 1) {
      // The email-login submit shares its row with the recovery action.
      const last = controls.last()
      const recovery = panel.getByRole('button', { name: 'Забыли пароль?' })
      await expect(recovery).toBeVisible()
      const recoveryRect = await recovery.boundingBox()
      const submitRect = await last.boundingBox()
      expect(recoveryRect!.x).toBeGreaterThan(submitRect!.x + submitRect!.width)
      expect(recoveryRect!.y + recoveryRect!.height / 2).toBeCloseTo(submitRect!.y + submitRect!.height / 2)
    } else {
      expect(rect.width).toBeCloseTo(rects[0].width)
    }
    expect(rect.left).toBeCloseTo(rects[0].left)
    if (index) expect(rect.top).toBeGreaterThan(rects[index - 1].bottom)
  }

  const overflow = await panel.evaluate(section => {
    const problems: string[] = []
    if (document.documentElement.scrollWidth > window.innerWidth) problems.push('document')
    if (section.scrollHeight > section.clientHeight) problems.push('panel height')
    for (let node: Element | null = section; node; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth) problems.push(node.tagName)
    }
    const items = section.querySelectorAll('header, form, [role=group], footer, h1, a, button, input:not([type=hidden])')
    for (const item of items) {
      if (!item.getClientRects().length) continue
      const { left, top, right, bottom } = item.getBoundingClientRect()
      if (left < 0 || top < 0 || right > window.innerWidth || bottom > window.innerHeight ||
        (item.clientWidth && item.scrollWidth > item.clientWidth)) problems.push(item.id || item.tagName)
    }
    return problems
  })
  expect(overflow).toEqual([])

  const gaps = await panel.evaluate(section => {
    const style = getComputedStyle(section)
    const token = (name: string) => style.getPropertyValue(name).trim()
    const header = section.querySelector('header')!
    const footer = section.querySelector('footer')!
    const form = section.querySelector('form')!
    return {
      heading: getComputedStyle(header).marginBlockEnd,
      form: getComputedStyle(form).rowGap,
      fields: getComputedStyle(form.firstElementChild!).rowGap,
      links: getComputedStyle(footer).marginBlockStart,
      compact: token('--space-2'),
      regular: [token('--space-5'), token('--space-3'), token('--space-3'), token('--space-6')],
    }
  })
  expect([gaps.regular, Array(4).fill(gaps.compact)]).toContainEqual(
    [gaps.heading, gaps.form, gaps.fields, gaps.links]
  )
}

async function checkLinks(panel: Locator, mode: Mode) {
  const footer = panel.locator('footer')
  const toggle = changeMode(panel, mode)
  await expect(toggle).toBeVisible()
  expect(await toggle.evaluate(el => !!el.closest('form') && !el.closest('footer, [role=group]'))).toBe(true)
  await expect(footer).toHaveCSS('text-align', 'center')
  await expect(footer.locator('div')).toHaveCSS('justify-content', 'center')
  await expect(footer.getByRole('link')).toHaveCount(3)
  await expect(footer.getByRole('link', { name: 'Условия', exact: true })).toHaveAttribute('href', '/terms')
  await expect(footer.getByRole('link', { name: 'Конфиденциальность', exact: true })).toHaveAttribute('href', '/privacy')
  const support = footer.getByRole('link', { name: 'Поддержка' })
  await expect(support).toHaveAttribute('href', '/support')
  await support.hover()
  await expect(support).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(toggle.locator('..')).toHaveCSS('text-align', 'center')
  const bottomGap = await footer.evaluate(el => {
    const section = el.closest('section')!
    return Math.abs(section.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom -
      parseFloat(getComputedStyle(section).paddingBottom))
  })
  expect(bottomGap).toBeLessThan(2)
  for (const href of ['/terms', '/privacy']) {
    const link = panel.locator('.consent-block a[href="' + href + '"]')
    await expect(link).toHaveCount(mode === 'register' ? 1 : 0)
    if (mode !== 'register') continue
    await expect(link).toBeVisible()
    expect(await link.evaluate(el => !!el.closest('.consent-block'))).toBe(true)
    await link.hover()
    await expect(link).toHaveCSS('text-decoration-line', 'none')
  }
  await expect(panel.getByRole('checkbox')).toHaveCount(mode === 'register' ? 1 : 0)
}

for (const mode of ['register', 'login'] as const) {
  test(`${mode} opens email fields on request and restores focus on return`, async ({ page }) => {
    const copy = modes[mode]
    const panel = await open(page, '/auth?mode=' + mode, mode)
    const buttons = panel.getByRole('group').getByRole('button')
    await expect(panel.getByText('Последний вход')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Демо', exact: true })).toHaveCount(0)
    await checkLayout(panel, buttons, copy.methods.length)
    await checkLinks(panel, mode)

    const email = panel.getByRole('button', { name: copy.methods[2], exact: true })
    await buttons.nth(1).press('Tab')
    await expect(email).toBeFocused()
    expect(await email.evaluate(el => {
      const style = getComputedStyle(el)
      return el.matches(':focus-visible') && (style.outlineStyle !== 'none' || style.boxShadow !== 'none')
    })).toBe(true)
    await email.press('Enter')
    const formPanel = page.getByRole('region', { name: copy.emailTitle })
    const form = formPanel.locator('form')
    await expect(form).toBeVisible()
    await expect(formPanel.getByRole('heading', { level: 1 })).toHaveText(copy.emailTitle)
    await expect(formPanel.getByRole('button', { name: /Google|Яндекс/ })).toHaveCount(0)
    await expect(formPanel.locator('input[type=tel]')).toHaveCount(0)
    await expect(formPanel.locator('header')).not.toContainText(/телефон/i)
    await expect(form.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('autocomplete', 'username')
    await expect(form.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('inputmode', 'email')
    for (const input of await form.locator('input[autocomplete]').all()) {
      await expect(input).toHaveAttribute('aria-required', 'true')
      expect(await input.evaluate(el => (el as HTMLInputElement).required)).toBe(false)
    }
    await expect(form.getByLabel('Пароль', { exact: true })).toHaveAttribute('autocomplete',
      mode === 'register' ? 'new-password' : 'current-password')
    await expect(form.locator('input[type=password]')).toHaveCount(mode === 'register' ? 2 : 1)
    if (mode === 'register') {
      await expect(form.getByLabel('Имя', { exact: true })).toBeFocused()
      await expect(form.getByLabel('Повторите пароль', { exact: true })).toHaveAttribute('autocomplete', 'new-password')
    } else {
      await expect(form.getByLabel('Электронная почта', { exact: true })).toBeFocused()
    }
    await expect(form.getByRole('button', { name: copy.submit, exact: true })).toHaveAttribute('type', 'submit')
    await expect(form.getByRole('button', { name: 'Забыли пароль?' })).toHaveCount(mode === 'login' ? 1 : 0)
    await checkLayout(formPanel, form.locator('input[autocomplete], button[type=submit]'), mode === 'register' ? 5 : 3)
    await checkLinks(formPanel, mode)
    await formPanel.getByRole('button', { name: 'Назад' }).click()
    const restored = await expectMethods(page, mode)
    await expect(restored.getByRole('button', { name: copy.methods[2], exact: true })).toBeFocused()
  })
}

for (const path of ['/auth', '/register', '/auth?mode=register', '/register?mode=register']) {
  test(`${path} starts registration for a new user and allows switching both ways`, async ({ page }) => {
    const registration = await open(page, path, 'register')
    await expect(page).toHaveTitle(/Регистрация/)
    const toggle = changeMode(registration, 'register')
    await expect(toggle).toHaveAttribute('href', '/auth?mode=login')
    await toggle.click()
    const login = await expectMethods(page, 'login')
    await expect(page).toHaveURL('/auth?mode=login')
    await expect(page).toHaveTitle(/Вход/)
    const signUp = changeMode(login, 'login')
    await expect(signUp).toHaveAttribute('href', '/register?mode=register')
    await signUp.click()
    await expectMethods(page, 'register')
    await expect(page).toHaveURL('/register?mode=register')
  })
}

test('switching from an open email form resets the method and clears password fields', async ({ page }) => {
  const methods = await open(page, '/auth?mode=register', 'register')
  await methods.getByRole('button', { name: modes.register.methods[2] }).click()
  const registration = page.getByRole('region', { name: modes.register.emailTitle })
  await registration.getByLabel('Пароль', { exact: true }).fill('sample')
  await registration.getByLabel('Повторите пароль', { exact: true }).fill('sample')
  await changeMode(registration, 'register').click()
  const login = await expectMethods(page, 'login')
  await expect(login.getByRole('button', { name: modes.login.methods[0] })).toBeFocused()
  await login.getByRole('button', { name: modes.login.methods[2] }).click()
  const signIn = page.getByRole('region', { name: modes.login.emailTitle })
  await expect(signIn.getByLabel('Пароль', { exact: true })).toHaveValue('')
  await changeMode(signIn, 'login').click()
  await expectMethods(page, 'register')
})

for (const method of ['google', 'yandex', 'email'] as const) {
  test(`returning users see the last successful method above ${method}`, async ({ page }) => {
    await page.addInitScript(last => localStorage.setItem('cof-last-login-method', last), method)
    const panel = await open(page, '/auth', 'login')
    const hint = panel.getByText('Последний вход', { exact: true })
    const button = panel.getByRole('button', { name: modes.login.methods[{ google: 0, yandex: 1, email: 2 }[method]] })
    await expect(hint).toBeVisible()
    await expect(button).toHaveAccessibleDescription('Последний вход')
    await expect(panel.locator('button[aria-describedby^=last-]')).toHaveCount(1)
    const bottom = await hint.evaluate(el => el.getBoundingClientRect().bottom)
    expect(bottom).toBeLessThanOrEqual(await button.evaluate(el => el.getBoundingClientRect().top))
    await checkLayout(panel, panel.getByRole('group').getByRole('button'), modes.login.methods.length)
  })
}

test('returning users can recover access from email login without losing their address', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('carbon-account-known', '1'))
  const panel = await open(page, '/auth', 'login')
  await expect(panel.getByText('Последний вход')).toHaveCount(0)
  await panel.getByRole('button', { name: 'Войти по почте' }).click()
  const address = page.getByLabel('Электронная почта', { exact: true })
  await address.fill('name@example.org')
  await page.getByRole('button', { name: 'Забыли пароль?' }).click()
  const recovery = page.getByRole('region', { name: 'Сброс пароля' })
  await expect(recovery.locator('input[type=password]')).toHaveCount(0)
  await expect(recovery.getByLabel('Электронная почта', { exact: true })).toHaveValue('name@example.org')
  await expect(recovery.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('inputmode', 'email')
  await expect(recovery.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('aria-required', 'true')
  expect(await recovery.getByLabel('Электронная почта', { exact: true }).evaluate(el => (el as HTMLInputElement).required)).toBe(false)
  await expect(recovery.getByLabel('Электронная почта', { exact: true })).toBeFocused()
  await expect(recovery.getByRole('button', { name: 'Отправить письмо' })).toBeVisible()
  await recovery.getByLabel('Электронная почта', { exact: true }).fill('invalid-address')
  await recovery.getByRole('button', { name: 'Отправить письмо' }).click()
  // Custom validation announces the error before any password reset request.
  await expect(recovery.getByLabel('Электронная почта', { exact: true })).toHaveAttribute('aria-invalid', 'true')
  await recovery.getByLabel('Электронная почта', { exact: true }).fill('name@example.org')
  await recovery.getByRole('button', { name: 'Вернуться ко входу' }).click()
  await expect(page.getByRole('heading', { name: 'Вход по почте' })).toBeVisible()
  await expect(address).toHaveValue('name@example.org')
  await expect(address).toBeFocused()
})
