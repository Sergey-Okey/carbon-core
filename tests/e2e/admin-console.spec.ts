import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString()
const HOUR = 3_600_000
const DAY = 24 * HOUR

type OverviewOptions = {
  diskUsedPercent?: number | null
  backupAgeMs?: number
  memoryRssMb?: number
}

function buildOverview(options: OverviewOptions = {}) {
  const { diskUsedPercent = 40, backupAgeMs = HOUR, memoryRssMb = 180 } = options
  return {
    server: {
      ok: true,
      uptimeSeconds: 93_784,
      node: '22.22.3',
      platform: 'linux',
      pid: 4242,
      memoryRssMb,
      memoryHeapMb: 90,
      databaseConfigured: true,
      authConfigured: true,
      databaseLatencyMs: 12,
      deploy: { ok: true, line: 'a1b2c3d main' },
      disk:
        diskUsedPercent === null
          ? null
          : { totalGb: 100, freeGb: 100 - diskUsedPercent, usedPercent: diskUsedPercent },
      time: new Date().toISOString(),
    },
    counts: {
      users: 100,
      syncStates: 50,
      notifications: 5,
      pushSubscriptions: 3,
      reminders: 7,
      admins: 1,
    },
    settings: {
      siteUrl: 'https://cof-board.com',
      version: '1.2.3',
      database: true,
      auth: true,
      setupTokenConfigured: true,
      aiConfigured: false,
      pushConfigured: true,
      backupConfigured: true,
      mailConfigured: true,
      turnstileConfigured: true,
    },
    infrastructure: {
      process: { loadavg: [0.2, 0.3, 0.4], cpuCount: 4, systemFreeGb: 40, systemTotalGb: 100 },
      backups: {
        dir: '/var/backups/carbon-core',
        count: 3,
        latest: { name: 'db-latest.sql.gz', sizeMb: 12, at: iso(backupAgeMs) },
      },
      database: { totalMb: 420, tables: [{ name: 'users', rows: 100, mb: 2 }] },
    },
    runbook: [{ title: 'Перезапуск', text: 'systemctl restart carbon-core' }],
  }
}

function buildUsers() {
  return {
    users: [
      {
        id: 'u1',
        email: 'owner@example.com',
        name: 'Владелец',
        provider: 'password',
        createdAt: iso(30 * DAY),
        lastLoginAt: iso(HOUR),
      },
      {
        id: 'u2',
        email: 'guest@example.com',
        name: 'Гость',
        provider: 'google',
        createdAt: iso(2 * DAY),
        lastLoginAt: null,
      },
    ],
  }
}

function buildStats(options: { verified?: number } = {}) {
  const { verified = 95 } = options
  return {
    days: 30,
    total: 100,
    verified,
    new7: 5,
    new30: 20,
    active7: 30,
    byProvider: [
      { provider: 'password', count: 60 },
      { provider: 'google', count: 40 },
    ],
    signups: [
      { date: iso(2 * DAY).slice(0, 10), count: 2 },
      { date: iso(DAY).slice(0, 10), count: 1 },
    ],
    activity: [
      { date: iso(2 * DAY).slice(0, 10), count: 8 },
      { date: iso(DAY).slice(0, 10), count: 12 },
    ],
  }
}

function buildSeo() {
  return {
    origin: 'https://cof-board.com',
    pages: [],
    sitemap: { ok: true, urls: 6, newest: iso(DAY), oldest: iso(30 * DAY) },
    robots: { ok: true, sitemapDeclared: true, disallowed: 2 },
    time: new Date().toISOString(),
  }
}

function buildTests(options: { ok?: boolean } = {}) {
  const { ok = true } = options
  return {
    available: true,
    path: 'docs/tests.json',
    generatedAt: new Date().toISOString(),
    totalFiles: 12,
    totalCases: 120,
    oldest: iso(30 * DAY),
    newest: new Date().toISOString(),
    zones: [{ id: 'unit', label: 'Юнит', files: 12, cases: 120 }],
    newestFiles: [{ path: 'tests/unit/example.spec.ts', cases: 3, bytes: 1024, updated: iso(HOUR) }],
    runs: [
      {
        at: iso(2 * HOUR),
        ok,
        tests: 120,
        pass: ok ? 120 : 118,
        fail: ok ? 0 : 2,
        skipped: 0,
        durationMs: 12_000,
      },
    ],
  }
}

function buildSecurity(options: { headersPresent?: boolean } = {}) {
  const { headersPresent = true } = options
  return {
    accounts: {
      total: 100,
      unverified: 5,
      oauthOnly: 40,
      sessionsRevoked: 2,
      staleLogins: 1,
      neverLoggedIn: 3,
    },
    resets: { total: 4, used: 3, expired: 0, last30: 4 },
    headers: [
      { name: 'content-security-policy', present: headersPresent, value: "default-src 'self'" },
      { name: 'x-robots-tag', present: headersPresent, value: 'noindex, nofollow' },
    ],
    checkedAt: new Date().toISOString(),
  }
}

type AdminMocks = {
  overview?: ReturnType<typeof buildOverview>
  users?: ReturnType<typeof buildUsers>
  stats?: ReturnType<typeof buildStats>
  seo?: ReturnType<typeof buildSeo>
  tests?: ReturnType<typeof buildTests>
  security?: ReturnType<typeof buildSecurity>
}

