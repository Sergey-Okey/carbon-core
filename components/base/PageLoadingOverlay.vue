<template>
  <Transition name="page-load">
    <div
      v-if="visible"
      class="page-loading"
      role="status"
      aria-live="polite"
      aria-label="Загрузка страницы"
    >
      <DotSphereLoader
        ref="loaderRef"
        mode="adaptive"
        :size="128"
        :rings="20"
        :segments="30"
        :color="dotColor"
      />
    </div>
  </Transition>
</template>

<script setup lang="ts">
type LoaderExpose = { finish: () => Promise<void> }

const visible = ref(false)
const loaderRef = ref<LoaderExpose | null>(null)
// Canvas не понимает currentColor/var(): токен резолвим в конкретный цвет
// при показе, поэтому сфера читается и в тёмной, и в светлой теме.
const dotColor = ref<string | undefined>(undefined)
let hideTimer = 0
let showTimer = 0
let closing = false
let bootstrapped = false
let launchDone = false
const SHOW_DELAY = 100

function resolveDotColor() {
  if (!import.meta.client) return
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--color-text-primary')
    .trim()
  dotColor.value = value || undefined
}

function markLaunchDone() {
  launchDone = true
}

onMounted(() => {
  const nuxtApp = useNuxtApp()
  resolveDotColor()
  window.addEventListener('cof:launch-complete', markLaunchDone)
  window.setTimeout(markLaunchDone, 6000)

  nuxtApp.hook('page:start', () => {
    if (!bootstrapped || !launchDone) return
    closing = false
    if (hideTimer) {
      window.clearTimeout(hideTimer)
      hideTimer = 0
    }
    if (showTimer) window.clearTimeout(showTimer)
    showTimer = window.setTimeout(() => {
      resolveDotColor()
      visible.value = true
      showTimer = 0
    }, SHOW_DELAY)
  })

  const endLoading = async () => {
    if (!bootstrapped) {
      bootstrapped = true
      return
    }
    if (showTimer) {
      window.clearTimeout(showTimer)
      showTimer = 0
      return
    }
    if (!visible.value || closing) return
    closing = true

    try {
      await nextTick()
      await loaderRef.value?.finish()
    } catch {
      visible.value = false
    }

    hideTimer = window.setTimeout(() => {
      visible.value = false
      hideTimer = 0
      closing = false
    }, 120)
  }

  nuxtApp.hook('page:finish', () => {
    void endLoading()
  })
  nuxtApp.hook('page:loading:end', () => {
    void endLoading()
  })
})

onUnmounted(() => {
  window.removeEventListener('cof:launch-complete', markLaunchDone)
  if (showTimer) window.clearTimeout(showTimer)
  if (hideTimer) window.clearTimeout(hideTimer)
})
</script>

<style scoped lang="scss">
.page-loading {
  position: fixed;
  inset: 0;
  // Слой --z-tooltip (7000): выше модалок (5000) и выпадашек (5200),
  // но ниже тостов (10000) — загрузка перекрывает страницу, тосты остаются видны.
  z-index: var(--z-tooltip);
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--color-bg) 78%, transparent);
  pointer-events: all;
}

.page-load-enter-active,
.page-load-leave-active {
  transition: opacity var(--transition-emphasized);
}

.page-load-enter-from,
.page-load-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .page-load-enter-active,
  .page-load-leave-active {
    transition: none;
  }
}
</style>
