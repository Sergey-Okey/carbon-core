<template>
  <div class="header-brand">
    <img class="header-brand__mark" src="/favicon.svg" width="32" height="32" alt="" aria-hidden="true" />
    <span class="header-brand__text">{{ compactLabel ? 'COF' : 'COF Board' }}</span>
  </div>
</template>

<script setup lang="ts">
import { MOBILE_VIEWPORT_MEDIA } from '~/utils/mobileViewport'
const props = defineProps<{ compact?: boolean }>()
const mobile = useMediaQuery(MOBILE_VIEWPORT_MEDIA)
const compactLabel = computed(() => props.compact ?? mobile.value)
</script>

<style scoped lang="scss">
.header-brand {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.header-brand__mark {
  width: var(--space-8);
  height: var(--space-8);
  flex: 0 0 auto;
  align-self: center;
  border: none;
  border-radius: 16%;
  background: transparent;

  @include mobile {
    width: var(--space-8);
    height: var(--space-8);
  }
}

.header-brand__text {
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  font-weight: var(--weight-bold);
  letter-spacing: 0;

  white-space: nowrap;

  @include mobile {
    font-size: var(--text-sm);
  }
}
</style>
