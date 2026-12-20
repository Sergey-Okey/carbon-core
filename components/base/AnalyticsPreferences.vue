<template>
  <ClientOnly>
    <div class="preferences" role="group" aria-label="Аналитика в этом браузере">
      <p role="status" aria-live="polite">{{ descriptions[consentStatus] }}</p>
      <div class="preferences__actions">
        <AppButton
          variant="secondary"
          @click="consentStatus === 'denied' ? acceptConsent() : declineConsent()"
        >
          {{ actions[consentStatus] }}
        </AppButton>
        <AppButton v-if="consentStatus === 'pending'" variant="primary" @click="allow">
          Разрешить аналитику
        </AppButton>
      </div>
    </div>
  </ClientOnly>
</template>

<script setup lang="ts">
const { consentStatus, acceptConsent, declineConsent } = useAnalytics()
const descriptions = {
  granted: 'Аналитика включена',
  denied: 'Аналитика отключена',
  pending: 'Вы ещё не выбрали, разрешить ли аналитику',
}
const actions = {
  granted: 'Отключить аналитику',
  denied: 'Разрешить аналитику',
  pending: 'Без аналитики',
}

async function allow(event: MouseEvent) {
  const group = (event.currentTarget as HTMLElement).parentElement
  acceptConsent()
  await nextTick()
  group?.querySelector('button')?.focus({ preventScroll: true })
}
</script>

<style scoped lang="scss">
.preferences {
  display: grid;
  gap: var(--space-3);
  margin-block: var(--space-4);

  p {
    margin: 0;
    font-weight: var(--weight-semibold);
  }
}

.preferences__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);

  @include mobile {
    flex-direction: column;
  }
}
</style>
