import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')
const flat = async (relativePath) => (await read(relativePath)).replace(/\s+/g, ' ')



test('account schema stores a session version counter', async () => {
  const storage = await flat('server/utils/authStorage.ts')

  assert.match(
    storage,
    /ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0/
  )
  assert.match(storage, /export async function getAccountSessionVersion/)
  assert.match(storage, /export async function bumpAccountSessionVersion/)
  assert.match(storage, /SET session_version = session_version \+ 1[\s\S]*?RETURNING session_version/)

  
  const startup = await flat('server/utils/ensureSchema.ts')
  assert.match(
    startup,
    /ALTER TABLE cof_users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0/
  )
})

test('a missing account makes every issued cookie invalid', async () => {
  const storage = await read('server/utils/authStorage.ts')
  const getter = storage.match(/export async function getAccountSessionVersion[\s\S]*?\n\}/)?.[0] || ''

  assert.ok(getter, 'getAccountSessionVersion must exist')
  assert.match(getter, /if \(!row\) return null/)
  assert.match(getter, /Number\(row\.session_version \|\| 0\)/)
})

test('password reset bumps the session version in the same update', async () => {
  const storage = await read('server/utils/authStorage.ts')
  const reset = storage.match(/export async function resetAccountPassword[\s\S]*?\n\}/)?.[0] || ''

  assert.ok(reset, 'resetAccountPassword must exist')
  assert.match(reset, /SET password_hash = \$\{hashPassword\(password\)\}/)
  assert.match(reset, /session_version = session_version \+ 1/)
})

