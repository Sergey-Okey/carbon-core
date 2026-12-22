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