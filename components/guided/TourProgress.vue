<template>
  <div class="tour-progress">
    <div class="tour-progress__row">
      <TimiAvatar :size="22" />
      <strong>Тими</strong>
      <span v-if="total">Шаг {{ current }} из {{ total }}</span>
      <slot />
    </div>
    <div v-if="total" class="tour-progress__track" aria-hidden="true">
      <i v-for="index in total" :key="index" :class="{ filled: index <= current }" />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ current: number; total: number }>()
</script>

<style scoped lang="scss">
.tour-progress {
  display: grid;
  gap: var(--space-2);
}

.tour-progress__row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);

  strong {
    margin-inline-end: auto;
    color: var(--color-text-primary);
  }
}

.tour-progress__track {
  display: flex;
  gap: var(--space-1);

  i {
    flex: 1;
    height: var(--space-1);
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-text-primary) 14%, transparent);
  }

  .filled { background: var(--color-accent); }
}
</style>
