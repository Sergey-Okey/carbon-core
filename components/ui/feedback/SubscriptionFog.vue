<template>
  <section class="subscription-fog" :aria-labelledby="titleId">
    <div class="subscription-fog__preview" aria-hidden="true">
      <span v-for="row in 6" :key="row" class="subscription-fog__placeholder" />
    </div>
    <div class="subscription-fog__mist" aria-hidden="true" />
    <div class="subscription-fog__message">
      <span class="subscription-fog__icon" aria-hidden="true"><LockKeyhole :size="19" /></span>
      <h2 :id="titleId">{{ featureTitle }}</h2>
      <p>Доступно по подписке</p>
      <AppButton type="button" variant="primary" @click="showOffer = true">Оформить подписку</AppButton>
    </div>
    <AppModal v-if="showOffer" title="Подписка COF Board" size="sm" @close="showOffer = false">
      <div class="subscription-fog__offer">
        <p>Общие доски, оформление и Тими в одной подписке.</p>
        <p>Оплата пока недоступна. Если подписка уже есть, войдите в аккаунт, на который она оформлена.</p>
        <p v-if="statusMessage" role="status">{{ statusMessage }}</p>
      </div>
      <template #footer>
        <AppButton v-if="!auth.isAuthenticated" variant="primary" href="/auth?mode=login">Войти в аккаунт</AppButton>
        <AppButton v-else type="button" variant="primary" :loading="pending" @click="checkAccess">
          Проверить подписку
        </AppButton>
      </template>
    </AppModal>

  </section>
</template>

<script setup lang="ts">
import LockKeyhole from 'lucide-vue-next/dist/esm/icons/lock-keyhole.js'

const props = defineProps<{ feature: 'sharing' | 'appearance' | 'timi' }>()
const titles = { sharing: 'Общие доски', appearance: 'Оформление', timi: 'Тими' }
const featureTitle = computed(() => titles[props.feature])
const titleId = useId()
const auth = useAuthStore()
const { pending, refresh, hasAccess, checkFailed } = useSubscriptionAccess()
const showOffer = ref(false)
const statusMessage = ref('')

async function checkAccess() {
  await refresh(true)
  if (hasAccess.value) {
    showOffer.value = false
    return
  }
  statusMessage.value = checkFailed.value
    ? 'Не удалось проверить подписку. Попробуйте ещё раз.'
    : 'В этом аккаунте пока нет активной подписки.'
}
</script>

<style scoped lang="scss">
.subscription-fog {
  position: relative;
  isolation: isolate;
  display: grid;
  place-items: center;
  inline-size: 100%;
  min-block-size: min(24rem, 55dvh);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  text-align: center;
}

.subscription-fog__preview {
  position: absolute;
  inset: var(--space-4);
  z-index: -2;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
  opacity: 0.6;
  filter: blur(var(--space-1));
  pointer-events: none;
}

.subscription-fog__placeholder {
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background:
    linear-gradient(var(--color-surface-3), var(--color-surface-3)) var(--space-3) var(--space-3) / 28% var(--space-1) no-repeat,
    linear-gradient(var(--color-surface-3), var(--color-surface-3)) var(--space-3) var(--space-6) / 63% var(--space-1) no-repeat,
    var(--color-surface-2);
}

.subscription-fog__mist {
  position: absolute;
  inset: -18%;
  z-index: -1;
  background:
    radial-gradient(ellipse at 42% 42%, var(--color-surface-1) 8%, transparent 58%),
    radial-gradient(ellipse at 73% 68%, color-mix(in srgb, var(--color-accent) 15%, var(--color-surface-2)) 0%, transparent 65%),
    radial-gradient(ellipse at 18% 68%, var(--color-surface-3) 0%, transparent 62%);
  filter: blur(var(--space-6));
  pointer-events: none;

  @media (prefers-reduced-motion: no-preference) {
    animation: subscription-fog-drift 14s ease-in-out infinite alternate;
  }
}

.subscription-fog__message {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
  margin: var(--space-6);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 88%, transparent);

  h2 {
    @include heading-2;
    margin: 0;
  }
  p { margin: 0 0 var(--space-2); color: var(--color-text-secondary); }
}

.subscription-fog__icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-10);
  block-size: var(--space-10);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-secondary);
}

.subscription-fog__offer {
  display: grid;
  gap: var(--space-2);
  text-align: start;

  p { margin: 0; }
}


@keyframes subscription-fog-drift {
  from { transform: translate(-5%, -2%) scale(1.02); }
  to { transform: translate(6%, 3%) scale(1.09); }
}
</style>
