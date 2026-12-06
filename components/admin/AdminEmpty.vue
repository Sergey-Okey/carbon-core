<template>
  <div class="admin-empty">
    <p class="admin-empty__title">{{ title }}</p>
    <p class="admin-empty__text">{{ text }}</p>
    <AppButton v-if="actionLabel" variant="ghost" size="sm" type="button" @click="emit('action')">
      {{ actionLabel }}
    </AppButton>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    text: string
    actionLabel?: string
  }>(),
  { actionLabel: undefined }
)

const emit = defineEmits<{ (e: 'action'): void }>()
</script>

<style scoped lang="scss">
.admin-empty {
  display: grid;
  gap: var(--space-2);
  padding-block: var(--space-2);
}

.admin-empty__title {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
}

.admin-empty__text {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}
</style>
