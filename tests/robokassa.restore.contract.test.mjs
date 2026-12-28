import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const read = file => readFile(new URL('../' + file, import.meta.url), 'utf8')
const source = await read('server/utils/subscriptionStorage.ts')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const config = { robokassaHostedEnabled: '', robokassaPassword2: 'synthetic-only', robokassaHashAlgorithm: 'sha256', subscriptionDays: 31 }
const ip = '185.59.216.65'
const newPlanId='a1234567-89ab-cdef-0123-456789abcdef'
const newPlanUrl='https://auth.robokassa.ru/RecurringSubscriptionPage/Subscription/Subscribe?SubscriptionId='+newPlanId
const records = new Map()
const queries = []
let ready = true, verified = true, databaseDown = false
const sql = async (strings, ...values) => {
  const statement = strings.join('?')
  queries.push(statement)
  if(databaseDown) throw new Error('test database unavailable')
  if(statement.includes('has_table_privilege')) return [{ready}]
  if(statement.includes('AS verified FROM cof_users')) return [{verified}]
  if (statement.includes('INSERT INTO cof_subscriptions')) {
    assert.match(statement, /ON CONFLICT \(invoice_id\) DO NOTHING/)
    assert.match(statement, /INTERVAL '1 month'/)
    const [email, invoice, , amount] = values
    if (!records.has(invoice)) records.set(invoice, { email, amount, paid_at: Date.now() })
  } else if (statement.includes('SELECT email, amount')) {
    const row = records.get(values[0])
    return row ? [row] : []
  }
  return []
}
const exports = {}
runInNewContext(outputText, {
  exports, Buffer, URLSearchParams, process: { env: {} },
  require: name => name === 'node:crypto' ? { createHash, timingSafeEqual }
    : name === './schemaOnce' ? { ensureSchemaOnce: (_key, run) => run() }
    : { getDatabase: () => sql },
  useRuntimeConfig: () => config,
  createError: details => Object.assign(new Error(details.statusMessage), details),
})

function signed(amount = '250.00', invoice = '12345', email = 'fixture@example.test') {
  return { OutSum: amount, InvId: invoice, EMail: email,
    SignatureValue: createHash('sha256').update([amount, invoice, config.robokassaPassword2].join(':')).digest('hex') }
}

test('hosted checkout is opt-in and needs the provider secret', () => {
  assert.equal(exports.isHostedCheckoutAvailable(), false)
  config.robokassaHostedEnabled = '1'
  assert.equal(exports.isHostedCheckoutAvailable(), true)
  config.robokassaPassword2 = ''
  assert.equal(exports.isHostedCheckoutAvailable(), false)
  config.robokassaPassword2 = 'synthetic-only'
})

test('verified callback is normalized and unsigned email cannot be accepted from arbitrary sender', () => {
  const payment = exports.parseHostedRobokassaPayment(ip, signed('250.000000', '12345', 'FIXTURE@example.test'))
  assert.equal(payment.email, 'fixture@example.test')
  assert.equal(payment.invoiceId, '12345')
  assert.equal(Object.keys(payment.raw).length, 0)
  assert.throws(() => exports.parseHostedRobokassaPayment('203.0.113.1', signed()), { statusCode: 403 })
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, { ...signed(), SignatureValue: 'forged' }), { statusCode: 400 })
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, signed('1.00')), { statusCode: 400 })
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, { ...signed(), IsTest: '1' }), { statusCode: 400 })
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, signed(), { Email: 'other@example.test' }), { statusCode: 400 })
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, { ...signed(), SubscriptionId: 'other-plan' }), { statusCode: 400 })
})

