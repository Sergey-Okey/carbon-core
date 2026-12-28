import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import { resolveE2ETarget, resolveE2EWebServer } from './tests/support/e2e-target.mjs'


const BASE_URL = resolveE2ETarget(process.env.COF_E2E_BASE_URL, process.env.COF_E2E_ALLOW_TARGET)
const localServer = resolveE2EWebServer(BASE_URL, process.env)
const localTemp = join(process.cwd(), '.build-temp')
mkdirSync(localTemp, { recursive: true })

const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 900, height: 1000 },
  mobile: { width: 390, height: 844 },
}

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' },
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    channel: process.env.COF_E2E_CHROME_CHANNEL === 'chrome' ? 'chrome' : undefined,
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: viewports.desktop } },
    { name: 'tablet', use: { ...devices['Desktop Chrome'], viewport: viewports.tablet } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: viewports.mobile } },
  ],
  webServer: localServer ? {
    ...localServer,
    url: BASE_URL,
    timeout: 240_000,
    env: { TEMP: localTemp, TMP: localTemp },
  } : undefined,
})
