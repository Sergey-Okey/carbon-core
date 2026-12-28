import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { createApp, createError, createRouter, defineEventHandler, toNodeListener } from 'h3'
import { createJiti } from 'jiti'
import pg from 'pg'

const databaseUrl = process.env.COF_TEST_POSTGRES_URL

test('real PostgreSQL billing lifecycle: duplicate invoices, verified access and isolated billing outage', { skip: !databaseUrl }, async t => {
  const url = new URL(databaseUrl)
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
  assert.match(url.pathname, /^\/cof_(?:timi_)?test(?:_[a-z0-9]+)?$/)
  // The temporary table rename below must never touch other test files' schema.
  const schema = 'billing_test_' + randomBytes(10).toString('hex')
  const setupPool = new pg.Pool({ connectionString: databaseUrl })
  await setupPool.query('CREATE SCHEMA "' + schema + '"')
  await setupPool.end()
  url.searchParams.set('options', '-c search_path=' + schema)

  const original = {
    config: globalThis.useRuntimeConfig, handler: globalThis.defineEventHandler,
    error: globalThis.createError, fetch: globalThis.fetch,
  }
  const oldTurnstileSecret = process.env.TURNSTILE_SECRET_KEY
  const oldTurnstileSite = process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY
  Object.assign(process.env, { TURNSTILE_SECRET_KEY: '', NUXT_PUBLIC_TURNSTILE_SITE_KEY: '' })
  const runtime = {
    runtimeMode: 'production', databaseUrl: url.href,
    authSessionSecret: randomBytes(48).toString('hex'), subscriptionOwnerAccountId: '',
    robokassaHostedEnabled: '', turnstileSecretKey: '',
    // Whitespace overrides any inherited mail configuration, then trims to empty.
    smtpHost: ' ', smtpUser: ' ', smtpPassword: ' ', smtpFrom: ' ', smtpApiKey: ' ',
    public: { webAppUrl: 'http://127.0.0.1', turnstileSiteKey: '' },
  }
  Object.assign(globalThis, {
    useRuntimeConfig: () => runtime, defineEventHandler, createError,
    fetch: () => { throw new Error('No external network in billing lifecycle regression') },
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
    ['post', '/api/auth/mobile-oauth', '../server/api/auth/mobile-oauth.post.ts'],
    ['post', '/api/auth/email-verification/verify', '../server/api/auth/email-verification/verify.post.ts'],
    ['get', '/api/auth/session', '../server/api/auth/session.get.ts'],
    ['patch', '/api/auth/account', '../server/api/auth/account.patch.ts'],
    ['get', '/api/subscription/status', '../server/api/subscription/status.get.ts'],
    ['get', '/api/ai/demo-quota', '../server/api/ai/demo-quota.get.ts'],
    ['get', '/api/ai/vision', '../server/api/ai/vision.get.ts'],
  ]) router[method](path, (await jiti.import(source)).default)
  app.use(router)
  const server = createServer(toNodeListener(app))
  t.after(async () => {
    db.resetDatabasePool()
    Object.assign(globalThis, {
      useRuntimeConfig: original.config, defineEventHandler: original.handler,
      createError: original.error, fetch: original.fetch,
    })
    if (oldTurnstileSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY
    else process.env.TURNSTILE_SECRET_KEY = oldTurnstileSecret
    if (oldTurnstileSite === undefined) delete process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY
    else process.env.NUXT_PUBLIC_TURNSTILE_SITE_KEY = oldTurnstileSite
    if (server.listening) await new Promise(resolve => server.close(resolve))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const auth = await jiti.import('../server/utils/authStorage.ts')
  // Initialize the isolated users table first. Other sequential fixtures can
  // already have created public.cof_users; ensureAllSchemas has a public-schema
  // migration guard and must not try to ALTER an absent table in our search path.
  await assert.rejects(auth.getAccountById('billing-fixture-unregistered'), { statusCode: 404 })
  const { ensureAllSchemas } = await jiti.import('../server/utils/ensureSchema.ts')
  await ensureAllSchemas()
  const billing = await jiti.import('../server/utils/subscriptionStorage.ts')
  const entitlement = await jiti.import('../server/utils/subscriptionEntitlement.ts')
  const { createMobileHandoffToken } = await jiti.import('../server/utils/oauth.ts')
  const sql = db.getDatabase()
  assert.equal((await sql`SELECT current_schema() AS name`)[0].name, schema)
  async function call(path, { method = 'GET', body, authorization, cookie, expectedAccount } = {}) {
    const response = await original.fetch(origin + path, {
      method,
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}), ...(cookie ? { cookie } : {}), ...(expectedAccount ? {'X-COF-Expected-Account':expectedAccount} : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return {
      status: response.status, data: await response.json(),
      cookie: response.headers.getSetCookie().map(s => s.split(';')[0]).join('; '),
    }
  }
  function ok(result, context) {
    assert.equal(result.status, 200, context + ': ' + JSON.stringify(result.data).slice(0, 400))
    return result
  }
  async function pendingFixture(label) {
    const email = 'billing-' + label.toLowerCase().replaceAll(' ', '-') + '-' + randomUUID() + '@example.invalid'
    const password = 'Test-only-' + randomBytes(12).toString('hex')
    const pending = await auth.createPendingRegistration(email, password, label, 'test-terms')
    return { email, password, code: pending.code }
  }
  async function register(label) {
    const fixture = await pendingFixture(label)
    const result = ok(await call('/api/auth/email-verification/verify', {
      method: 'POST', body: { email: fixture.email, code: fixture.code },
    }), 'registration')
    assert.ok(result.cookie)
    return { ...fixture, user: result.data.user, cookie: result.cookie }
  }
  const free = await register('Free')
  const paid = await register('Paid')
  const status = cookie => call('/api/subscription/status', { cookie })
  assert.equal(ok(await status(free.cookie), 'free entitlement').data.active, false)
  assert.equal(ok(await status(paid.cookie), 'new paid candidate').data.active, false)
  // Configure a synthetic integration, never a provider transaction.
  runtime.robokassaHostedEnabled='1'
  runtime.robokassaPassword2='fixture-only-not-a-real-key'
  runtime.robokassaHostedCheckoutUrl='https://auth.robokassa.ru/RecurringSubscriptionPage/Subscription/Subscribe?SubscriptionId=a1234567-89ab-cdef-0123-456789abcdef'
  assert.equal((await billing.checkHostedCheckoutReadiness()).available,false)
  assert.equal((await billing.checkHostedCheckoutReadiness(free.user.id)).available,false)
  runtime.robokassaHostedKnownPlanIds='a1234567-89ab-cdef-0123-456789abcdef'
  assert.equal((await billing.checkHostedCheckoutReadiness()).available,true)
  assert.equal((await billing.checkHostedCheckoutReadiness(free.user.id)).available,true)
  assert.equal((await billing.checkHostedCheckoutReadiness('missing-user')).available,false)
  await sql`UPDATE cof_users SET email_verified_at = NULL WHERE id = ${free.user.id}`
  assert.equal((await billing.checkHostedCheckoutReadiness(free.user.id)).requiresVerifiedEmail,true)
  assert.equal((await billing.checkHostedCheckoutReadiness(free.user.id)).available,false)
  await sql`UPDATE cof_users SET email_verified_at = NOW() WHERE id = ${free.user.id}`


  const payment = { email: paid.email.toUpperCase(), invoiceId: '981001', outSum: '250.00', raw: {} }
  await billing.recordRobokassaPayment(payment)
  const paymentRow = async () => (await sql`
    SELECT email, paid_at, expires_at, status, expires_at = paid_at + INTERVAL '1 month' AS full_month
    FROM cof_subscriptions WHERE invoice_id = ${payment.invoiceId}
  `)[0]
  const before = await paymentRow()
  assert.equal(before.email, paid.email)
  assert.equal(before.full_month, true)
  await Promise.all(Array.from({ length: 8 }, () => billing.recordRobokassaPayment(payment)))
  await assert.rejects(billing.recordRobokassaPayment({ ...payment, email: free.email }), { statusCode: 409 })
  await assert.rejects(billing.recordRobokassaPayment({ ...payment, outSum: '500.00' }), { statusCode: 409 })
  assert.deepEqual(await paymentRow(), before, 'identical deliveries cannot move payment or expiry')
  assert.equal(Number((await sql`SELECT count(*) AS count FROM cof_subscriptions`)[0].count), 1)
  assert.equal(ok(await status(paid.cookie), 'paid entitlement').data.active, true)
  assert.equal(ok(await status(free.cookie), 'other verified user').data.active, false)
  await sql`UPDATE cof_users SET email_verified_at = NULL WHERE id = ${paid.user.id}`
  assert.equal((await billing.getActiveSubscription(paid.email)).active, false, 'unverified email cannot claim subscription')
  await sql`UPDATE cof_users SET email_verified_at = NOW() WHERE id = ${paid.user.id}`
  await sql`UPDATE cof_subscriptions SET expires_at = NOW() - INTERVAL '1 second' WHERE invoice_id = ${payment.invoiceId}`
  assert.equal(ok(await status(paid.cookie), 'expired entitlement').data.active, false)
  await sql`UPDATE cof_subscriptions SET status = 'cancelled', expires_at = NOW() + INTERVAL '1 day' WHERE invoice_id = ${payment.invoiceId}`
  assert.equal(ok(await status(paid.cookie), 'non-active stored payment').data.active, false)
  await sql`UPDATE cof_subscriptions SET status = 'active', expires_at = ${before.expires_at} WHERE invoice_id = ${payment.invoiceId}`
  assert.equal(ok(await status(paid.cookie), 'restored active fixture').data.active, true)
  await entitlement.requireActorSubscription(paid.user.id)
  await assert.rejects(entitlement.requireActorSubscription(free.user.id), { statusCode: 403 })

  // Simulate a table-specific outage after billing schema initialization. All
  // account/session data remain healthy, and only this synthetic schema is renamed.
  await sql`ALTER TABLE cof_subscriptions RENAME TO cof_subscriptions_unavailable`
  try {
    assert.equal((await billing.checkHostedCheckoutReadiness()).available,false)
    const during = await pendingFixture('During outage')
    const login = await call('/api/auth/login', { method: 'POST', body: { email: free.email, password: free.password } })
    const mobile = await call('/api/auth/mobile-login', { method: 'POST', body: { email: free.email, password: free.password } })
    const handoff = createMobileHandoffToken(free.user, await auth.getAccountSessionVersion(free.user.id))
    const mobileOAuth = await call('/api/auth/mobile-oauth', { method: 'POST', body: { handoff } })
    const session = await call('/api/auth/session', { cookie: free.cookie })
    const profile = await call('/api/auth/account', { method: 'PATCH', cookie: free.cookie, expectedAccount:free.user.id, body: { name: 'Updated free fixture' } })
    const registration = await call('/api/auth/email-verification/verify', {
      method: 'POST', body: { email: during.email, code: during.code },
    })
    const paidStatus = await status(paid.cookie)
    const freeStatus = await status(free.cookie)
    const quota = await call('/api/ai/demo-quota', { cookie: paid.cookie })
    const vision = await call('/api/ai/vision', { cookie: paid.cookie })
    t.diagnostic('Billing outage: ' + JSON.stringify(Object.fromEntries(
      Object.entries({ login, mobile, mobileOAuth, session, profile, registration, paidStatus, freeStatus, quota, vision })
        .map(([label, result]) => [label, result.status]),
    )))
    // Account routes still complete, without treating workspace access as paid access.
    for (const [label, result] of Object.entries({ login, mobile, mobileOAuth, session, profile, registration })) {
      assert.deepEqual(ok(result, label).data.subscription, { active: true, expiresAt: '' })
      assert.ok(result.data.user.id)
    }
    assert.ok(registration.cookie)
    assert.equal(profile.data.user.name, 'Updated free fixture')
    for (const [label, result] of Object.entries({ paidStatus, freeStatus, quota, vision })) {
      assert.equal(result.status, 503, label + ' must not claim free or paid entitlement while billing is unavailable')
    }
    await assert.rejects(entitlement.requireActorSubscription(paid.user.id), { statusCode: 503 })
  } finally {
    await sql`ALTER TABLE cof_subscriptions_unavailable RENAME TO cof_subscriptions`
  }
  assert.equal(ok(await status(paid.cookie), 'recovered paid entitlement').data.active, true)
  assert.equal(ok(await status(free.cookie), 'recovered free entitlement').data.active, false)
})
