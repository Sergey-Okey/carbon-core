<template>
  <Transition name="launch">
    <div
      v-if="visible"
      class="launch-screen"
      role="status"
      aria-live="polite"
      aria-label="Загрузка"
    >
      <DotSphereLoader
        mode="boot"
        :size="188"
        :rings="24"
        :segments="36"
        :cycle="BOOT_CYCLE_SEC"
        color="#ffffff"
        @ordered="onOrdered"
      />
    </div>
  </Transition>
</template>

<script setup lang="ts">
import {
  BOOT_CYCLE_SEC,
  BOOT_ORDERED_END,
} from '~/utils/dotSphereLoader'

const visible = ref(true)
const fallbackMs = Math.round(BOOT_CYCLE_SEC * BOOT_ORDERED_END * 1000) + 200
let fallbackTimer = 0

function finishLaunch() {
  visible.value = false
  if (!import.meta.client) return
  document.documentElement.classList.add('launch-ready')
  document.documentElement.dataset.launchComplete = '1'
  window.dispatchEvent(new CustomEvent('cof:launch-complete'))
}

function onOrdered() {
  if (fallbackTimer) {
    window.clearTimeout(fallbackTimer)
    fallbackTimer = 0
  }
  finishLaunch()
}

onMounted(() => {
  // Hard cap so a broken loader can never leave the black boot screen forever.
  fallbackTimer = window.setTimeout(() => {
    fallbackTimer = 0
    finishLaunch()
  }, Math.min(fallbackMs, 2800))
})

onUnmounted(() => {
  if (fallbackTimer) window.clearTimeout(fallbackTimer)
})
</script>

<style scoped lang="scss">
.launch-screen {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: grid;
  place-items: center;
  background: var(--color-bg);
}

.launch-leave-active {
  pointer-events: none;
  transition: opacity var(--transition-emphasized);
}

.launch-leave-from,
.launch-leave-to {
  pointer-events: none;
}

.launch-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .launch-leave-active {
    transition-duration: 160ms;
  }
}
</style>
