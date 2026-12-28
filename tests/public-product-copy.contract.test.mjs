import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('roadmap distinguishes daily habits from task horizons', async () => {
  const roadmap = await read('composables/useRoadmap.ts')
  const prompt = await read('server/utils/aiPrompt.ts')
  assert.match(roadmap, /ежедневные привычки; задачи на день, неделю, месяц и год/)
  assert.match(prompt, /привычки — ежедневные повторения/)
  assert.doesNotMatch(roadmap, /'горизонты: день, неделя, месяц и год'/)
})

test('landing clarifies collaboration entitlement and voluntary support', async () => {
  const landing = await read('pages/index.vue')
  assert.match(landing, /Совместные доски доступны по подписке\./)
  assert.match(landing, /Поддержка не оформляет и не продлевает подписку\./)
})

test('price card stays compact and announces external checkout', async () => {
  const plans = await read('components/base/SubscriptionPlans.vue')
  const price = await read('stores/access.store.ts')
  const offer = await read('shared/subscriptionOffer.ts')
  assert.match(plans, /{{ SUBSCRIPTION_PRICE }} ₽/)
  assert.match(price, /SUBSCRIPTION_PRICE = 250/)
  assert.match(offer, /SUBSCRIPTION_RENEWAL_PRICE: number \| null = 250/)
  assert.doesNotMatch(plans, /class="plan-note">Календарный месяц доступа с момента оплаты\.<\/p>/)
  assert.doesNotMatch(plans, /title="Календарный месяц доступа с момента оплаты"/)
  assert.match(plans, /target="_blank" rel="noopener noreferrer" aria-label="Оформить подписку \(откроется в новой вкладке\)" @click="guardCheckout" @auxclick="guardCheckout"/)
})
