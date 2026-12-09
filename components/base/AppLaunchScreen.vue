<template>
  <Transition name="launch">
    <div
      v-if="visible"
      class="launch-screen"
      role="status"
      aria-live="polite"
      :aria-label="hasError ? 'Ошибка загрузки' : 'Загрузка'"
    >
      <div v-if="hasError" class="launch-screen__recovery">
        <p>Не удалось загрузить приложение. Проверьте соединение и повторите.</p>
        <button ref="retryButton" type="button" class="launch-screen__retry" @click="emit('retry')">
          Повторить загрузку
        </button>
      </div>
      <DotSphereLoader
        v-else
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

const props = withDefaults(
  defineProps<{ ready?: boolean; error?: boolean; instant?: boolean }>(),
  {
    ready: true,
    error: false,
    instant: false,
  },
)
const emit = defineEmits<{ retry: [] }>()
const visible = ref(!props.instant)
const animationReady = ref(false)
const timedOut = ref(false)
const hasError = computed(() => props.error || timedOut.value)
const retryButton = ref<HTMLButtonElement | null>(null)
const fallbackMs = Math.round(BOOT_CYCLE_SEC * BOOT_ORDERED_END * 1000) + 200
let fallbackTimer = 0
let readinessTimer = 0

function markLaunchComplete() {
  if (!import.meta.client) return
  document.documentElement.classList.add('launch-ready')
  document.documentElement.dataset.launchComplete = '1'
  window.dispatchEvent(new CustomEvent('cof:launch-complete'))
}

function clearLaunchTimers() {
  if (fallbackTimer) {
    window.clearTimeout(fallbackTimer)
    fallbackTimer = 0
  }
  if (readinessTimer) {
    window.clearTimeout(readinessTimer)
    readinessTimer = 0
  }
}

function startLaunch() {
  clearLaunchTimers()
  animationReady.value = false
  timedOut.value = false
  visible.value = true
  document.documentElement.classList.remove('launch-ready')
  delete document.documentElement.dataset.launchComplete
  fallbackTimer = window.setTimeout(onOrdered, Math.min(fallbackMs, 2800))
  if (!props.ready) {
    readinessTimer = window.setTimeout(() => { timedOut.value = true }, 30_000)
  }
}

function finishLaunch() {
  if (!visible.value || !props.ready || hasError.value || !animationReady.value) return
  visible.value = false
  markLaunchComplete()
}

function onOrdered() {
  if (fallbackTimer) {
    window.clearTimeout(fallbackTimer)
    fallbackTimer = 0
  }
  animationReady.value = true
  finishLaunch()
}

watch(() => props.ready, (ready) => {
  if (!ready) return
  window.clearTimeout(readinessTimer)
  readinessTimer = 0
  timedOut.value = false
  finishLaunch()
}, { flush: 'post' })

watch(() => props.instant, (instant) => {
  if (instant) {
    clearLaunchTimers()
    visible.value = false
    animationReady.value = false
    timedOut.value = false
    markLaunchComplete()
    return
  }
  startLaunch()
}, { flush: 'post' })

watch(hasError, async (error) => {
  if (!error) return
  await nextTick()
  retryButton.value?.focus({ preventScroll: true })
}, { flush: 'post' })

onMounted(() => {
  if (props.instant) {
    markLaunchComplete()
    return
  }
  startLaunch()
  // A stalled restore or lazy chunk must offer recovery, never reveal stale content.
  if (hasError.value) retryButton.value?.focus({ preventScroll: true })
})

onUnmounted(() => {
  clearLaunchTimers()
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

.launch-screen__recovery {
  display: grid;
  justify-items: center;
  gap: var(--panel-gap);
  max-inline-size: 32rem;
  padding: var(--panel-padding);
  color: var(--color-text-primary);
  text-align: center;
}

.launch-screen__retry {
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-4);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  color: var(--color-text-primary);
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: var(--space-1);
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
    transition-duration: var(--duration-fast);
  }
}
</style>
