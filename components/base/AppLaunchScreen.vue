<template>
  <Transition name="launch">
    <div
      v-if="visible"
      class="launch-screen"
      role="status"
      aria-live="polite"
      aria-label="Загрузка"
    >
      <span class="launch-screen__indicator">
        <AppSpinner shape="circle" size="md" aria-hidden="true" />
      </span>
    </div>
  </Transition>
</template>

<script setup lang="ts">
/** Прежняя длительность загрузочного экрана: не дольше 2.8 с, иначе чёрный экран задержится. */
const LAUNCH_MS = 2800

const visible = ref(true)
let launchTimer = 0

function finishLaunch() {
  visible.value = false
  if (!import.meta.client) return
  document.documentElement.classList.add('launch-ready')
  document.documentElement.dataset.launchComplete = '1'
  window.dispatchEvent(new CustomEvent('cof:launch-complete'))
}

onMounted(() => {
  // Hard cap so a broken boot can never leave the black boot screen forever.
  launchTimer = window.setTimeout(() => {
    launchTimer = 0
    finishLaunch()
  }, LAUNCH_MS)
})

onUnmounted(() => {
  if (launchTimer) window.clearTimeout(launchTimer)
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

.launch-screen .launch-screen__indicator {
  display: inline-flex;

  /* Размер кружка задан внутри AppSpinner (.shape-circle.size-md), поэтому
     увеличиваем его селектором специфичнее — экран один, мельчить незачем. */
  :deep(.app-spinner) {
    inline-size: var(--space-16);
    block-size: var(--space-16);
    min-inline-size: var(--space-16);
    min-block-size: var(--space-16);
  }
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
