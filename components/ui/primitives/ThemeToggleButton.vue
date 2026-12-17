<template>
  <button
    class="theme-toggle-button"
    type="button"
    :aria-label="label"
    @click="toggleTheme"
  >
    <Sun v-if="settingsStore.theme === 'dark'" :size="16" />
    <Moon v-else :size="16" />
  </button>
</template>

<script setup lang="ts">
import Moon from 'lucide-vue-next/dist/esm/icons/moon.js'
import Sun from 'lucide-vue-next/dist/esm/icons/sun.js'

const settingsStore = useSettingsStore()

const label = computed(() =>
  settingsStore.theme === 'dark'
    ? 'Переключить на светлую тему'
    : 'Переключить на тёмную тему'
)

function toggleTheme() {
  settingsStore.setTheme(settingsStore.theme === 'dark' ? 'light' : 'dark')
}
</script>

<style scoped lang="scss">
.theme-toggle-button {
  @include surface-panel;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--touch-target);
  height: var(--touch-target);
  padding: 0;
  border-radius: var(--radius-full);
  color: var(--color-text-primary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    border-color var(--transition-standard),
    transform var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface-1));
    color: var(--color-text-primary);
    transform: translateY(-1px);
  }

  &:active {
    transform: translateY(0);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}
</style>
