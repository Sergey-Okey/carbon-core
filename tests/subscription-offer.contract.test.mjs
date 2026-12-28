import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { SUBSCRIPTION_OFFER_END, SUBSCRIPTION_RENEWAL_PRICE, remainingOfferSeconds, isNewSubscriptionOfferAvailable } from '../shared/subscriptionOffer.ts'

const cutoff = Date.parse(SUBSCRIPTION_OFFER_END)
const before = Date.parse('2026-12-31T23:59:59+03:00')

test('the offer ends at midnight in Moscow, including the final second', () => {
  assert.equal(cutoff, Date.parse('2026-12-31T21:00:00Z'))
  assert.equal(remainingOfferSeconds(before), 1)
  assert.equal(remainingOfferSeconds(cutoff), 0)
  assert.equal(remainingOfferSeconds(cutoff + 1000), 0)
  assert.equal(isNewSubscriptionOfferAvailable(before, 250), true)
  assert.equal(isNewSubscriptionOfferAvailable(cutoff, 250), false)
  assert.equal(SUBSCRIPTION_RENEWAL_PRICE, 250)
  assert.equal(isNewSubscriptionOfferAvailable(before, SUBSCRIPTION_RENEWAL_PRICE), true)
  for (const price of [null, 0, -1, NaN, Infinity]) assert.equal(isNewSubscriptionOfferAvailable(before, price), false)
})

const source = await readFile(new URL('../server/api/subscription/status.get.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } })
function statusHandler({ now, renewalPrice, configured = true, verified = true, entitlement, headers = [] }) {
  const exports = {}
  runInNewContext(outputText, {
    exports, Date: { now: () => now }, defineEventHandler: fn => fn,
    require: () => ({
      requireAuthSession: () => ({ id: 'fixture' }), enforceRateLimit: async () => {},
      setResponseHeader: (_event, key, value) => headers.push([key,value]),
      getActorSubscription: async () => entitlement,
      checkHostedCheckoutReadiness: async () => ({available:configured&&verified,requiresVerifiedEmail:configured&&!verified,checkoutUrl:configured&&verified?'https://auth.robokassa.ru/RecurringSubscriptionPage/Subscription/Subscribe?SubscriptionId=a1234567-89ab-cdef-0123-456789abcdef':''}),
      isNewSubscriptionOfferAvailable, SUBSCRIPTION_RENEWAL_PRICE: renewalPrice,
    }),
  })
  return exports.default({})
}

test('server does not offer a new purchase without confirmed renewal or after expiry', async () => {
  for (const [now, renewalPrice, configured, expected] of [
    [before, null, true, false], [before, 250, false, false],
    [before, 250, true, true], [cutoff, 250, true, false],
  ]) {
    const result = await statusHandler({ now, renewalPrice, configured, entitlement: { active: false, expiresAt: '' } })
    assert.equal(result.checkoutAvailable, expected)
    assert.equal(result.accountId, 'fixture')
  }
})

test('expired promotion does not change paid or permanent entitlement', async () => {
  for (const entitlement of [{ active: true, expiresAt: '2027-01-20T00:00:00Z' }, { active: true, permanent: true, expiresAt: '' }]) {
    const result = await statusHandler({ now: cutoff, renewalPrice: null, entitlement })
    assert.equal(result.active, true)
    assert.equal(result.expiresAt, entitlement.expiresAt)
    assert.equal(result.permanent, entitlement.permanent)
    assert.equal(result.checkoutAvailable, false)
  }
})
 test('unverified payer cannot start checkout',async()=>{
 const result=await statusHandler({now:before,renewalPrice:250,verified:false,entitlement:{active:false,expiresAt:''}})
 assert.equal(result.checkoutAvailable,false);assert.equal(result.checkoutRequiresVerifiedEmail,true)
})

test('authenticated status and volatile public offer are never cached', async () => {
 const headers=[]
 await statusHandler({now:before,renewalPrice:250,entitlement:{active:false,expiresAt:''},headers})
 assert.deepEqual(headers,[['Cache-Control','no-store']])
 const publicSource=await readFile(new URL('../server/api/subscription/offer.get.ts',import.meta.url),'utf8')
 const {outputText}=ts.transpileModule(publicSource,{compilerOptions:{module:ts.ModuleKind.CommonJS}})
 const exports={},publicHeaders=[]
 runInNewContext(outputText,{exports,Date:{now:()=>before},defineEventHandler:fn=>fn,
  require:()=>({setResponseHeader:(_event,key,value)=>publicHeaders.push([key,value]),enforceRateLimit:async()=>{},
   checkHostedCheckoutReadiness:async()=>({available:true}),isNewSubscriptionOfferAvailable,SUBSCRIPTION_RENEWAL_PRICE:250})})
 assert.equal((await exports.default({})).checkoutAvailable,true)
 assert.deepEqual(publicHeaders,[['Cache-Control','no-store']])
})
