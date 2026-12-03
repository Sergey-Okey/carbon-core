<template>
  <svg
    class="timi-avatar"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M12 5.2V3.4"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
    />
    <circle cx="12" cy="2.4" r="1.2" fill="currentColor" />
    <rect
      x="3.2"
      y="5.2"
      width="17.6"
      height="15"
      rx="7"
      fill="color-mix(in srgb, currentColor 16%, transparent)"
      stroke="currentColor"
      stroke-width="1.6"
    />
    <circle cx="9" cy="11.4" r="1.35" fill="currentColor" />
    <circle cx="15" cy="11.4" r="1.35" fill="currentColor" />
    <path
      d="M9.2 15.1c.8.9 1.8 1.3 2.8 1.3s2-.4 2.8-1.3"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
    />
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 18 })
</script>

<style scoped lang="scss">
.timi-avatar {
  display: inline-block;
  flex: 0 0 auto;
  // Иконка агента — знак, а не часть интерфейса: пользовательский акцент её не красит.
  color: var(--color-accent-brand);
  vertical-align: -3px;
}
</style>
