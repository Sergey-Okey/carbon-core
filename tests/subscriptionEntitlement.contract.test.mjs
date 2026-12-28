import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8')

test('premium checks resolve the current actor and do not accept an email from the request', async () => {
  const status = await read('server/api/subscription/status.get.ts')
  const helper = await read('server/utils/subscriptionEntitlement.ts')
  assert.match(status, /requireAuthSession\(event\)/)
  assert.match(status, /getActorSubscription\(session\.id\)/)
  assert.doesNotMatch(status, /getQuery|readBody/)
  assert.match(helper, /getAccountById\(actorId\)/)
  assert.match(helper, /getActiveSubscription\(account\.email\)/)
  assert.match(helper, /SUBSCRIPTION_REQUIRED/)
})

test('all collaborative access grant entry points require premium; readers and removals do not', async () => {
  for (const route of ["index.post.ts","[id].put.ts","join.post.ts","[id]/invite.post.ts","[id]/invite-friend.post.ts","invites/[id].post.ts","[id]/members/[userId].patch.ts"]) {
    const source = await read('server/api/boards/' + route)
    assert.match(source, /await requireActorSubscription\(session\.id\)/, route)
  }
  for (const route of ['index.get.ts', '[id].get.ts', '[id].delete.ts', '[id]/members/[userId].delete.ts', 'invites/[id].delete.ts']) {
    assert.doesNotMatch(await read('server/api/boards/' + route), /requireActorSubscription/, route)
  }
})

test('Timi free usage is scoped to the authenticated actor; media stays premium', async () => {
  const app = await read('server/api/ai/act.post.ts')
  assert.match(app, /const paid = session \? \(await getActorSubscription\(session\.id\)\)\.active : false/)
  assert.match(app, /withTimiDemoQuota\(event, respond, session\?\.id\)/)
  assert.match(app, /if \(voiceInput && !paid\) throw createError/)
  assert.doesNotMatch(await read('server/api/ai/landing.post.ts'), /requireActorSubscription/)
})

test('personal permanent access is a private runtime account id, not a payment or email exception', async () => {
  const helper = await read('server/utils/subscriptionEntitlement.ts')
  const config = await read('nuxt.config.ts')
  const client = await read('composables/useSubscriptionAccess.ts')
  assert.match(helper, /account\.id === actorId && actorId === ownerId/)
  assert.match(helper, /active: true, expiresAt: '', permanent: true/)
  assert.match(config, /subscriptionOwnerAccountId: ''/)
  assert.match(client, /permanent === true \|\| Date\.parse/)
  assert.doesNotMatch(helper, /recordRobokassaPayment|insert|@/i)
})
test('only the configured actor receives the permanent grant; other actors use payment status', async () => {
  const { runInNewContext } = await import('node:vm')
  const ts = (await import('typescript')).default
  const source = await read('server/utils/subscriptionEntitlement.ts')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  let owner = 'owner-fixture'
  const lookups = []
  const exports = {}
  const modules = {
    h3: { createError: details => Object.assign(new Error(details.statusMessage), details) },
    './authStorage': { getAccountById: async id => ({ id, email: id + '@example.test' }) },
    './subscriptionStorage': {
      getActiveSubscription: async email => {
        lookups.push(email)
        return { active: email.startsWith('paid-'), expiresAt: '2027-01-20T00:00:00.000Z' }
      },
    },
  }
  runInNewContext(outputText, { exports, require: name => modules[name],
    useRuntimeConfig: () => ({ subscriptionOwnerAccountId: owner }) })
  const grant = await exports.getActorSubscription('owner-fixture')
  assert.equal(grant.active, true)
  assert.equal(grant.permanent, true)
  assert.equal(grant.expiresAt, '')
  assert.deepEqual(lookups, [])
  await assert.rejects(() => exports.requireActorSubscription('other-fixture'), { statusCode: 403 })
  assert.deepEqual(lookups, ['other-fixture@example.test'])
  await exports.requireActorSubscription('paid-fixture')
  owner = ''
  await assert.rejects(() => exports.requireActorSubscription('owner-fixture'), { statusCode: 403 })
})
test('the mobile web attachment and microphone controls use the verified billing entitlement, not account access mode', async () => {
  const panel = await read('components/ai/TimiPanel.vue')
  assert.match(panel, /const\s+\{[^}]*hasAccess:\s*hasMediaAccess[^}]*\}\s*=\s*useSubscriptionAccess\(\)/)
  assert.match(panel, /const allowMedia = computed\(\(\) =>[^\n]*hasMediaAccess\.value/)
  assert.doesNotMatch(panel, /auth\.subscription\.active/)
})

async function setupSubscriptionAccess({ initial, signedIn = true }) {
  const { runInNewContext } = await import('node:vm')
  const ts = (await import('typescript')).default
  const vue = await import('vue')
  const source = (await read('composables/useSubscriptionAccess.ts')).replaceAll('import.meta.client', 'true')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  let now = Date.parse('2026-12-27T00:00:00Z')
  let answer = () => Promise.resolve(initial)
  const fetchCalls = []
  const timers = new Map()
  let counter = 0
  const auth = vue.reactive({ isAuthenticated: signedIn, currentUser: signedIn ? { id: 'fixture' } : null })
  const states = new Map()
  const exports = {}
  const modules = {
    vue,
    '@vueuse/core': { useEventListener: () => undefined },
  }
  runInNewContext(outputText, {
    exports, require: name => modules[name],
    useAuthStore: () => auth,
    useState: (id, init) => {
      if (!states.has(id)) states.set(id, vue.ref(init()))
      return states.get(id)
    },
    Date: { now: () => now, parse: Date.parse },
    window: {
      setTimeout: (callback, delay) => (timers.set(++counter, { callback, at: now + delay }), counter),
      clearTimeout: id => timers.delete(id),
    },
    document: { hidden: false },
    $fetch: (url, options) => {
      fetchCalls.push({ url, options })
      const requestAccount = auth.currentUser?.id
      return Promise.resolve(answer()).then(result => url === '/api/subscription/status' && result && typeof result === 'object'
        ? { accountId: requestAccount, ...result } : result)
    },
  })
  const scope = vue.effectScope()
  const access = scope.run(() => exports.useSubscriptionAccess())
  async function flush() { await Promise.resolve(); await vue.nextTick(); await Promise.resolve(); await vue.nextTick() }
  await flush()
  return {
    access, auth, flush, fetchCalls, stop: () => scope.stop(),
    respond: next => { answer = next },
    advance: async ms => {
      now += ms
      for (const [id, timer] of [...timers]) {
        if (timer.at <= now) { timers.delete(id); timer.callback() }
      }
      await flush()
    },
  }
}

