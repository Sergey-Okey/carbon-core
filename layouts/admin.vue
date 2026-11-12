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
  min-block-size: 100vh;
  min-block-size: 100dvh;
  overflow-x: hidden;
  background: var(--color-surface-0, #121212);
}

.admin-layout__content {
  min-block-size: 100dvh;
}
</style>
