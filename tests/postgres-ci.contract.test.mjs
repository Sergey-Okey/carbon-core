import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

test('stable deploy cannot begin without the isolated zero-skip PostgreSQL gate', () => {
  const workflow = read('.github/workflows/deploy-production.yml')
  assert.match(workflow, /^ {2}postgres:\s*$/m)
  assert.match(workflow, /^ {4}needs: \[quality, postgres\]$/m)
  const postgres = workflow.split(/^ {2}postgres:\s*$/m)[1].split(/^ {2}deploy:\s*$/m)[0]
  assert.match(postgres, /image: postgres:16/)
  assert.match(postgres, /COF_TEST_POSTGRES_URL: postgresql:\/\/postgres:postgres@127\.0\.0\.1:5432\/cof_timi_test/)
  assert.match(postgres, /node scripts\/postgres-check\.mjs/)
  assert.doesNotMatch(postgres, /secrets\.|environment:\s*production|DATABASE_DISABLED:\s*['"]?1/)
})

test('PR and stable quality jobs verify tokens and run local-browser header/course scenarios', () => {
  for (const path of ['.github/workflows/timi-validation.yml', '.github/workflows/deploy-production.yml']) {
    const workflow = read(path)
    assert.match(workflow, /npm run design:check/)
    assert.match(workflow, /playwright install --with-deps chromium/)
    assert.match(workflow, /playwright test tests\/e2e\/header-navigation\.spec\.ts tests\/e2e\/platform-course\.spec\.ts --project=desktop --project=mobile --retries=0/)
    assert.match(workflow, /COF_E2E_BASE_URL: http:\/\/127\.0\.0\.1:3005/)
    assert.match(workflow, /COF_E2E_ALLOW_TARGET: '0'/)
    assert.match(workflow, /NUXT_PUBLIC_PLATFORM_COURSE_ENABLED: '1'/)
    assert.match(workflow, /node scripts\/postgres-check\.mjs/)
  }
})

test('PostgreSQL runner discovers every directly gated existing fixture and excludes contract-only references', async () => {
  const { discoverPostgresTests } = await import('../scripts/postgres-check.mjs')
  const testsDir = fileURLToPath(new URL('../tests/', import.meta.url))
  const tests = discoverPostgresTests(fileURLToPath(root))
  const expected = readdirSync(testsDir).filter(name => name.endsWith('.test.mjs') && /process\.env\.COF_TEST_POSTGRES_URL\b/.test(read('tests/' + name))).sort().map(name => 'tests/' + name)
  assert.deepEqual(tests, expected)
  assert.ok(tests.length >= 13, 'all known PG fixtures must remain in this gate')
  assert.ok(tests.includes('tests/timi.real-workflow.test.mjs'))
  assert.ok(tests.includes('tests/timi.last-task-deletion-postgres.test.mjs'))
  assert.ok(tests.includes('tests/personal-sync-postgres.test.mjs'))
  assert.ok(!tests.includes('tests/release-check.test.mjs'))
})

test('PG environment rejects unsafe targets and does not inherit provider/deploy credentials', async () => {
  const { postgresEnvironment } = await import('../scripts/postgres-check.mjs')
  const source = {
    COF_TEST_POSTGRES_URL: 'postgresql://test:test@127.0.0.1:5432/cof_timi_test',
    DATABASE_URL: 'postgresql://private.invalid/db', DATABASE_DISABLED: '1',
    OPENAI_API_KEY: 'test-secret-placeholder', COF_DEPLOY_SSH_KEY: 'test-secret-placeholder',
    PGHOST: 'foreign.invalid', PATH: '/fixture/path',
  }
  const env = postgresEnvironment(source)
  assert.deepEqual(Object.keys(env).sort(), ['COF_TEST_POSTGRES_URL', 'NUXT_TELEMETRY_DISABLED', 'PATH'])
  assert.throws(() => postgresEnvironment({ COF_TEST_POSTGRES_URL: 'postgresql://remote.invalid/cof_test' }), /локальную/)
  assert.throws(() => postgresEnvironment({ COF_TEST_POSTGRES_URL: 'postgresql://localhost/cof_prod' }), /локальную/)
})
