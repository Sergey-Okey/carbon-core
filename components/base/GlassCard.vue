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
  @include card-base;

  &.no-padding {
    padding: 0;
  }
}

.variant-glass {
  @include card-surface-glass;
}

.variant-frosted {
  @include card-surface-frosted;
}

.variant-surface {
  @include card-surface-surface;
}
</style>
