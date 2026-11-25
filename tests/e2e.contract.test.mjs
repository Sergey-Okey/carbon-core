import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const e2eDir = join(dirname(fileURLToPath(import.meta.url)), 'e2e')

test('e2e specs never turn env strings into request URLs', () => {
  for (const file of readdirSync(e2eDir)) {
    if (!file.endsWith('.spec.ts')) continue
    const source = readFileSync(join(e2eDir, file), 'utf8')
    assert.doesNotMatch(
      source,
      /fetch\(/,
      `${file}: прямой fetch из спеки запрещён, URL обязан резолвиться через baseURL конфига`,
    )
    assert.doesNotMatch(
      source,
      /process\.env/,
      `${file}: env-строки не должны превращаться в URL запроса`,
    )
  }
})

test('onboarding spec waits for the server via the page request fixture', () => {
  const source = readFileSync(join(e2eDir, 'onboarding.spec.ts'), 'utf8')
  assert.match(
    source,
    /page\.request\.get\('\/onboarding'\)/,
    'ожидание готовности идёт через page.request',
  )
})

test('playwright config keeps COF_E2E_BASE_URL out of the specs', () => {
  const config = readFileSync(join(e2eDir, '..', '..', 'playwright.config.ts'), 'utf8')
  assert.match(config, /baseURL: BASE_URL/)
  assert.match(config, /COF_E2E_BASE_URL/)
})
