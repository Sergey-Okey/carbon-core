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
const records = new Map()
const queries = []
const sql = async (strings, ...values) => {
  const statement = strings.join('?')
  queries.push(statement)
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
  require: name => name === 'node:crypto' ? { createHash, timingSafeEqual } : { getDatabase: () => sql },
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

test('retries acknowledge an identical invoice without extending its expiry or transferring it', async () => {
  const payment = exports.parseHostedRobokassaPayment(ip, signed())
  await exports.recordRobokassaPayment(payment)
  const original = records.get(payment.invoiceId)
  await exports.recordRobokassaPayment(payment)
  assert.equal(records.size, 1)
  assert.equal(records.get(payment.invoiceId), original)
  await assert.rejects(() => exports.recordRobokassaPayment({ ...payment, email: 'different@example.test' }), { statusCode: 409 })
  assert.equal(records.get(payment.invoiceId), original)
  assert.doesNotMatch(queries.filter(query => query.includes('INSERT INTO cof_subscriptions')).join('\n'), /DO UPDATE/)
})

test('webhook checks IP, provider signature and persists before acknowledging; account email changes cannot claim a paid email', async () => {
  const webhook = await read('server/api/payments/robokassa/result.ts')
  assert.match(webhook, /getClientIp\(event\)/)
  assert.match(webhook, /await recordRobokassaPayment\(payment\)[\s\S]*return `OK\$\{payment.invoiceId\}`/)
  assert.match(source, /email_verified_at IS NOT NULL/)
  assert.match(await read('server/api/auth/account.patch.ts'), /Email changes require verification/)
})
