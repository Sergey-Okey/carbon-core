<template>
  <section class="pricing" aria-labelledby="pricing-title">
    <header class="pricing-intro">
      <h1 id="pricing-title">Тарифы</h1>
    </header>

    <div class="pricing-grid">
      <GlassCard as="article" variant="surface" class="plan plan--free" aria-labelledby="free-title">
        <div class="plan-top">
          <header class="plan-hero">
            <h2 id="free-title" class="plan-badge"><LayoutGrid :size="16" aria-hidden="true" />Базовый</h2>
            <div class="plan-price-line"><strong>0 ₽</strong><span>без подписки</span></div>
          </header>
          <div class="plan-top-content">
            <AppButton v-if="!auth.isAuthenticated" class="plan-action" variant="primary" size="lg" href="/auth?mode=register">
              Начать бесплатно
            </AppButton>
            <div v-else-if="!pending && !checkFailed && !hasAccess" class="plan-current" role="status">
              <Check :size="18" aria-hidden="true" />
              Базовый тариф
            </div>
            <AppButton v-else class="plan-action" variant="primary" size="lg" href="/app">Открыть приложение</AppButton>
          </div>
        </div>
        <ul class="plan-features">
          <li v-for="feature in freeFeatures" :key="feature.label">
            <span class="plan-feature-icon" aria-hidden="true"><component :is="feature.icon" :size="20" /></span>
            {{ feature.label }}
          </li>
        </ul>
      </GlassCard>

      <GlassCard as="article" variant="surface" class="plan plan--premium" aria-labelledby="premium-title">
        <div class="plan-top">
          <header class="plan-hero">
            <h2 id="premium-title" class="plan-badge"><Crown :size="16" aria-hidden="true" />Полный доступ</h2>
            <div v-if="showOffer && offerOpen" class="plan-price-line">
              <strong>{{ SUBSCRIPTION_PRICE }} ₽</strong>
              <span>в месяц</span>
            </div>
            <p v-else-if="showOffer && offerOpen === false" class="plan-state" role="status">Оформление подписки недоступно</p>
            <p v-else-if="hasAccess" class="plan-state" role="status">{{ activeLabel }}</p>
          </header>
          <div class="plan-top-content">
            <div class="plan-actions">
              <p v-if="showOffer && offerOpen && renewalConfirmed && checkoutAvailable" class="plan-note">
                Автопродление — {{ SUBSCRIPTION_RENEWAL_PRICE }} ₽ в месяц
              </p>
              <p v-if="pending || offerPending" class="plan-note" role="status">{{ pending ? 'Проверяем подписку…' : 'Проверяем доступность оплаты…' }}</p>
              <template v-else-if="checkFailed || offerFailed">
                <p class="plan-note" role="alert">{{ checkFailed ? 'Не удалось проверить подписку.' : 'Не удалось проверить доступность оплаты.' }}</p>
                <AppButton class="plan-action" variant="primary" size="lg" @click="refresh(true)">Повторить проверку</AppButton>
              </template>
              <template v-else-if="hasAccess">
                <AppButton class="plan-action" variant="primary" size="lg" href="/app">Открыть доску</AppButton>
                <NuxtLink v-if="!entitlement?.permanent" class="plan-refund" to="/terms#refund">Как отключить автопродление</NuxtLink>
              </template>
              <template v-else>
                <AppButton v-if="canCheckout && !auth.isAuthenticated" class="plan-action" variant="primary" size="lg" href="/auth?mode=login&intent=subscription">Войти для оформления</AppButton>
                <template v-else-if="canCheckout && checkoutUrl">
                  <p class="plan-note">При оплате укажите почту аккаунта — <strong>{{ auth.currentUser?.email }}</strong></p>
                  <AppButton class="plan-action" variant="primary" size="lg" :href="checkoutUrl"
                    target="_blank" rel="noopener noreferrer" aria-label="Оформить подписку (откроется в новой вкладке)" @click="guardCheckout" @auxclick="guardCheckout">
                    Оформить подписку
                  </AppButton>
                </template>
                <template v-else>
                  <p v-if="entitlement?.checkoutRequiresVerifiedEmail" class="plan-note" role="status">Перед оплатой подтвердите почту аккаунта. Если нужна помощь, обратитесь в поддержку.</p>
                  <AppButton class="plan-action plan-unavailable" variant="secondary" size="lg" disabled>
                    Оформление временно недоступно
                  </AppButton>
                </template>
                <p v-if="auth.isAuthenticated && paymentMissing" class="plan-note" role="status">Оплата пока не найдена.</p>
                <AppButton v-if="auth.isAuthenticated" class="plan-check" variant="ghost" @click="checkAccess">
                  {{ paymentMissing ? 'Проверить ещё раз' : 'Проверить оплату' }}
                </AppButton>
              </template>
            </div>
          </div>
        </div>
        <ul class="plan-features">
          <li v-for="feature in premiumFeatures" :key="feature.label">
            <span class="plan-feature-icon" aria-hidden="true"><component :is="feature.icon" :size="20" /></span>
            {{ feature.label }}
          </li>
        </ul>
      </GlassCard>
    </div>

    <footer class="pricing-footer">
      <nav aria-label="Информация об оплате">
        <NuxtLink to="/terms#offer">Условия подписки</NuxtLink>
        <NuxtLink v-if="!hasAccess || pending || checkFailed" to="/terms#refund">Как отключить автопродление</NuxtLink>
        <NuxtLink to="/support#payment">Помощь с оплатой</NuxtLink>
      </nav>
    </footer>
  </section>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Crown from 'lucide-vue-next/dist/esm/icons/crown.js'
