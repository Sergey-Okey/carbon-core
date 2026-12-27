import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { completeNodeRun, releaseTargets } from './release-check.mjs'

/** Select dedicated integration tests that explicitly opt into the isolated DB.
 * Keep the inventory dynamic so a newly added fixture cannot be forgotten in CI. */
export function discoverPostgresTests(root = process.cwd()) {
  const files = readdirSync(join(root, 'tests'), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map(entry => `tests/${entry.name}`)
    .filter(file => /process\.env\.COF_TEST_POSTGRES_URL\b/.test(readFileSync(join(root, file), 'utf8')))
    .sort()
  if (!files.length) throw new Error('No isolated PostgreSQL integration fixtures found.')
  return files
}

export function postgresEnvironment(source = process.env) {
  const { dbUrl } = releaseTargets({ COF_TEST_POSTGRES_URL: source.COF_TEST_POSTGRES_URL })
  // Deliberately do not inherit production database, payment, mail, AI or deploy
  // credentials. Every tested provider is either a synthetic fixture or local DB.
  const env = {}
  for (const key of ['PATH', 'Path', 'HOME', 'USERPROFILE', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'CI', 'NO_COLOR', 'FORCE_COLOR']) {
    if (source[key] !== undefined) env[key] = source[key]
  }
  return { ...env, COF_TEST_POSTGRES_URL: dbUrl, NUXT_TELEMETRY_DISABLED: '1' }
}

function main() {
  const env = postgresEnvironment()
  const files = discoverPostgresTests()
  console.info(`Isolated PostgreSQL gate: ${files.length} integration files\n${files.join('\n')}`)
  // These cases intentionally exercise schema initialization, deletion and
  // concurrency against one temporary database. Do not run competing files.
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--test', '--test-reporter=spec', '--test-concurrency=1', ...files], {
    env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  })
  process.stdout.write(result.stdout || '')
  process.stderr.write(result.stderr || '')
  if (result.status !== 0 || !completeNodeRun(result.stdout || '')) throw new Error('PostgreSQL gate failed, was incomplete, or skipped tests.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main() } catch (error) { console.error(error.message); process.exitCode = 1 }
}
