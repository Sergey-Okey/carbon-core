<template>
  <AppButton
    class="theme-toggle-button"
    type="button"
    variant="ghost"
    icon-only
    :aria-label="label"
    :title="label"
    @click="toggleTheme"
  >
    <Sun v-if="settingsStore.theme === 'dark'" :size="16" aria-hidden="true" />
    <Moon v-else :size="16" aria-hidden="true" />
  </AppButton>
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
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  min-block-size: var(--touch-target);
}
</style>