async function mockAdminApi(page: Page, mocks: AdminMocks = {}) {
  const overview = mocks.overview ?? buildOverview()
  const users = mocks.users ?? buildUsers()
  const stats = mocks.stats ?? buildStats()
  const seo = mocks.seo ?? buildSeo()
  const tests = mocks.tests ?? buildTests()
  const security = mocks.security ?? buildSecurity()

  await page.route('**/api/admin/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.replace(/\/$/, '')
    const json = (body: unknown) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

    if (path === '/api/admin/session') {
      return json({ authenticated: true, login: 'serge', setupRequired: false, setupEnabled: true })
    }
    if (path === '/api/admin/overview') return json(overview)
    if (path === '/api/admin/users') return json(users)
    if (path === '/api/admin/stats') return json(stats)
    if (path === '/api/admin/seo') return json(seo)
    if (path === '/api/admin/tests') return json(tests)
    if (path === '/api/admin/security') return json(security)
    if (path === '/api/admin/login' || path === '/api/admin/logout') return json({ ok: true })

    return route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ statusMessage: `Не замокан маршрут ${path}` }),
    })
  })
}

async function openAdmin(page: Page, mocks: AdminMocks = {}) {
  await page.addInitScript(() => {
    localStorage.setItem('carbon-onboarding', JSON.stringify({ hasSeenOnboarding: true }))
  })
  await mockAdminApi(page, mocks)
  await page.goto('/admin')
  // Первый заход в dev-сервере дольше обычного: Vite собирает страницу на лету.
  await expect(page.locator('nav[aria-label="Разделы админки"]')).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('#admin-panel-overview')).toBeVisible({ timeout: 60_000 })
}

const nav = (page: Page) => page.locator('nav[aria-label="Разделы админки"]')

test.describe('админ-консоль', () => {
  test.use({ serviceWorkers: 'block' })

  test('пять разделов в nav, активен «Обзор», это не tablist', async ({ page }) => {
    await openAdmin(page)

    await expect(nav(page).locator('.admin-tabs__item')).toHaveCount(5)
    await expect(nav(page).getByRole('button')).toHaveCount(5)

    const active = nav(page).locator('.admin-tabs__item.is-active')
    await expect(active).toHaveCount(1)
    await expect(active).toContainText('Обзор')
    await expect(active).toHaveAttribute('aria-current', 'page')
    await expect(nav(page).getByRole('button', { name: 'Обзор' })).toHaveAttribute(
      'aria-current',
      'page'
    )

    await expect(page.locator('[role="tablist"]')).toHaveCount(0)
    await expect(page.locator('[role="tab"]')).toHaveCount(0)
  })

  test('блок «Требует внимания»: диск 88% даёт «критично» и ведёт в «Систему»', async ({ page }) => {
    await openAdmin(page, { overview: buildOverview({ diskUsedPercent: 88 }) })

    const attention = page.locator('.admin-attention')
    await expect(attention).toBeVisible()

    const rows = attention.locator('.admin-attention__row')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Диск почти полон')
    await expect(rows.first()).toContainText('занято 88%')

    const badge = rows.first().locator('.admin-attention__badge')
    await expect(badge).toHaveText('критично')
    await expect(badge).toHaveClass(/is-bad/)

    await rows.first().getByText('Открыть').click()

    await expect(page.locator('#admin-panel-system')).toBeVisible()
    await expect(page.locator('#admin-panel-overview')).toHaveCount(0)
    await expect(nav(page).getByRole('button', { name: 'Система' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  test('все показатели здоровы: одна строка «Всё в норме», без «критично»', async ({ page }) => {
    await openAdmin(page)

    // Подгружаем отчёты качества и безопасности, чтобы attention увидел их данные.
    const testsLoaded = page.waitForResponse('**/api/admin/tests')
    await nav(page).getByRole('button', { name: 'Качество' }).click()
    await testsLoaded

    const securityLoaded = page.waitForResponse('**/api/admin/security')
    await nav(page).getByRole('button', { name: 'Безопасность' }).click()
    await securityLoaded

    await nav(page).getByRole('button', { name: 'Обзор' }).click()
    await expect(page.locator('#admin-panel-overview')).toBeVisible()

    const rows = page.locator('.admin-attention .admin-attention__row')
    await expect(rows).toHaveCount(1)
    await expect(rows.first()).toContainText('Всё в норме')
    await expect(rows.first().locator('.admin-attention__badge')).toHaveText('норма')
    await expect(page.locator('.admin-attention__badge.is-bad')).toHaveCount(0)
    await expect(page.locator('.admin-attention')).not.toContainText('критично')
  })

  test('на 390px нет горизонтального скролла, навигация не прячет кнопки', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openAdmin(page)

    await expect(nav(page).locator('.admin-tabs__item')).toHaveCount(5)

    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    expect(overflowX, 'документ шире вьюпорта').toBeLessThanOrEqual(0)

    const navOverflow = await nav(page).evaluate((element) => getComputedStyle(element).overflowX)
    expect(navOverflow).toBe('auto')

    for (const label of ['Обзор', 'Люди', 'Система', 'Качество', 'Безопасность']) {
      await expect(nav(page).getByRole('button', { name: label })).toBeVisible()
    }
  })

  test('заголовок и запрет индексации на /admin', async ({ page }) => {
    await openAdmin(page)

    await expect(page).toHaveTitle(/COF Board/i)
    const robots = page.locator('meta[name="robots"]')
    if ((await robots.count()) > 0) {
      await expect(robots).toHaveAttribute('content', /noindex/)
    }
  })
})
