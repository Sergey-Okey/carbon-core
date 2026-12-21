<template>
  <div class="auth-layout ui-brand-accent">
    <main class="auth-layout__content">
      <slot />
    </main>
    <ToastContainer />
  </div>
</template>

<script setup lang="ts">
</script>

<style scoped lang="scss">
.auth-layout {
  position: relative;
  block-size: 100vh;
  block-size: 100dvh;
  overflow: hidden;
  background: transparent;
}

.auth-layout__content {
  position: relative;
  z-index: 1;
  block-size: 100dvh;
  overflow: hidden;
  padding: 0;
}
</style>
