import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SubscriptionFog from '~/components/ui/feedback/SubscriptionFog.vue'
import SubscriptionPlans from '~/components/base/SubscriptionPlans.vue'

const mocks = vi.hoisted(() => ({ access: vi.fn(), auth: vi.fn(), confirmedPrice: undefined as number | undefined }))
vi.mock('~/composables/useSubscriptionAccess', () => ({ useSubscriptionAccess: mocks.access }))
vi.mock('~/stores/auth.store', () => ({ useAuthStore: mocks.auth }))
vi.mock('~/shared/subscriptionOffer', async (importOriginal) => {
  const actual = await importOriginal<typeof import('~/shared/subscriptionOffer')>()
  return {
    ...actual,
    get SUBSCRIPTION_RENEWAL_PRICE() {
      return mocks.confirmedPrice ?? null
    },
  }
})
enableAutoUnmount(afterEach)
afterEach(() => {
  mocks.access.mockReset()
  mocks.auth.mockReset()
  mocks.confirmedPrice = undefined
  vi.useRealTimers()
})
const stubs = {
  AppButton: {
    props: ['href', 'disabled'],
    template: '<component :is="href ? \'a\' : \'button\'" :href="href" :disabled="disabled"><slot /></component>',
  },
  GlassCard: { template: '<article><slot /></article>' },
  TimiAvatar: { template: '<span />' },
  NuxtLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}

describe('subscription fog', () => {
  it('uses the parent heading for embedded appearance without duplicating it or hiding the paywall CTA', () => {
    const w = mount(SubscriptionFog, { props: { feature: 'appearance', labelledBy: 'settings-appearance-title' }, global: { stubs } })
    expect(w.attributes('aria-labelledby')).toBe('settings-appearance-title')
    expect(w.classes()).toContain('is-embedded')
    expect(w.find('h2').exists()).toBe(false)
    expect(w.text()).toContain('Доступно по подписке')
    expect(w.get('a').attributes('href')).toBe('/subscription')
  })
  for (const [feature, title] of [['sharing', 'Общие доски'], ['appearance', 'Оформление'], ['timi', 'Тими']] as const) {
    it('links to the dedicated plans page for ' + feature, () => {
      const w = mount(SubscriptionFog, { props: { feature }, global: { stubs } })
      expect(w.get('h2').text()).toBe(title)
      expect(w.get('.subscription-fog__preview').attributes('aria-hidden')).toBe('true')
      expect(w.get('a').attributes('href')).toBe('/subscription')
      expect(w.get('a').text()).toBe('Сравнить тарифы')
    })
  }
})
function mountPlans({
  signedIn = true, enabled = false, paid = false, permanent = false,
  expiresAt = '', pending = false, failed = false, offerPending = false, offerFailed = false, checkoutUrl = 'https://auth.robokassa.ru/RecurringSubscriptionPage/Subscription/Subscribe?SubscriptionId=a1234567-89ab-cdef-0123-456789abcdef',
} = {}) {
  const refresh = vi.fn()
  mocks.auth.mockReturnValue({
    isAuthenticated: signedIn,
    currentUser: signedIn ? { id: 'fixture', email: 'fixture@example.test' } : null,
  })
  mocks.access.mockReturnValue({
    pending: ref(pending), checkFailed: ref(failed), hasAccess: ref(paid),
    offerPending: ref(offerPending), offerFailed: ref(offerFailed),
    entitlement: ref({ active: paid, permanent, expiresAt, checkoutUrl }),
    checkoutAvailable: ref(enabled && !pending && !failed), refresh,
  })
  return { w: mount(SubscriptionPlans, { global: { stubs } }), refresh }
}

const checkout = 'a[href*="auth.robokassa.ru"]'
const signIn = 'a[href="/auth?mode=login&intent=subscription"]'