test('a signed plan mismatch cannot be masked by a matching unsigned plan', () => {
  const validPlan = 'f1624c7a-3c92-4c9f-a3a7-0b705f3d37a8'
  const callback = signed()
  callback.Shp_subscriptionid = 'another-plan'
  callback.SubscriptionId = validPlan
  callback.SignatureValue = createHash('sha256')
    .update([callback.OutSum, callback.InvId, config.robokassaPassword2,
      'Shp_subscriptionid=another-plan'].join(':')).digest('hex')
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, callback), { statusCode: 400 })
  callback.Shp_subscriptionid = validPlan
  callback.SignatureValue = createHash('sha256')
    .update([callback.OutSum, callback.InvId, config.robokassaPassword2,
      'Shp_subscriptionid=' + validPlan].join(':')).digest('hex')
  assert.equal(exports.parseHostedRobokassaPayment(ip, callback).subscriptionId, validPlan)
})

test('checkout is unavailable rather than accepting money when the configured signature algorithm is invalid', () => {
  config.robokassaHostedEnabled = '1'
  const previous = config.robokassaHashAlgorithm
  try {
    config.robokassaHashAlgorithm = 'unknown-algorithm'
    assert.equal(exports.isHostedCheckoutAvailable(), false)
    assert.throws(() => exports.parseHostedRobokassaPayment(ip, signed()), { statusCode: 503 })
  } finally {
    config.robokassaHashAlgorithm = previous
  }
})

test('duplicate parameters in form data, including case variants, are rejected', () => {
  const params = new URLSearchParams(signed())
  params.append('email', 'other@example.test')
  assert.throws(() => exports.parseHostedRobokassaPayment(ip, params.toString()), { statusCode: 400 })
})

test('retries acknowledge an identical invoice without extending its expiry or transferring it', async () => {
  const payment = exports.parseHostedRobokassaPayment(ip, signed())
  await exports.recordRobokassaPayment(payment)
  const original = records.get(payment.invoiceId)
  await exports.recordRobokassaPayment(payment)
  assert.equal(records.size, 1)
  assert.equal(records.get(payment.invoiceId), original)
  await assert.rejects(() => exports.recordRobokassaPayment({ ...payment, email: 'different@example.test' }), { statusCode: 409 })
  await assert.rejects(() => exports.recordRobokassaPayment({ ...payment, outSum: '500.00' }), { statusCode: 409 })
  // Parallel delivery must also use the existing invoice rather than extend it.
  await Promise.all(Array.from({ length: 10 }, () => exports.recordRobokassaPayment(payment)))
  assert.equal(records.size, 1)
  assert.equal(records.get(payment.invoiceId), original)
  assert.doesNotMatch(queries.filter(query => query.includes('INSERT INTO cof_subscriptions')).join('\n'), /DO UPDATE/)
})

test('webhook checks IP, provider signature and persists before acknowledging; account email changes cannot claim a paid email', async () => {
  const webhook = await read('server/api/payments/robokassa/result.ts')
  assert.match(webhook, /getClientIp\(event\)/)
  assert.match(webhook, /await recordRobokassaPayment\(payment\)[\s\S]*return `OK\$\{payment.invoiceId\}`/)
  assert.match(source, /email_verified_at IS NOT NULL/)
  assert.match(await read('server/utils/authStorage.ts'), /Email changes require verification/)
})


