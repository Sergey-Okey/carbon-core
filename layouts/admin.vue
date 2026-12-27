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
  @include hide-scrollbar;
  background: var(--color-bg);
}


.admin-layout__content {
  min-block-size: 100%;
}
</style>
