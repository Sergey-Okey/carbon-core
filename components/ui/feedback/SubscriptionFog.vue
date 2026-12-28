<template>
  <section class="subscription-fog" :class="{ 'is-compact': compact, 'is-embedded': Boolean(labelledBy) }" :aria-labelledby="labelledBy || titleId">
    <div class="subscription-fog__preview" aria-hidden="true">
      <span v-for="row in 6" :key="row" class="subscription-fog__placeholder" />
    </div>
    <div class="subscription-fog__mist" aria-hidden="true" />
    <div class="subscription-fog__message">
      <span v-if="!compact" class="subscription-fog__icon" aria-hidden="true"><LockKeyhole :size="19" /></span>
      <h2 v-if="!labelledBy" :id="titleId">{{ compact ? 'Лимит запросов исчерпан' : featureTitle }}</h2>
      <p v-if="!compact">Доступно по подписке</p>
      <AppButton variant="primary" href="/subscription">Сравнить тарифы</AppButton>
    </div>
  </section>
</template>

<script setup lang="ts">
import LockKeyhole from 'lucide-vue-next/dist/esm/icons/lock-keyhole.js'

const props = defineProps<{ feature: 'sharing' | 'appearance' | 'timi'; compact?: boolean; labelledBy?: string }>()
const titles = { sharing: 'Общие доски', appearance: 'Оформление', timi: 'Тими' }
const featureTitle = computed(() => titles[props.feature])
const titleId = useId()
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

.subscription-fog.is-embedded {
  min-block-size: 0;

  .subscription-fog__message {
    margin: var(--space-3);
  }
}

.subscription-fog.is-compact {
  min-block-size: 0;
  flex: 1;
  border: 0;
  background: transparent;

  .subscription-fog__message {
    margin: 0;
    padding: var(--space-3);
    background: transparent;
  }

  h2 { font-size: var(--text-sm); }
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
  p {
    margin: 0 0 var(--space-2);
    color: var(--color-text-secondary);
  }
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

@keyframes subscription-fog-drift {
  from { transform: translate(-5%, -2%) scale(1.02); }
  to { transform: translate(6%, 3%) scale(1.09); }
}
</style>
