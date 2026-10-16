<template>
  <component :is="as" class="glass-card" :class="[`variant-${variant}`, { 'no-padding': noPadding }]">
    <slot />
  </component>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    as?: 'div' | 'article'
    noPadding?: boolean
    variant?: 'glass' | 'frosted' | 'surface'
  }>(),
  {
    as: 'div',
    noPadding: false,
    variant: 'glass',
  }
)
</script>

<style scoped lang="scss">
.glass-card {
  border-radius: var(--radius-lg);
  padding: var(--panel-padding);
  color: var(--color-text-primary);

  &.no-padding {
    padding: 0;
  }
}

.variant-glass {
  @include glass;
  border: var(--ui-border);
}

.variant-frosted {
  @include frosted;
  background-color: var(--frosted-surface);
  overflow: visible;
}

.variant-surface {
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: none;
}
</style>
