<template>
  <nav ref="navEl" class="admin-island" aria-label="Разделы админки">
    <button
      v-for="item in sections"
      :key="item.id"
      :id="`admin-tab-${item.id}`"
      type="button"
      class="admin-island__item"
      :class="{ 'is-active': modelValue === item.id }"
      :aria-label="item.label"
      :aria-current="modelValue === item.id ? 'page' : undefined"
      @click="emit('update:modelValue', item.id)"
    >
      <span class="admin-island__icon" aria-hidden="true">
        <component :is="item.icon" :size="18" />
      </span>
      <span class="admin-island__label">{{ item.label }}</span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

export type AdminNavItem = { id: string; label: string; icon: Component }

const props = defineProps<{
  sections: AdminNavItem[]
  modelValue: string
}>()

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const navEl = ref<HTMLElement | null>(null)

// Активный раздел всегда на виду: остров прокручивается на узком экране.
watch(
  () => props.modelValue,
  async (value) => {
    await nextTick()
    const target = navEl.value?.querySelector<HTMLElement>(`#admin-tab-${value}`)
    target?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }
)
</script>

<style scoped lang="scss">
.admin-island {
  @include glass;
  position: fixed;
  inset-inline: 0;
  inset-block-end: max(var(--space-4), env(safe-area-inset-bottom, 0px));
  z-index: var(--z-sticky);
  display: flex;
  align-items: center;
  gap: var(--space-1);
  width: fit-content;
  max-width: min(1100px, calc(100dvw - 2 * var(--space-4)));
  margin-inline: auto;
  padding: var(--space-1);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background-color: var(--glass-surface);
  color: var(--color-text-primary);
  overflow-x: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.admin-island__item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-height: var(--control-height-md);
  padding: var(--space-1) var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    border-color var(--transition-standard);

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  }

  &.is-active {
    border-color: var(--ui-border);
    background: color-mix(in srgb, var(--accent) 16%, var(--color-surface-2));
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--focus-ring-color);
    outline-offset: 2px;
  }
}

.admin-island__icon {
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
}

.admin-island__label {
  @include mobile {
    display: none;
  }
}

@include mobile {
  .admin-island {
    inset-inline: var(--space-3);
    width: auto;
    max-width: none;
    justify-content: flex-start;
  }

  .admin-island__item {
    min-height: var(--touch-target);
    min-width: var(--touch-target);
    justify-content: center;
    padding-inline: var(--space-2);
  }
}
</style>