import CheckSquare from 'lucide-vue-next/dist/esm/icons/square-check-big.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import BarChart2 from 'lucide-vue-next/dist/esm/icons/chart-no-axes-column.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'
import Palette from 'lucide-vue-next/dist/esm/icons/palette.js'
import ImageDown from 'lucide-vue-next/dist/esm/icons/image-down.js'
import TimiAvatar from '~/components/ai/TimiAvatar.vue'
import { SUBSCRIPTION_PRICE } from '~/stores/access.store'
import { SUBSCRIPTION_OFFER_END, SUBSCRIPTION_RENEWAL_PRICE, hasConfirmedRenewalPrice, remainingOfferSeconds } from '~/shared/subscriptionOffer'

const auth = useAuthStore()
const { pending, hasAccess, checkFailed, offerPending, offerFailed, checkoutAvailable, entitlement, refresh } = useSubscriptionAccess()
const paymentMissing = ref(false)
let checkoutReturnOwner = ''
let checkoutOpenedAt = 0
let checkoutCheckedAt = 0
const checkoutUrl = computed(() => entitlement.value?.checkoutUrl || '')
const showOffer = computed(() => !pending.value && !checkFailed.value && !hasAccess.value)
const renewalConfirmed = hasConfirmedRenewalPrice(SUBSCRIPTION_RENEWAL_PRICE)
const offerOpen = ref<boolean | null>(null)
const canCheckout = computed(() => showOffer.value && offerOpen.value === true &&
  renewalConfirmed && checkoutAvailable.value)