test('webhook returns no success acknowledgement before the payment is durably recorded', async () => {
  const webhook = await read('server/api/payments/robokassa/result.ts')
  const { outputText } = ts.transpileModule(webhook, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const fixture = signed()
  let failed = true
  let acknowledgements = 0
  const route = {}
  runInNewContext(outputText, {
    exports: route, defineEventHandler: handler => handler,
    require: name => {
      if (name === 'h3') return {
        createError: details => Object.assign(new Error(details.statusMessage), details),
        getMethod: () => 'POST', getQuery: () => ({}), readBody: async () => fixture,
        setHeader: () => { acknowledgements++ },
      }
      if (name.endsWith('/clientIp')) return { getClientIp: () => ip }
      if (name.endsWith('/rateLimit')) return { enforceRateLimit: async () => {} }
      return {
        isHostedCheckoutAvailable: () => true,
        parseHostedRobokassaPayment: exports.parseHostedRobokassaPayment,
        recordRobokassaPayment: async payload => {
          if (failed) throw new Error('test database unavailable')
          await exports.recordRobokassaPayment(payload)
        },
      }
    },
  })
  await assert.rejects(() => route.default({}), /test database unavailable/)
  assert.equal(acknowledgements, 0)
  failed = false
  assert.equal(await route.default({}), 'OK12345')
  assert.equal(acknowledgements, 1)
})

test('new hosted checkout fails closed on storage outage or unverified actor',async()=>{
 config.robokassaHostedEnabled='1';config.robokassaPassword2='synthetic-only';config.robokassaHostedCheckoutUrl=newPlanUrl;config.robokassaHostedKnownPlanIds=newPlanId
 assert.equal((await exports.checkHostedCheckoutReadiness()).available,true)
 assert.equal((await exports.checkHostedCheckoutReadiness()).checkoutUrl,'')
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,true)
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).checkoutUrl,newPlanUrl)
 verified=false
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).requiresVerifiedEmail,true)
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,false)
 verified=true;ready=false
 assert.equal((await exports.checkHostedCheckoutReadiness()).available,false)
 ready=true;databaseDown=true
 assert.equal((await exports.checkHostedCheckoutReadiness()).available,false)
 databaseDown=false;config.robokassaHostedEnabled=''
 assert.equal((await exports.checkHostedCheckoutReadiness()).available,false)
 config.robokassaHostedEnabled='1'
})

test('new hosted plan uses only exact administrator-configured valid link; existing callbacks survive rotation',async()=>{
 const base='https://auth.robokassa.ru/RecurringSubscriptionPage/Subscription/Subscribe?SubscriptionId='
 for(const invalid of ['',base+'bad',newPlanUrl+'&x=1',newPlanUrl+'#hash',newPlanUrl.replace('https:','http:'),newPlanUrl.replace('auth.robokassa.ru','auth.robokassa.ru.evil.invalid'),newPlanUrl.replace('auth.robokassa.ru','user@auth.robokassa.ru')]){
  config.robokassaHostedCheckoutUrl=invalid
  assert.equal(exports.getConfiguredHostedCheckoutLink(),null)
  assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,false)
 }
 config.robokassaHostedCheckoutUrl=newPlanUrl
 config.robokassaHostedKnownPlanIds=''
 assert.equal(exports.getConfiguredHostedCheckoutLink().planId,newPlanId)
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,false)
 assert.throws(()=>exports.parseHostedRobokassaPayment(ip,{...signed(),SubscriptionId:newPlanId}),{statusCode:400})
 config.robokassaHostedKnownPlanIds=newPlanId
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,true)
 const old='f1624c7a-3c92-4c9f-a3a7-0b705f3d37a8'
 for(const id of [old,newPlanId]){
   const params=signed();params.Shp_subscriptionid=id
   params.SignatureValue=createHash('sha256').update([params.OutSum,params.InvId,config.robokassaPassword2,'Shp_subscriptionid='+id].join(':')).digest('hex')
   assert.equal(exports.parseHostedRobokassaPayment(ip,params).subscriptionId,id)
   params.SubscriptionId=id===old?newPlanId:old
   assert.throws(()=>exports.parseHostedRobokassaPayment(ip,params),{statusCode:400})
 }
 config.robokassaHostedCheckoutUrl=''
 assert.equal(exports.parseHostedRobokassaPayment(ip,{...signed(),SubscriptionId:old}).subscriptionId,old)
 assert.equal(exports.parseHostedRobokassaPayment(ip,{...signed(),SubscriptionId:newPlanId}).subscriptionId,newPlanId)
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,false)
 // A malformed list must block sales but not discard valid already reviewed IDs.
 config.robokassaHostedCheckoutUrl=newPlanUrl;config.robokassaHostedKnownPlanIds=newPlanId+',bad'
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,false)
 assert.equal(exports.parseHostedRobokassaPayment(ip,{...signed(),SubscriptionId:newPlanId}).subscriptionId,newPlanId)
 config.robokassaHostedKnownPlanIds=''
 config.robokassaHostedCheckoutUrl=base+old
 assert.equal((await exports.checkHostedCheckoutReadiness('fixture')).available,true)
 config.robokassaHostedCheckoutUrl=''
})
