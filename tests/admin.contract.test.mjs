import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('admin page is a separate protected screen with login and first-run setup', async () => {
  const page = await read('pages/admin.vue')
  const layout = await read('layouts/admin.vue')
  const middleware = await read('middleware/entry.global.ts')

  assert.match(page, /definePageMeta\(\{ layout: 'admin' \}\)/)
  assert.match(page, /\/api\/admin\/session/)
  assert.match(page, /\/api\/admin\/login/)
  assert.match(page, /\/api\/admin\/setup/)
  assert.match(page, /Код установки/)
  assert.match(layout, /<slot \/>/)
  assert.match(middleware, /'\/admin'/)
})

test('admin API never exposes raw secrets', async () => {
  const overview = await read('server/api/admin/overview.get.ts')
  const page = await read('pages/admin.vue')

  assert.doesNotMatch(overview, /process\.env\.(DATABASE_URL|AUTH_SESSION_SECRET)\b/)
  assert.doesNotMatch(page, /process\.env/)
  assert.doesNotMatch(page, /AUTH_SESSION_SECRET|DATABASE_URL|ADMIN_SETUP_TOKEN\s*=/)
  assert.match(overview, /setupTokenConfigured: Boolean\(process\.env\.ADMIN_SETUP_TOKEN\)/)
  assert.match(overview, /aiConfigured: Boolean\(process\.env\.AI_API_KEY/)
  assert.match(overview, /Пароли и ключи не показываются в панели намеренно/)
})

test('admin auth is cookie-based, signed and http-only', async () => {
  const auth = await read('server/utils/adminAuth.ts')
  const setup = await read('server/api/admin/setup.post.ts')
  const login = await read('server/api/admin/login.post.ts')

  assert.match(auth, /createHmac\('sha256'/)
  assert.match(auth, /httpOnly: true/)
  assert.match(auth, /sameSite: 'lax'/)
  assert.match(auth, /ADMIN_TTL_SECONDS = 12 \* 60 \* 60/)
  assert.match(setup, /countAdmins\(\)\) > 0/)
  assert.match(setup, /setupToken !== expectedToken/)
  assert.match(setup, /MIN_PASSWORD = 12/)
  assert.match(login, /verifyAdminPassword/)
  assert.match(login, /enforceRateLimit/)
})

test('admin page scrolls and the site no longer uses drag-scroll', async () => {
  const layout = await read('layouts/admin.vue')
  const globalStyles = await read('assets/styles/global.scss')
  await assert.rejects(readFile(join(root, 'plugins/drag-scroll.client.ts')))
  assert.match(layout, /overflow-y: auto/)
  assert.match(layout, /-webkit-overflow-scrolling: touch/)
  assert.doesNotMatch(globalStyles, /is-drag-scrolling/)
})

test('admin users list shows last login and never returns password hashes', async () => {
  const storage = await read('server/utils/adminStorage.ts')
  const usersApi = await read('server/api/admin/users.get.ts')
  const authStorage = await read('server/utils/authStorage.ts')
  const sessionApi = await read('server/api/auth/session.get.ts')
  assert.match(storage, /last_login_at/)
  assert.match(storage, /ADD COLUMN IF NOT EXISTS last_login_at/)
  const usersQuery = storage.slice(
    storage.indexOf('export async function listUsers'),
    storage.indexOf('async function tableCount'),
  )
  assert.match(usersQuery, /SELECT id, email, name, provider, created_at, last_login_at/)
  assert.doesNotMatch(usersQuery, /password_hash/)
  assert.match(usersApi, /requireAdmin\(event\)/)
  assert.match(authStorage, /export async function touchAccountLastLogin/)
  assert.match(sessionApi, /touchAccountLastLogin\(user\.id\)/)
})