// Keep expiring values out of the prerendered HTML and the hydration pass.
onMounted(() => {
  window.addEventListener('focus', refreshOnPaymentReturn)
  window.addEventListener('pageshow', refreshOnPaymentReturn)
  document.addEventListener('visibilitychange', refreshOnVisible)
  watch(showOffer, (visible, _, onCleanup) => {
    offerOpen.value = null
    if (!visible) return
    let timer: number | undefined
    function tick() {
      window.clearTimeout(timer)
      const now = Date.now()
      offerOpen.value = remainingOfferSeconds(now) > 0
      if (offerOpen.value) timer = window.setTimeout(tick, Math.min(Date.parse(SUBSCRIPTION_OFFER_END) - now, 2147483647))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    onCleanup(() => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    })
  }, { immediate: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', refreshOnPaymentReturn)
  window.removeEventListener('pageshow', refreshOnPaymentReturn)
  document.removeEventListener('visibilitychange', refreshOnVisible)
})

function guardCheckout(event: MouseEvent) {
  if (!remainingOfferSeconds(Date.now())) offerOpen.value = false
  if (!canCheckout.value || !checkoutUrl.value || !auth.isAuthenticated) {
    event.preventDefault()
    return
  }
  checkoutReturnOwner = auth.currentUser?.id || ''
  checkoutOpenedAt = Date.now()
  checkoutCheckedAt = 0
}

// Returning from hosted checkout is a reason to bypass the normal one-minute cache.
// This never assumes the payment succeeded and only rechecks the same account.
function refreshOnPaymentReturn() {
  const now = Date.now()
  if (!checkoutReturnOwner || !auth.isAuthenticated || auth.currentUser?.id !== checkoutReturnOwner || hasAccess.value || now - checkoutOpenedAt > 30 * 60_000) {
    checkoutReturnOwner = ''
    return
  }
  if (pending.value || now - checkoutCheckedAt < 5_000) return
  checkoutCheckedAt = now
  paymentMissing.value = false
  void refresh(true)
}
function refreshOnVisible() {
  if (document.visibilityState === 'visible') refreshOnPaymentReturn()
}

const freeFeatures = [
  { label: 'Личные доски', icon: LayoutGrid },
  { label: 'Задачи и привычки', icon: CheckSquare },
  { label: 'Календарь', icon: CalendarDays },
  { label: 'Аналитика', icon: BarChart2 },
]
const premiumFeatures = [
  { label: 'Умный ассистент Тими', icon: TimiAvatar },
  { label: 'Совместные доски', icon: RadioTower },
  { label: 'Кастомизация', icon: Palette },
  { label: 'Экспорт досок в PNG', icon: ImageDown },
]
const activeLabel = computed(() => {
  if (entitlement.value?.permanent) return 'Бессрочный доступ'
  const date = new Date(entitlement.value?.expiresAt ?? '')
  if (Number.isNaN(date.getTime())) return 'Подписка активна'
  return 'Подписка до ' + date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
})

async function checkAccess() {
  paymentMissing.value = false
  await refresh(true)
  paymentMissing.value = !pending.value && !checkFailed.value && !hasAccess.value
}
</script>

<style scoped lang="scss">
.pricing {
  display: grid;
  gap: var(--space-6);
  width: min(100%, 48rem);
  margin-inline: auto;
  padding-block: clamp(var(--space-6), 3vw, var(--space-8));
}

.pricing-intro {
  display: grid;
  justify-items: center;
  text-align: center;

  h1 {
    margin: 0;
    font-size: clamp(var(--text-3xl), 4vw, 3rem);
    line-height: var(--heading-display-leading);
    font-weight: var(--weight-bold);
    letter-spacing: var(--heading-display-tracking);
  }
}

.pricing-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: stretch;
  gap: var(--space-4);

  @include mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}

.pricing-grid > .plan {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
  @include nest-shell(var(--radius-xl), var(--space-2), var(--ui-border-width));
  background: var(--color-surface-1);
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}

.plan-top {
  display: grid;
  gap: var(--space-3);
}

.plan-hero {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-5);
  min-block-size: 7rem;
  padding: var(--space-4);
  @include nest-item;
  background: var(--color-surface-3);
}

.plan--premium .plan-hero {
  background: color-mix(in srgb, var(--color-agent-gradient-tail) 22%, var(--color-surface-3));
}

.plan-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-normal);
}

.plan-price-line {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;

  strong {
    font-size: clamp(2.75rem, 5vw, 3.5rem);
    font-weight: var(--weight-bold);
    line-height: var(--leading-none);
  }

  span {
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
  }
}

.plan-state {
  margin: 0;
  font-size: var(--text-xl);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-normal);
}

.plan-top-content {
  display: grid;
  gap: var(--space-3);
  padding: 0 var(--space-2);
}


.plan-features {
  display: grid;
  gap: var(--space-3);
  padding: 0 var(--space-4) var(--space-5);
  margin: 0;
  list-style: none;
  line-height: var(--leading-relaxed);

  li {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--text-md);
  }
}

.plan-feature-icon {
  display: grid;
  place-items: center;
  flex: 0 0 var(--space-6);
  block-size: var(--space-6);

  :deep(.timi-avatar) {
    color: inherit;
  }
}

.plan-action {
  width: 100%;
  border-radius: var(--radius-full);
  --color-accent: var(--color-text-primary);
  --color-accent-ink: var(--color-bg);
  white-space: normal;
  line-height: var(--leading-normal);
}

.plan-action.plan-unavailable {
  opacity: 1;
  color: var(--color-text-secondary);
  background: var(--color-surface-1);
}

.plan-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
}

.plan-current {
  display: flex;
  min-block-size: var(--control-height-lg);
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  text-align: center;
}

.plan-refund {
  @include inline-link;
  display: inline-flex;
  align-items: center;
  justify-self: center;
  text-align: center;
  min-block-size: var(--touch-target);
  &:hover { background: color-mix(in srgb, currentColor 8%, transparent); }
}

.plan-note {
  margin: 0;
  overflow-wrap: anywhere;
  line-height: var(--leading-relaxed);
  text-align: center;
  font-size: var(--text-sm);
}

.pricing-footer {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  text-align: center;
  font-size: var(--text-sm);
  line-height: var(--leading-relaxed);

  nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: var(--space-2) var(--space-4);
  }

  a {
    @include inline-link;
    display: inline-flex;
    align-items: center;
    min-block-size: var(--touch-target);
  }
}
</style>
