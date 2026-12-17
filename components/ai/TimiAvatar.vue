<template>
  <span class="timi-avatar" :style="{ inlineSize: size + 'px', blockSize: size + 'px' }" aria-hidden="true">
    <img :src="settings.theme === 'dark' ? '/cof-timi-dark.png' : '/cof-timi-light.png'"
      width="418" height="418" alt="" draggable="false" />
  </span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 20 })
const settings = useSettingsStore()
</script>

<style scoped lang="scss">
.timi-avatar {
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
  vertical-align: middle;
  border-radius: var(--radius-full);
  overflow: hidden;
  pointer-events: none;

  img {
    display: block;
    width: 100%;
    height: 100%;
    transform: scale(1.38);
  }
}
</style>
