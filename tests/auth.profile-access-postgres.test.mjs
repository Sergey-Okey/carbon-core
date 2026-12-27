import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createApp, createError, createRouter, defineEventHandler, toNodeListener } from 'h3'
import { createJiti } from 'jiti'

const databaseUrl = process.env.COF_TEST_POSTGRES_URL

test('free account profile update preserves workspace access, while verified billing remains false', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  assert.match(url.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  const original = { config: globalThis.useRuntimeConfig, handler: globalThis.defineEventHandler, error: globalThis.createError, fetch: globalThis.fetch }
  const oldTurnstileSecret = process.env.TURNSTILE_SECRET_KEY
  const oldTurnstileSite = process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY
  Object.assign(process.env, { TURNSTILE_SECRET_KEY: '', NUXT_PUBLIC_TURNSTILE_SITE_KEY: '' })
  const runtime = {
    runtimeMode: 'production', databaseUrl, authSessionSecret: randomBytes(48).toString('hex'),
    subscriptionOwnerAccountId: '', robokassaHostedEnabled: '', turnstileSecretKey: '',
    public: { webAppUrl: 'http://127.0.0.1', turnstileSiteKey: '' },
  }
  Object.assign(globalThis, { useRuntimeConfig: () => runtime, defineEventHandler, createError,
    fetch: () => { throw new Error('No external network in account access regression') },
  })
  const root = fileURLToPath(new URL('../', import.meta.url))
  const jiti = createJiti(import.meta.url, { alias: { '~': root, '@': root } })
  const db = await jiti.import('../server/utils/database.ts')
  const app = createApp()
  app.use((await jiti.import('../server/middleware/04-session-guard.ts')).default)
  const router = createRouter()
  for (const [method, path, source] of [
    ['post', '/api/auth/login', '../server/api/auth/login.post.ts'],
    ['post', '/api/auth/mobile-login', '../server/api/auth/mobile-login.post.ts'],
    ['get', '/api/auth/session', '../server/api/auth/session.get.ts'],
    ['patch', '/api/auth/account', '../server/api/auth/account.patch.ts'],
    ['delete', '/api/auth/account', '../server/api/auth/account.delete.ts'],
    ['get', '/api/subscription/status', '../server/api/subscription/status.get.ts'],
    ['post', '/api/sync', '../server/api/sync.post.ts'],
    ['get', '/api/sync', '../server/api/sync.get.ts'],
  ]) router[method](path, (await jiti.import(source)).default)
  app.use(router)
  const server = createServer(toNodeListener(app))
  t.after(async () => {
    db.resetDatabasePool()
    globalThis.useRuntimeConfig = original.config
    globalThis.defineEventHandler = original.handler
    globalThis.createError = original.error
    globalThis.fetch = original.fetch
    if (oldTurnstileSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
    else process.env.TURNSTILE_SECRET_KEY = oldTurnstileSecret
    if (oldTurnstileSite === undefined) delete process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY
    else process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY = oldTurnstileSite
    if (server.listening) await new Promise(resolve => server.close(resolve))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const { ensureAllSchemas } = await jiti.import('../server/utils/ensureSchema.ts')
  await ensureAllSchemas()
  const auth = await jiti.import('../server/utils/authStorage.ts')
  const email = `profile-${randomUUID()}@example.invalid`
  const password = 'Test-only-' + randomBytes(12).toString('hex')
  const pending = await auth.createPendingRegistration(email, password, 'Fixture user', 'test-terms')
  const user = await auth.verifyEmailCode(email, pending.code)
  async function call(path, { method = 'GET', body, authorization, cookie, expectedAccount, expectedStatus = 200 } = {}) {
    const response = await original.fetch(origin + path, {
      method,
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}), ...(cookie ? { cookie } : {}), ...(expectedAccount ? {'X-COF-Expected-Account':expectedAccount} : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = await response.json()
    assert.equal(response.status, expectedStatus, path + ': ' + JSON.stringify(data).slice(0, 400))
    return { data, cookie: response.headers.getSetCookie().map(s => s.split(';')[0]).join('; ') }
  }
  const login = await call('/api/auth/login', { method: 'POST', body: { email, password } })
  assert.equal(login.data.subscription.active, true, 'registered free account can persist its workspace')
  assert.ok(login.cookie)
  const billing = await call('/api/subscription/status', { cookie: login.cookie })
  assert.equal(billing.data.active, false, 'free account is not entitled to paid features')
  const profile = await call('/api/auth/account', { method: 'PATCH', cookie: login.cookie, expectedAccount:user.id, body: { name: 'Updated fixture' } })
  assert.equal(profile.data.user.name, 'Updated fixture')
  assert.deepEqual(profile.data.subscription, { active: true, expiresAt: '' }, 'PATCH uses same workspace access response as login/session')
  assert.ok(profile.cookie)
  const refreshed = await call('/api/auth/session', { cookie: profile.cookie })
  assert.equal(refreshed.data.subscription.active, true)
  assert.equal(refreshed.data.user.id, user.id)
  assert.equal((await call('/api/subscription/status', { cookie: profile.cookie })).data.active, false)
  // Old native clients continue to carry the session bearer token after editing profile.
  const mobile = await call('/api/auth/mobile-login', { method: 'POST', body: { email, password } })
  assert.equal(mobile.data.subscription.active, true)
  assert.equal(typeof mobile.data.session, 'string')
  const authorization = 'Bearer ' + mobile.data.session
  const mobileProfile = await call('/api/auth/account', { method: 'PATCH', authorization, body: { name: 'Mobile fixture' } })
  assert.equal(mobileProfile.data.subscription.active, true)
  assert.equal((await call('/api/auth/session', { authorization })).data.user.name, 'Mobile fixture')
  // Native authentication remains compatible; writes require the v2 CAS proof,
  // while the legacy bare-state GET remains available.
  // Existing OAuth session stays signed while its provider-verified email changes.
  // The old cookie and bearer must not write the obsolete verified identity back.
  const oauth = await jiti.import('../server/utils/oauth.ts')
  const { TERMS_VERSION } = await jiti.import('../shared/legal.ts')
  const providerProfile = { id: 'google:' + randomUUID(), provider: 'google', name: 'OAuth fixture', avatar: '', email: 'old-' + randomUUID() + '@example.invalid' }
  const createdOAuth = await auth.upsertOAuthAccount(providerProfile, TERMS_VERSION)
  const staleAuthorization = 'Bearer ' + oauth.sessionTokenFor(createdOAuth.user, await auth.getAccountSessionVersion(createdOAuth.user.id))
  const staleCookie = (await call('/api/auth/account', {method:'PATCH', authorization:staleAuthorization, body:{name:'First fixture'}})).cookie
  const newEmail = 'new-' + randomUUID() + '@example.invalid'
  const updatedOAuth = await auth.upsertOAuthAccount({...providerProfile,email:newEmail}, TERMS_VERSION)
  assert.equal(updatedOAuth.user.id,createdOAuth.user.id)
  for(const credentials of [{authorization:staleAuthorization},{cookie:staleCookie,expectedAccount:createdOAuth.user.id}]) {
    await call('/api/auth/account', {...credentials,method:'PATCH',body:{email:providerProfile.email,name:'Must not change'},expectedStatus:400})
    const after = await auth.getAccountById(createdOAuth.user.id)
    assert.equal(after.email,newEmail)
    assert.equal(after.name,providerProfile.name)
  }
  const nameOnly = await call('/api/auth/account', {authorization:staleAuthorization,method:'PATCH',body:{name:'Safe update'}})
  assert.equal(nameOnly.data.user.email,newEmail)
  assert.equal((await auth.getAccountById(createdOAuth.user.id)).name,'Safe update')
  const snapshot = { branches: { boards: [{ id: randomUUID(), name: 'Synthetic board', revision: 1, branches: [], edges: [] }] }, tasks: { tasks: [] } }
  const baseline = await call('/api/sync?protocol=2', { authorization })
  const persisted = await call('/api/sync', { method: 'POST', authorization, body: { userId: user.id, ...snapshot, baseFingerprint: baseline.data.baseFingerprint } })
  assert.equal(persisted.data.persisted, true)
  assert.deepEqual((await call('/api/sync', { authorization })).data, snapshot)
  // The stale tab displays A, but the browser cookie now belongs to B.
  const secondId=createdOAuth.user.id
  await call('/api/auth/account',{method:'DELETE',cookie:staleCookie,expectedAccount:user.id,expectedStatus:409})
  await call('/api/auth/account',{method:'DELETE',cookie:staleCookie,expectedStatus:409})
  await call('/api/auth/account',{method:'DELETE',cookie:staleCookie,expectedAccount:'invalid,duplicate',expectedStatus:400})
  await call('/api/auth/account',{method:'PATCH',cookie:staleCookie,expectedAccount:user.id,body:{name:'Wrong user'},expectedStatus:409})
  assert.equal((await auth.getAccountById(secondId)).name,'Safe update')
  assert.equal((await auth.getAccountById(user.id)).id,user.id)
  await call('/api/auth/account',{method:'DELETE',cookie:staleCookie,expectedAccount:secondId})
  await assert.rejects(auth.getAccountById(secondId),{statusCode:404})
  assert.equal((await auth.getAccountById(user.id)).id,user.id)

})
