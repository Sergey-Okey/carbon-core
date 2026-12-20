<template>
  <main class="subscription-page ui-brand-accent">
    <AuthBrandStage class="subscription-ambient" ambient />
    <header class="subscription-nav">
      <NuxtLink to="/" aria-label="COF Board"><HeaderBrand /></NuxtLink>
      <div class="subscription-nav__actions">
        <AppButton variant="ghost" size="sm" :href="auth.isAuthenticated ? '/app' : '/auth?mode=login&intent=subscription'">{{ auth.isAuthenticated ? 'В приложение' : 'Войти' }}</AppButton>
        <ThemeToggleButton />
      </div>
    </header>
    <SubscriptionPlans />
  </main>
</template>

<script setup lang="ts">
definePageMeta({ layout: false })
useSeoMeta({
  title: 'Тарифы и подписка',
  description: 'Бесплатный тариф и полный доступ COF Board.',
  ogTitle: 'Тарифы и подписка',
  ogDescription: 'Бесплатный тариф и полный доступ COF Board.',
  robots: 'index, follow',
  ogUrl: 'https://cof-board.com/subscription',
})
const auth = useAuthStore()

</script>

<style scoped lang="scss">
.subscription-page {
  position: fixed;
  isolation: isolate;
  inset: 0;
  min-block-size: 100dvh;
  overflow-x: hidden;
  overflow-y: auto;
  padding: clamp(var(--space-4), 3vw, var(--space-8));
  background: var(--color-bg);
  color: var(--color-text-primary);
}

.subscription-page > .subscription-ambient {
  position: fixed;
  inset: 0;
  z-index: -1;
  opacity: 0.46;
  pointer-events: none;
  mask-image: radial-gradient(ellipse at center, transparent 12%, currentColor 76%);
}
.subscription-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-inline: auto;
  max-width: 64rem;
}

.subscription-nav__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
</style>