describe('subscription plans', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-29T19:44:28+03:00'))
  })

  it('shows guest offer loading and retry without treating a network failure as closed sales', async () => {
    const loading = mountPlans({ signedIn: false, offerPending: true })
    expect(loading.w.text()).toContain('Проверяем доступность оплаты')
    expect(loading.w.find('.plan-unavailable').exists()).toBe(false)
    loading.w.unmount()
    const failed = mountPlans({ signedIn: false, offerFailed: true })
    expect(failed.w.text()).toContain('Не удалось проверить доступность оплаты')
    expect(failed.w.find(checkout).exists()).toBe(false)
    await failed.w.get('button').trigger('click')
    expect(failed.refresh).toHaveBeenCalledWith(true)
  })

  it('rechecks the same account after checkout return and suppresses repeated focus events', async () => {
    mocks.confirmedPrice = 250
    const {w,refresh} = mountPlans({enabled:true})
    await nextTick()
    window.dispatchEvent(new Event('focus'))
    expect(refresh).not.toHaveBeenCalled()
    await w.get(checkout).trigger('auxclick', {button:1})
    window.dispatchEvent(new Event('focus'))
    expect(refresh).toHaveBeenCalledWith(true)
    window.dispatchEvent(new Event('focus'))
    expect(refresh).toHaveBeenCalledTimes(1)
    w.unmount()
    window.dispatchEvent(new Event('focus'))
    expect(refresh).toHaveBeenCalledTimes(1)
  })

  it('lets a guest compare the plans without quoting an unconfirmed renewal price', async () => {
    const { w } = mountPlans({ signedIn: false, enabled: true })
    await nextTick()
    const cards = w.findAll('article')
    expect(cards).toHaveLength(2)
    expect(cards[0].get('strong').text()).toBe('0 ₽')
    expect(cards[1].get('strong').text()).toBe('250 ₽')
    expect(cards[0].findAll('li')).toHaveLength(4)
    expect(cards[1].findAll('li')).toHaveLength(4)
    expect(cards[1].text()).toContain('в месяц')
    // Keep the comparison compact; subscription terms remain linked below.
    expect(cards[1].find('.plan-features + .plan-note').exists()).toBe(false)
    expect(cards[1].find('.plan-actions > .plan-note').exists()).toBe(false)
    expect(cards[1].find('[title="Календарный месяц доступа с момента оплаты"]').exists()).toBe(false)
    expect(w.find('.pricing-intro p').exists()).toBe(false)
    expect(w.find('.plan-description').exists()).toBe(false)
    expect(cards[0].findAll('li').map(li => li.text())).toEqual(['Личные доски', 'Задачи и привычки', 'Календарь', 'Аналитика'])
    expect(cards[1].findAll('li').map(li => li.text())).toEqual(['Умный ассистент Тими', 'Совместные доски', 'Кастомизация', 'Экспорт досок в PNG'])
    expect(w.findAll('.plan-feature-icon')).toHaveLength(8)
    expect(cards[1].text()).toContain('Тими')
    expect(cards[1].get('.plan-price-line').findAll('strong, span').map(el => el.text())).toEqual(['250 ₽', 'в месяц'])
    expect(w.find('del, [role="timer"]').exists()).toBe(false)
    expect(w.text()).not.toContain('450')
    expect(w.findAll('.plan-top + .plan-features')).toHaveLength(2)
    expect(cards[1].get('.plan-unavailable').attributes('disabled')).toBeDefined()
    expect(w.text()).not.toContain('До 31 декабря')
    expect(w.text()).not.toContain('Всё из базового тарифа и больше')
    expect(w.text()).toContain('Оформление временно недоступно')
    expect(w.get('a[href="/auth?mode=register"]').text()).toBe('Начать бесплатно')
    expect(w.find(signIn).exists()).toBe(false)
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('keeps guest checkout behind sign-in even with a confirmed renewal price', async () => {
    mocks.confirmedPrice = 250
    const { w } = mountPlans({ signedIn: false, enabled: true })
    await nextTick()
    expect(w.get(signIn).text()).toBe('Войти для оформления')
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('keeps the offer across remounts without a visible countdown, and blocks unconfirmed payment', async () => {
    const { w } = mountPlans({ enabled: true })
    await nextTick()
    expect(w.text()).toContain('Оформление временно недоступно')
    expect(w.find(checkout).exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(2000)
    w.unmount()
    await vi.advanceTimersByTimeAsync(3000)
    const { w: reopened } = mountPlans({ enabled: true })
    await nextTick()
    expect(reopened.find('del, [role="timer"]').exists()).toBe(false)
    expect(reopened.text()).toContain('250 ₽')
    expect(reopened.find(checkout).exists()).toBe(false)
  })

  it('removes the offer and checkout at midnight Moscow time and keeps payment verification', async () => {
    mocks.confirmedPrice = 250
    vi.setSystemTime(new Date('2026-12-31T20:59:59Z'))
    const { w } = mountPlans({ enabled: true })
    await nextTick()
    expect(w.find(checkout).exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(w.text()).toContain('Оформление подписки недоступно')
    expect(w.text()).toContain('Проверить оплату')
    expect(w.text()).not.toMatch(/250|450/)
    expect(w.find('[role="timer"]').exists()).toBe(false)
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('links directly to the offer, cancellation instructions and payment support', () => {
    const { w } = mountPlans()
    for (const href of ['/terms#offer', '/terms#refund', '/support#payment']) {
      expect(w.get(`a[href="${href}"]`).text()).toBeTruthy()
    }
  })

  it('never falls back to the obsolete link when status lacks a verified checkout URL', async () => {
    mocks.confirmedPrice = 250
    const {w} = mountPlans({enabled:true,checkoutUrl:''})
    await nextTick()
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('does not expose payment when server configuration is unavailable', async () => {
    mocks.confirmedPrice = 250
    const { w } = mountPlans()
    await nextTick()
    expect(w.text()).toContain('Оформление временно недоступно')
    expect(w.text()).not.toContain('Автопродление —')
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('does not infer a free plan or offer checkout while checking access', () => {
    const { w } = mountPlans({ pending: true, enabled: true })
    expect(w.text()).toContain('Проверяем подписку')
    expect(w.text()).not.toContain('Базовый тариф')
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('offers a forced retry instead of a purchase after a failed check', async () => {
    const { w, refresh } = mountPlans({ failed: true, enabled: true })
    expect(w.text()).toContain('Не удалось проверить подписку')
    expect(w.text()).not.toContain('Базовый тариф')
    expect(w.find(checkout).exists()).toBe(false)
    const retry = w.get('button')
    expect(retry.text()).toBe('Повторить проверку')
    await retry.trigger('click')
    expect(refresh).toHaveBeenCalledWith(true)
  })

  it('offers configured checkout and keeps an unconfirmed payment separate from active access', async () => {
    mocks.confirmedPrice = 250
    const { w, refresh } = mountPlans({ enabled: true })
    await nextTick()
    expect(w.text()).toContain('Автопродление')
    expect(w.text()).not.toContain('450')
    expect(w.text()).toContain('fixture@example.test')
    const link = w.get(checkout)
    expect(link.text()).toBe('Оформить подписку')
    expect(link.attributes('target')).toBe('_blank')
    expect(link.attributes('rel')).toContain('noopener')
    const verify = w.get('button')
    expect(verify.text()).toBe('Проверить оплату')
    await verify.trigger('click')
    await flushPromises()
    expect(refresh).toHaveBeenCalledWith(true)
    expect(w.text()).toContain('Оплата пока не найдена')
    expect(w.get('button').text()).toBe('Проверить ещё раз')
    expect(w.text()).not.toContain('Подписка активна')
  })

  it('shows the paid access end date without predicting the next payment or reselling access', async () => {
    mocks.confirmedPrice = 250
    const expiresAt = '2035-09-10T12:00:00Z'
    const { w } = mountPlans({ enabled: true, paid: true, expiresAt })
    await nextTick()
    expect(w.find('[role="timer"]').exists()).toBe(false)
    const date = new Date(expiresAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
    expect(w.text()).toContain('Подписка до ' + date)
    expect(w.text()).not.toMatch(/следующее списание/i)
    expect(w.find('a[href="/terms#refund"]').exists()).toBe(true)
    expect(w.find(checkout).exists()).toBe(false)
  })

  it('never sends a permanent owner to checkout or displays an expiry', async () => {
    mocks.confirmedPrice = 250
    const { w } = mountPlans({ enabled: true, paid: true, permanent: true })
    await nextTick()
    expect(w.find('[role="timer"]').exists()).toBe(false)
    expect(w.text()).toContain('Бессрочный доступ')
    expect(w.text()).not.toContain('Подписка до')
    expect(w.find('a[href="/terms#refund"]').exists()).toBe(false)
    expect(w.find(checkout).exists()).toBe(false)
  })
})
