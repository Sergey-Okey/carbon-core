<template>
  <LazyTimiHub v-if="canOpen" :attached-dock="mode === 'dock'" @ready="emit('ready')" @close="emit('close')" />
  <Teleport v-else to="body" :disabled="mode !== 'floating'">
    <section class="timi-access-gate" :class="'timi-access-gate--' + mode" aria-label="Тими">
      <AppButton v-if="mode !== 'page'" type="button" variant="ghost" size="sm"
        icon-only class="timi-access-gate__close" aria-label="Закрыть Тими" @click="emit('close')">
        <X :size="18" aria-hidden="true" />
      </AppButton>
      <p v-if="pending" class="timi-access-gate__loading" role="status">Проверяем подписку…</p>
      <div v-else-if="checkFailed" class="timi-access-gate__loading">
        <p role="alert">Не удалось проверить подписку.</p>
        <AppButton type="button" variant="secondary" @click="refresh(true)">Повторить проверку</AppButton>
      </div>
      <SubscriptionFog v-else feature="timi" />
    </section>
  </Teleport>
</template>

<script setup lang="ts">
import X from 'lucide-vue-next/dist/esm/icons/x.js'

withDefaults(defineProps<{ mode?: 'page' | 'dock' | 'floating' }>(), { mode: 'page' })
const emit = defineEmits<{ ready: []; close: [] }>()
const { hasAccess, pending, checkFailed, refresh } = useSubscriptionAccess()
const auth = useAuthStore()
const access = useAccessStore()
const canOpen = computed(() => auth.isAuthenticated ? hasAccess.value : access.isDemo)
onMounted(() => { if (!canOpen.value) emit('ready') })
watch(canOpen, open => { if (!open) emit('ready') })
</script>

<style scoped lang="scss">
.timi-access-gate { position: relative; }

.timi-access-gate--page {
  display: grid;
  min-block-size: 0;
  block-size: 100%;
  padding: var(--space-3);

  @include mobile {
    padding-block-end: max(var(--space-3), var(--app-main-pad-bottom));
  }

  :deep(.subscription-fog) { min-block-size: 0; }
}

.timi-access-gate--floating {
  position: fixed;
  inset-inline-end: var(--space-4);
  inset-block-start: var(--app-header-stack, var(--space-16));
  z-index: calc(var(--z-sticky) + 1);
  inline-size: min(26rem, calc(100dvw - var(--space-8)));
}

.timi-access-gate__close {
  position: absolute;
  inset-block-start: var(--space-2);
  inset-inline-end: var(--space-2);
  z-index: 1;
}

.timi-access-gate__loading {
  min-block-size: min(24rem, 55dvh);
  margin: 0;
  display: grid;
  place-content: center;
  place-items: center;
  gap: var(--space-3);
  text-align: center;
  color: var(--color-text-secondary);

  p { margin: 0; }
}
</style>
