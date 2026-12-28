import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (relativePath) => readFile(join(root, relativePath), 'utf8')

test('runtime secrets stay private and are never exposed publicly', async () => {
  const config = await read('nuxt.config.ts')
  const publicBlock = config.match(/public:\s*\{[\s\S]*?\n\s*\},/)?.[0] || ''

  for (const secret of [
    'authSessionSecret',
    'googleClientSecret',
    'yandexClientSecret',
    'robokassaPassword2',
    'smtpPassword',
    'databaseUrl',
  ]) {
    assert.match(config, new RegExp(secret))
    assert.doesNotMatch(publicBlock, new RegExp(secret))
  }

  assert.match(publicBlock, /webAppUrl/)
  assert.doesNotMatch(publicBlock, /ClientSecret|Password|databaseUrl|authSession/)
})

test('API responses disable caching and sniffing', async () => {
  const config = await read('nuxt.config.ts')
  assert.match(config, /'\/api\/\*\*'/)
  assert.match(config, /'cache-control': 'no-store'/)
  assert.match(config, /'x-content-type-options': 'nosniff'/)
})

test('CORS allowlist is restricted by configured origins and environment', async () => {
  const cors = await read('server/middleware/cors.ts')
  const originPolicy = await read('server/utils/webOriginPolicy.ts')
  assert.match(originPolicy, /http:\/\/localhost/)
  assert.match(cors, /allowedWebOrigins/)
  assert.match(cors, /process\.env\.NODE_ENV === 'production'/)
  assert.doesNotMatch(cors, /capacitor:\/\//)
  assert.match(cors, /access-control-allow-credentials',\s*'true'/)
  assert.match(cors, /access-control-allow-methods',\s*'GET,POST,PUT,PATCH,DELETE,OPTIONS'/)
  assert.match(cors, /access-control-allow-headers',\s*'content-type,authorization'/)
  assert.match(cors, /access-control-allow-headers',\s*'content-type,authorization,x-attachment-offset,' \+ SHARED_EXPECTED_ACCOUNT_HEADER/)
  assert.match(cors, /event\.method === 'OPTIONS'/)
  assert.match(cors, /setResponseStatus\(event, 204\)/)
  assert.doesNotMatch(cors, /\*/)
})

test('oauth session cookies are httpOnly with lax sameSite and signed HMAC', async () => {
  const oauth = await read('server/utils/oauth.ts')
  assert.match(oauth, /httpOnly:\s*true/)
  assert.match(oauth, /sameSite:\s*'lax'/)
  assert.match(oauth, /secure/)
  assert.match(oauth, /timingSafeEqual/)
  assert.match(oauth, /assertStrongSessionSecret\(useRuntimeConfig\(\)\.authSessionSecret\)/)
  assert.match(oauth, /createHmac\('sha256'/)
  assert.match(oauth, /cof_auth_session|sessionCookie/)
})

test('cloud sync requires a session and ignores client-spoofed userId', async () => {
  const syncGet = await read('server/api/sync.get.ts')
  const syncPost = await read('server/api/sync.post.ts')
  const backupPost = await read('server/api/backup.post.ts')
  const backupRestore = await read('server/api/backup/restore.post.ts')
  const boardsGet = await read('server/api/boards/index.get.ts')
  const boardsJoin = await read('server/api/boards/join.post.ts')

  assert.match(syncGet, /isDatabaseConfigured\(\) && !session/)
  assert.match(syncGet, /statusCode: 401/)
  assert.match(syncGet, /readOAuthSession/)
  assert.match(syncPost, /isDatabaseConfigured\(\) && !session/)
  assert.match(syncPost, /statusCode: 401/)
  assert.match(syncPost, /payload\.userId !== session\.id/)
  assert.match(syncPost, /payload\.userId = session\.id/)
  assert.match(syncGet, /requestedUserId !== undefined && requestedUserId !== session\.id/)
  assert.match(backupPost, /statusCode: 401/)
  assert.match(backupPost, /saveUserBackup\(session\.id/)
  assert.match(backupRestore, /statusCode: 401/)
  assert.match(backupRestore, /writeSyncState/)
  assert.match(backupRestore, /userId: session\.id/)
  assert.match(backupRestore, /from '\.\.\/\.\.\/utils\/backupStorage'/)
  assert.match(backupRestore, /from '\.\.\/\.\.\/utils\/authStorage'/)
  assert.match(boardsGet, /requireAuthSession/)
  assert.match(boardsJoin, /requireAuthSession/)
  assert.match(await read('server/api/friends/search.get.ts'), /requireAuthSession/)
  assert.match(await read('server/api/friends/request.post.ts'), /enforceRateLimit/)
})


test('auth and payment endpoints enforce rate limits', async () => {
  const files = {
    register: await read('server/api/auth/register.post.ts'),
    login: await read('server/api/auth/login.post.ts'),
    verify: await read('server/api/auth/email-verification/verify.post.ts'),
    resend: await read('server/api/auth/email-verification/resend.post.ts'),
    resetRequest: await read('server/api/auth/password-reset/request.post.ts'),
    resetConfirm: await read('server/api/auth/password-reset/confirm.post.ts'),
    subscription: await read('server/api/subscription/status.get.ts'),
    syncPost: await read('server/api/sync.post.ts'),
    syncGet: await read('server/api/sync.get.ts'),
  }

  for (const [name, source] of Object.entries(files)) {
    assert.match(source, /enforceRateLimit/, `${name} missing rate limit`)
  }

  assert.match(files.register, /enforceRateLimit\(event, 'register', 5,/)
  assert.match(files.login, /enforceRateLimit\(event, 'login', 10,/)

  const subscriptionStorage = await read('server/utils/subscriptionStorage.ts')
  assert.match(subscriptionStorage, /verifyRobokassaSignature/)
  assert.match(subscriptionStorage, /timingSafeEqual/)
})

test('spam-prone auth endpoints verify the Turnstile token server side', async () => {
  const turnstile = await read('server/utils/turnstile.ts')
  assert.match(
    turnstile,
    /https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/siteverify/
  )
  assert.match(turnstile, /secret/)
  assert.match(turnstile, /remoteip/)
  assert.match(turnstile, /payload\.success === true/)
  assert.match(turnstile, /if \(!secret \|\| !getSiteKey\(\)\) return/)

  const guarded = {
    register: await read('server/api/auth/register.post.ts'),
    login: await read('server/api/auth/login.post.ts'),
    resend: await read('server/api/auth/email-verification/resend.post.ts'),
    resetRequest: await read('server/api/auth/password-reset/request.post.ts'),
  }

  for (const [name, source] of Object.entries(guarded)) {
    assert.match(
      source,
      /await assertHuman\(event, body\?\.turnstileToken\)/,
      `${name} missing captcha check`
    )
  }
})

test('turnstile secret stays server side while the site key is public', async () => {
  const config = await read('nuxt.config.ts')
  const publicBlock = config.match(/public:\s*\{[\s\S]*?\n\s*\},/)?.[0] || ''

  assert.match(config, /turnstileSecretKey: process\.env\.TURNSTILE_SECRET_KEY/)
  assert.doesNotMatch(publicBlock, /turnstileSecretKey/)
  assert.match(publicBlock, /turnstileSiteKey/)

  const widget = await read('components/auth/AuthTurnstile.vue')
  assert.doesNotMatch(widget, /TURNSTILE_SECRET|turnstileSecretKey/)
})

test('auth forms send a fresh captcha token with every attempt', async () => {
  const panel = await read('components/auth/AuthPanel.vue')

  const widget = await read('components/auth/AuthTurnstile.vue')
  assert.match(widget, /appearance: 'interaction-only',/)
  assert.equal((panel.match(/<AuthTurnstile v-if="captchaRequested" v-model="turnstileToken" \/>/g) ?? []).length, 3)
  for (const action of ['submit', 'requestPasswordReset', 'resendEmailVerification']) {
    assert.ok(panel.includes('if (missingCaptcha(' + action + ')) return'))
  }
  assert.match(panel, /turnstileToken: turnstileToken\.value/)
  assert.match(panel, /captchaRequested\.value = false\s+turnstileToken\.value = ''/)
  assert.match(panel, /refreshCaptcha\(\)/)

  const store = await read('stores/auth.store.ts')
  assert.match(store, /body: \{ email, password, turnstileToken \}/)
  assert.match(store, /turnstileToken,/)
  assert.match(store, /getCaptchaErrorMessage\(error\)/)
})

test('password hashing and robokassa verification use timing-safe compares', async () => {
  const authStorage = await read('server/utils/authStorage.ts')
  const subscription = await read('server/utils/subscriptionStorage.ts')

  assert.match(authStorage, /scryptSync/)
  assert.match(authStorage, /timingSafeEqual/)
  assert.match(subscription, /createHash\(algorithm\)/)
  assert.match(subscription, /timingSafeEqual/)
  assert.match(subscription, /startsWith\('shp_'\)/)
  assert.match(subscription, /password2/)
})

test('templates avoid v-html of arbitrary markup', async () => {
  const { readdir } = await import('node:fs/promises')
  const ignored = new Set(['.git', '.nuxt', '.output', 'node_modules', 'test-results', '.build-temp'])
  const allowedVHtml = new Set([
    join(root, 'components', 'ui', 'forms', 'AppNoteContent.vue'),
  ])
  const offenders = []

  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (ignored.has(entry.name)) continue
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        await walk(path)
        continue
      }
      if (!entry.name.endsWith('.vue')) continue
      const content = await readFile(path, 'utf8')
      if (/\bv-html\b/.test(content) && !allowedVHtml.has(path)) offenders.push(path)
    }
  }

  await walk(root)
  assert.deepEqual(offenders, [])

  const noteContent = await read('components/ui/forms/AppNoteContent.vue')
  const noteMarkup = await read('utils/noteMarkup.ts')
  assert.match(noteContent, /noteToHtml/)
  assert.match(noteMarkup, /export function escapeNoteHtml/)
  assert.match(noteMarkup, /escapeNoteHtml\(value\)/)
})

test('middleware allows demo mode and protects private routes', async () => {
  const middleware = await read('middleware/entry.global.ts')
  assert.match(middleware, /accessMode === 'demo'/)
  assert.match(middleware, /!isAuthenticated && !isDemo && !isPublicRoute/)
  assert.match(middleware, /to\.query\.oauth === 'success'/)
  assert.match(middleware, /navigateTo\('\/auth'[^)]*\)/)
  for (const route of ['/privacy', '/terms', '/support', '/auth', '/register', '/onboarding']) {
    assert.match(middleware, new RegExp(route.replace('/', '\\/')))
  }
})

test('shared board expected-account binding is a scoped consistency check and CORS allows only its header', async () => {
  const auth = await read('server/utils/boardAuth.ts')
  const cors = await read('server/middleware/cors.ts')
  assert.match(auth, /isSharedBoardApiPath\(event.path\)/)
  assert.match(auth, /expected !== undefined && expected !== session.id/)
  assert.match(auth, /statusCode: 409[\s\S]{0,100}SHARED_ACCOUNT_MISMATCH/)
  assert.match(auth, /headerCount > 1/)
  assert.match(auth, /isSharedBoardLivePath\(event.path\)/)
  const scopedBranch = cors.match(/else if \(isTimiAccountBindingPath\(event\.path\) \|\| isSharedBoardApiPath\(event\.path\) \|\| \[([^\]]+)\]\.includes\(event\.path\.split\('\?'\)\[0\] \|\| ''\)\) \{\s*setHeader\(event, 'access-control-allow-headers', 'content-type,authorization,' \+ SHARED_EXPECTED_ACCOUNT_HEADER\)\s*\} else \{\s*setHeader\(event, 'access-control-allow-headers', 'content-type,authorization'\)/)
  assert.ok(scopedBranch, 'expected-account header must use exact path membership and not be in the default branch')
  const paths = scopedBranch[1].split(',').map(path => path.trim())
  for (const route of ['/api/auth/account', '/api/backup', '/api/backup/restore', '/api/reminders', '/api/reminders/action', '/api/notifications', '/api/notifications/read', '/api/notifications/rules']) {
    assert.ok(paths.includes("'" + route + "'"), 'missing exact scoped path: ' + route)
  }
  assert.ok(paths.every(path => /^'\/api\/[a-z/-]+'$/.test(path)), 'scope must contain only explicit API paths')
  assert.match(cors, /'\/api\/backup', '\/api\/backup\/restore'/)
})