test('premium access expires in an open tab without requiring navigation or focus', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { active: true, expiresAt: '2026-12-27T00:00:10Z' } })
  try {
    assert.equal(fixture.access.hasAccess.value, true)
    // The renewal check may still be pending; access must not stay true meanwhile.
    fixture.respond(() => new Promise(() => {}))
    await fixture.advance(10_001)
    assert.equal(fixture.access.hasAccess.value, false)
  } finally { fixture.stop() }
})

test('a failed entitlement recheck does not continue granting paid controls from stale data', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { active: true, permanent: true, expiresAt: '' } })
  try {
    assert.equal(fixture.access.hasAccess.value, true)
    fixture.respond(() => Promise.reject(new Error('database unavailable')))
    await fixture.access.refresh(true)
    assert.equal(fixture.access.checkFailed.value, true)
    assert.equal(fixture.access.hasAccess.value, false)
    fixture.respond(() => Promise.resolve({ active: true, permanent: true, expiresAt: '' }))
    await fixture.access.refresh(true)
    assert.equal(fixture.access.hasAccess.value, true)
  } finally { fixture.stop() }
})


test('a late billing status for an old account cannot grant access to the new account', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { active: false, expiresAt: '' } })
  try {
    let finishOld
    fixture.respond(() => new Promise(resolve => { finishOld = resolve }))
    const oldRequest = fixture.access.refresh(true)
    fixture.respond(() => Promise.resolve({ active: false, expiresAt: '' }))
    fixture.auth.currentUser = { id: 'other-fixture' }
    await fixture.flush()
    finishOld({ active: true, permanent: true, expiresAt: '' })
    await oldRequest
    await fixture.flush()
    assert.equal(fixture.access.hasAccess.value, false)
  } finally { fixture.stop() }
})

test('billing availability and entitlement checks have a bounded network wait', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { active: false, expiresAt: '' } })
  try {
    const status = fixture.fetchCalls.find(call => call.url === '/api/subscription/status')
    assert.ok(status?.options?.timeout > 0 && status.options.timeout <= 15_000)
    assert.equal(status.options.retry, 0)
    fixture.auth.isAuthenticated = false
    await fixture.flush()
    const offer = fixture.fetchCalls.find(call => call.url === '/api/subscription/offer')
    assert.ok(offer?.options?.timeout > 0 && offer.options.timeout <= 15_000)
    assert.equal(offer.options.retry, 0)
  } finally { fixture.stop() }
})

test('guest offer distinguishes loading, network failure, malformed data and confirmed closure', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { checkoutAvailable: false }, signedIn: false })
  try {
    assert.equal(fixture.access.offerPending.value, false)
    assert.equal(fixture.access.offerFailed.value, false)
    assert.equal(fixture.access.checkoutAvailable.value, false)
    let reject
    fixture.respond(() => new Promise((_resolve, fail) => { reject = fail }))
    const request = fixture.access.refresh(true)
    assert.equal(fixture.access.offerPending.value, true)
    reject(new Error('fixture outage'))
    await request
    assert.equal(fixture.access.offerPending.value, false)
    assert.equal(fixture.access.offerFailed.value, true)
    assert.equal(fixture.access.checkoutAvailable.value, false)
    fixture.respond(() => Promise.resolve({}))
    await fixture.access.refresh(true)
    assert.equal(fixture.access.offerFailed.value, true)
    fixture.respond(() => Promise.resolve({ checkoutAvailable: true }))
    await fixture.access.refresh(true)
    assert.equal(fixture.access.offerFailed.value, false)
    assert.equal(fixture.access.checkoutAvailable.value, true)
  } finally { fixture.stop() }
})

test('malformed or another-account status is unknown, never a basic or paid entitlement', async () => {
  const fixture = await setupSubscriptionAccess({ initial: { active: true, permanent: true, expiresAt: '' } })
  try {
    assert.equal(fixture.access.hasAccess.value, true)
    for (const invalid of [null, {}, { active: true, expiresAt: '' }, { active: false, expiresAt: 'bad' },
      { accountId: 'other-fixture', active: true, permanent: true, expiresAt: '' },
      { active: false, expiresAt: '', permanent: true }]) {
      fixture.respond(() => Promise.resolve(invalid))
      await fixture.access.refresh(true)
      assert.equal(fixture.access.checkFailed.value, true)
      assert.equal(fixture.access.hasAccess.value, false)
      assert.equal(fixture.access.checkoutAvailable.value, false)
    }
    fixture.respond(() => Promise.resolve({ active: false, expiresAt: '' }))
    await fixture.access.refresh(true)
    assert.equal(fixture.access.checkFailed.value, false)
    assert.equal(fixture.access.hasAccess.value, false)
  } finally { fixture.stop() }
})
