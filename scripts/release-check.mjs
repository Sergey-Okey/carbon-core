import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function releaseTargets(env) {
  let db, target
  try {
    db = new URL(env.COF_TEST_POSTGRES_URL || '')
  } catch {
    throw new Error('Для релизной проверки укажите COF_TEST_POSTGRES_URL отдельной локальной тестовой БД.')
  }
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !LOOPBACK.has(db.hostname) ||
      !/^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/.test(db.pathname) || db.search || db.hash) {
    throw new Error('Релизная проверка принимает только локальную тестовую PostgreSQL с именем cof_test* или cof_timi_test*.')
  }
  try {
    target = new URL(env.COF_SECURITY_TARGET || 'http://127.0.0.1:3005')
  } catch {
    throw new Error('Некорректный COF_SECURITY_TARGET.')
  }
  if (!['http:', 'https:'].includes(target.protocol) || !LOOPBACK.has(target.hostname) ||
      target.username || target.password) {
    throw new Error('HTTP-проверки релиза разрешены только на локальном стенде.')
  }
  return { dbUrl: db.href, target: target.origin }
}

export function completeNodeRun(output) {
  const count = key => Number(output.match(new RegExp(`^ℹ ${key} (\\d+)\\r?$`, 'm'))?.[1] ?? NaN)
  const total = count('tests')
  return total > 0 && count('pass') === total && count('fail') === 0 &&
    count('cancelled') === 0 && count('skipped') === 0 && count('todo') === 0
}

async function main() {
  const { dbUrl, target } = releaseTargets(process.env)
  const response = await fetch(new URL('/api/health', target), {
    signal: AbortSignal.timeout(5000), redirect: 'error',
  })
  const health = await response.json()
  if (!response.ok || health.status !== 'ok' || health.runtime !== 'local' ||
      health.database?.configured !== false) {
    throw new Error('Запустите отдельный локальный стенд без production БД; HTTP-проверки не должны затрагивать реальные данные.')
  }

  const env = {
    ...process.env,
    NUXT_IGNORE_LOCK: '1',
    NUXT_TELEMETRY_DISABLED: '1',
    COF_TEST_POSTGRES_URL: dbUrl,
    COF_SECURITY_TARGET: target,
    COF_SECURITY_ALLOW_TARGET: '0',
  }
  delete env.DATABASE_URL
  delete env.NUXT_DATABASE_URL
  delete env.DATABASE_DISABLED

  const files = readdirSync('tests', { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.mjs'))
    .map(entry => `tests/${entry.name}`).sort()
  if (!files.length) throw new Error('В tests нет файлов *.test.mjs.')

  // Real PostgreSQL cases share a fixture service. Run them sequentially instead
  // of letting independent schema setup/cleanup compete across Node processes.
  const nodeTests = spawnSync(process.execPath, [
    '--experimental-strip-types', '--test', '--test-reporter=spec', '--test-concurrency=1', ...files,
  ], { env, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  process.stdout.write(nodeTests.stdout || '')
  process.stderr.write(nodeTests.stderr || '')
  if (nodeTests.status !== 0 || !completeNodeRun(nodeTests.stdout || '')) {
    throw new Error('Релизная проверка Node не полная: ошибки, пропуски или отсутствующие результаты.')
  }

  const commands = [
    ['run', 'typecheck'],
    ['run', 'lint'],
    ['run', 'test:security'],
    ['run', 'test:unit'],
    ['run', 'build'],
    ['audit', '--omit=dev'],
  ]
  for (const args of commands) {
    const executable = process.env.npm_execpath ? process.execPath : 'npm'
    const executableArgs = process.env.npm_execpath ? [process.env.npm_execpath, ...args] : args
    const result = spawnSync(executable, executableArgs, {
      env: args[1] === 'build' ? { ...env, DATABASE_DISABLED: '1' } : env,
      stdio: 'inherit',
    })
    if (result.status !== 0) process.exit(result.status ?? 1)
  }
  console.info('Релизная проверка пройдена локально; это не подтверждение публикации или production.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
