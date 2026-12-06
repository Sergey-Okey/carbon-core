import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('admin session cookie is a signed HMAC with an expiry and 4 hour TTL', async () => {
  const adminAuth = await read('server/utils/adminAuth.ts')

  assert.match(adminAuth, /import \{ createHmac, timingSafeEqual \} from 'node:crypto'/)
  assert.match(adminAuth, /createHmac\('sha256'/)
  assert.match(adminAuth, /timingSafeEqual/)
  assert.match(adminAuth, /const ADMIN_TTL_SECONDS = 4 \* 60 \* 60/)
  assert.match(adminAuth, /if \(!Number\.isFinite\(session\.exp\) \|\| session\.exp \* 1000 <= Date\.now\(\)\) return null/)
  assert.match(adminAuth, /session\.role !== 'admin'/)
  assert.match(adminAuth, /export async function readAdminSession\(/)
  assert.match(adminAuth, /export async function requireAdmin\(/)
})

test('admin session is bound to the stored version and revoked when it changes', async () => {
  const adminAuth = await read('server/utils/adminAuth.ts')

  assert.match(adminAuth, /export async function readAdminSession/)
  assert.match(adminAuth, /await getAdminSessionVersion\(session\.login\)/)
  assert.match(adminAuth, /if \(version === null \|\| version !== session\.sv\) return null/)

  assert.match(adminAuth, /export function setAdminSession\(event: H3Event, login: string, sessionVersion: number\)/)
  assert.match(adminAuth, /sv: Math\.max\(0, Math\.trunc\(sessionVersion\)\)/)
})

test('session secret validation rejects weak markers and short values', async () => {
  const authStorage = await read('server/utils/authStorage.ts')
  const adminAuth = await read('server/utils/adminAuth.ts')

  for (const marker of [
    'replace-with',
    'change-me',
    'changeme',
    'example',
    'placeholder',
    'secret-here',
    'your-secret',
    'todo',
  ]) {
    assert.match(authStorage, new RegExp(`'${marker}'`), `missing weak marker ${marker}`)
  }

  assert.match(authStorage, /if \(secret\.length < 32 \|\| weakMarker\)/)
  assert.match(authStorage, /export function assertStrongSessionSecret\(value: string, label = 'AUTH_SESSION_SECRET'\)/)

  assert.match(
    adminAuth,
    /return assertStrongSessionSecret\(useRuntimeConfig\(\)\.authSessionSecret\)/
  )
  assert.match(
    authStorage,
    /export function isAuthDatabaseConfigured\(\)[\s\S]*?assertStrongSessionSecret\(useRuntimeConfig\(\)\.authSessionSecret\)/
  )
})

test('unknown admin login still pays the password hashing cost', async () => {
  const adminStorage = await read('server/utils/adminStorage.ts')

  assert.match(adminStorage, /const DUMMY_PASSWORD_HASH = hashPassword\('dummy-password-for-timing'\)/)
  assert.match(
    adminStorage,
    /if \(!row\) \{\s*verifyPassword\(password, DUMMY_PASSWORD_HASH\)\s*return null\s*\}/
  )
})

test('admin setup checks the setup token before revealing whether an admin exists', async () => {
  const setup = await read('server/api/admin/setup.post.ts')

  assert.match(setup, /function tokenMatches\(provided: string, expected: string\)/)
  assert.match(setup, /a\.length === b\.length && timingSafeEqual\(a, b\)/)
  assert.match(setup, /if \(!tokenMatches\(setupToken, expectedToken\)\)/)
  assert.match(setup, /statusCode: 401/)
  assert.match(setup, /statusCode: 409/)

  const tokenCheck = setup.indexOf('!tokenMatches(setupToken, expectedToken)')
  const adminCount = setup.indexOf('await countAdmins()')
  assert.ok(tokenCheck >= 0, 'setup token check is missing')
  assert.ok(adminCount >= 0, 'countAdmins call is missing')
  assert.ok(
    tokenCheck < adminCount,
    'tokenMatches must run before countAdmins to avoid admin enumeration'
  )
})

test('every admin read endpoint awaits requireAdmin', async () => {
  for (const name of ['overview', 'users', 'stats', 'seo', 'tests', 'security']) {
    const source = await read(`server/api/admin/${name}.get.ts`)
    assert.match(
      source,
      /await requireAdmin\(/,
      `${name}.get.ts must await requireAdmin (async check, not a bare call)`
    )
  }
})

test('.env.example leaves AUTH_SESSION_SECRET empty and has no placeholder value', async () => {
  const envExample = await read('.env.example')

  assert.match(envExample, /^AUTH_SESSION_SECRET=[ \t]*\r?$/m)
  assert.doesNotMatch(envExample, /replace-with-at-least-32/)
})