test('session cookie carries the version and a configurable lifetime', async () => {
  const oauth = await read('server/utils/oauth.ts')
  const flattened = oauth.replace(/\s+/g, ' ')

  assert.match(oauth, /export type SessionProfile = OAuthProfile & \{ sv\?: number \}/)
  assert.match(
    oauth,
    /export function setOAuthSession\(\s*event: H3Event,\s*profile: OAuthProfile,\s*sessionVersion = 0\s*\)/
  )
  assert.match(oauth, /sv: Math\.max\(0, Math\.floor\(sessionVersion\)\)/)
  assert.match(flattened, /process\.env\.AUTH_SESSION_DAYS \|\| 14/)
  assert.match(flattened, /Math\.max\(1, Math\.min\(365, safeDays\)\)/)
  assert.match(flattened, /cookieOptions\(event, sessionMaxAgeSeconds\)/)

  
  assert.match(oauth, /const sessionCookie = 'cof_auth_session'/)
  assert.match(oauth, /httpOnly: true/)
  assert.match(oauth, /sameSite: 'lax' as const/)
  assert.match(oauth, /createHmac\('sha256'/)
  assert.match(oauth, /timingSafeEqual/)
})

test('session guard caches the lookup so realtime traffic does not hit the database', async () => {
  const guard = await flat('server/utils/sessionGuard.ts')

  assert.match(guard, /const CACHE_TTL_MS = 60_000/)
  assert.match(guard, /if \(current === null\) return false/)
  assert.match(guard, /return matchesSessionVersion\(session\.sv, current\)/)
  assert.match(guard, /export function forgetSessionVersion/)
  assert.match(guard, /versions\.delete\(userId\)/)
})

test('middleware rejects stale cookies, fails closed on outage, leaves login routes available', async () => {
  const middleware = await flat('server/middleware/04-session-guard.ts')

  assert.match(middleware, /function needsSessionCheck\(pathname: string\)/)
  assert.match(middleware, /if \(!pathname\.startsWith\('\/api\/auth\/'\)\) return true/)
  assert.match(
    middleware,
    /return pathname === '\/api\/auth\/session' \|\| pathname === '\/api\/auth\/logout-all' \|\| pathname\.startsWith\('\/api\/auth\/account'\)/
  )
  assert.match(middleware, /if \(!needsSessionCheck\(pathname\)\) return/)
  assert.match(middleware, /if \(!isAuthDatabaseConfigured\(\)\) return/)
  assert.match(middleware, /if \(!session\) return/)
  assert.match(middleware, /clearOAuthSession\(event\)/)
  assert.match(middleware, /statusCode: 401/)
  
  assert.match(middleware, /catch \{[\s\S]*?throw createError\(\{ statusCode: 503/)
})

test('sign out everywhere endpoint bumps the version and clears the cookie', async () => {
  const endpoint = await flat('server/api/auth/logout-all.post.ts')

  assert.match(endpoint, /bumpAccountSessionVersion\(session\.id, session\.sv\)/)
  assert.match(endpoint, /forgetSessionVersion\(session\.id\)/)
  assert.match(endpoint, /clearOAuthSession\(event\)/)
  assert.match(endpoint, /statusCode: 401/)
})

test('every place that issues a session passes the current version', async () => {
  for (const path of [
    'server/api/auth/email-verification/verify.post.ts',
    'server/api/auth/[provider]/callback.get.ts',
  ]) {
    const source = await flat(path)
    assert.match(
      source,
      /setOAuthSession\(event, user, \(await getAccountSessionVersion\(user\.id\)\) \?\? 0\)/,
      `${path} must pass the session version`
    )
  }

  const login = await flat('server/api/auth/login.post.ts')
  assert.match(login, /setOAuthSession\(event, user, sessionVersion\)/)
  const account = await flat('server/api/auth/account.patch.ts')
  assert.match(account, /matchesSessionVersion\(session\.sv, version\)/)
  assert.match(account, /setOAuthSession\(event, user, version\)/)
  const session = await flat('server/api/auth/session.get.ts')
  assert.match(session, /const version = await getAccountSessionVersion\(user\.id\)/)
  assert.match(session, /matchesSessionVersion\(session\.sv, version\)/)
  assert.match(session, /setOAuthSession\(event, user, version\)/)
})

test('mobile login returns a signed token accepted as a bearer session', async () => {
  const endpoint = await flat('server/api/auth/mobile-login.post.ts')
  assert.match(endpoint, /sessionTokenFor\(user, version\)/)
  assert.match(endpoint, /loginAccount\(email, password\)/)
  assert.match(endpoint, /enforceRateLimit\(event, 'mobile-login'/)

  const oauth = await read('server/utils/oauth.ts')
  assert.match(oauth, /authorization\.toLowerCase\(\)\.startsWith\('bearer '\)/)
  assert.match(oauth, /const raw = bearer \|\| getCookie\(event, sessionCookie\)/)
  assert.match(oauth, /export function sessionTokenFor\(profile: OAuthProfile, sessionVersion = 0\): string/)
})

test('client treats a revoked cookie as signed out and can sign out everywhere', async () => {
  const store = await flat('stores/auth.store.ts')

  assert.match(store, /function isUnauthorizedError/)
  assert.match(store, /status === 401/)
  assert.match(store, /async function logoutEverywhere/)
  assert.match(store, /getBackendUrl\('\/api\/auth\/logout-all'\)/)
  assert.match(store, /logoutEverywhere,/)

  const storeSource = await read('stores/auth.store.ts')
  assert.match(storeSource, /logoutEverywhere/)
})

test('cloud identity is cleared when its session cannot be verified', async () => {
  const store = await read('stores/auth.store.ts')
  const init = store.match(
    /async function init\(options: \{ force\?: boolean \} = \{\}\) \{[\s\S]*?\n\s{4}\}/
  )?.[0]
  assert.ok(init, 'auth init implementation must remain inspectable')
  const transientFailure = init.match(/} catch \(error\) \{([\s\S]*?)\n\s{6}\}/)?.[1]
  assert.ok(transientFailure, 'auth init must handle session lookup failures')
  assert.match(transientFailure, /authMode\.value === 'cloud' && isAuthenticated\.value/)
  assert.match(transientFailure, /clearCloudSession\(\)/)

  const verify = store.match(
    /async function verifySessionIdentity\(expectedUserId: string\): Promise<boolean> \{[\s\S]*?\n\s{4}\}/
  )?.[0]
  assert.ok(verify, 'cloud sync must expose identity verification')
  assert.match(verify, /session\.user\.id !== expectedUserId/)
  assert.match(verify, /clearCloudSession\(\)/)

  const app = await read('app.vue')
  assert.match(app, /await authStore\.init\(\{ force: true \}\)/)
  const online = app.match(/async function handleOnline\(\) \{[\s\S]*?\n\}/)?.[0]
  assert.ok(online, 'online handler must remain inspectable')
  assert.match(online, /authStore\.init\(\{ force: true \}\)/)
  assert.ok(
    online.indexOf('await authStore.init') < online.indexOf('syncToCloud'),
    'online sync must wait for session verification'
  )
})

test('session lifetime is documented in both env templates', async () => {
  for (const path of ['.env.example', 'deploy/.env.production.example']) {
    const source = await read(path)
    assert.match(source, /AUTH_SESSION_DAYS=14/, `${path} must document AUTH_SESSION_DAYS`)
  }
})
