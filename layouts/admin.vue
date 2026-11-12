<template>
  <div class="admin-layout">
    <main class="admin-layout__content">
      <slot />
    </main>
    <ToastContainer />
  </div>
</template>

<script setup lang="ts">
</script>

<style scoped lang="scss">
.admin-layout {
  block-size: 100vh;
  block-size: 100dvh;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  background: var(--color-surface-0, #121212);
}

.admin-layout::-webkit-scrollbar {
  display: block;
  width: 8px;
}

.admin-layout::-webkit-scrollbar-thumb {
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-secondary) 45%, transparent);
}

.admin-layout__content {
  min-block-size: 100%;
}
</style>
