<template>
  <nav class="admin-tabs" aria-label="Разделы админки">
    <button
      v-for="item in sections"
      :key="item.id"
      type="button"
      class="admin-tabs__item"
      :class="{ 'is-active': modelValue === item.id }"
      :aria-current="modelValue === item.id ? 'page' : undefined"
      @click="emit('update:modelValue', item.id)"
    >
      <span class="admin-tabs__icon" aria-hidden="true">
        <component :is="item.icon" :size="16" />
      </span>
      <span class="admin-tabs__label">{{ item.label }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

export type AdminTabItem = { id: string; label: string; icon: Component }

defineProps<{
  sections: AdminTabItem[]
  modelValue: string
}>()

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()
</script>

<style scoped lang="scss">
.admin-tabs {
  position: sticky;
  inset-block-start: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  inline-size: 100%;
  padding: var(--space-1);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--admin-surface-raised) 92%, transparent);
  backdrop-filter: blur(14px);
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.admin-tabs__item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  white-space: nowrap;
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  }

  &.is-active {
    background: color-mix(in srgb, var(--admin-glow) 20%, transparent);
    border-color: color-mix(in srgb, var(--admin-glow) 45%, transparent);
    color: var(--admin-glow-ink);
    box-shadow:
      0 0 0 1px color-mix(in srgb, var(--admin-glow-strong) 22%, transparent) inset,
      0 10px 26px -18px var(--admin-glow);
  }

  &:focus-visible {
    outline: 2px solid var(--admin-glow-strong);
    outline-offset: 2px;
  }
}

.admin-tabs__icon {
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
}

@include mobile {
  .admin-tabs__item {
    padding-inline: var(--space-2);
    font-size: var(--text-xs);
  }
}
</style>
