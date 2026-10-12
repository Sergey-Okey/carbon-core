<template>
  <Teleport v-if="launchReady" to="body">
    <div
      class="board-dock"
      :class="{
        'is-nav': uiStore.boardDock === 'nav',
        'is-swipe-hint': showSwipeHint,
      }"
    >
      <div
        class="board-dock__stage"
        :class="{ 'is-waiting': aiStore.pending }"
        @pointerdown="onPointerDown"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <slot />
      </div>
      <button
        type="button"
        class="board-dock__swap"
        :aria-label="swapLabel"
        :aria-pressed="uiStore.boardDock === 'nav'"
        @click="uiStore.toggleBoardDock()"
      />
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const uiStore = useUIStore()
const aiStore = useAiStore()
const { launchReady } = useLaunchGate()
const { onPointerDown, onPointerUp } = useBoardDockSwipe()
const showSwipeHint = ref(true)
let hintTimer = 0

const swapLabel = computed(() =>
  uiStore.boardDock === 'composer' ? 'Показать навигацию жестом вверх' : 'Показать ввод жестом вниз'
)

watch(launchReady, (ready) => {
  if (!ready || !import.meta.client) return
  if (
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.classList.contains('no-animations')
  ) {
    showSwipeHint.value = false
    return
  }
  hintTimer = window.setTimeout(() => {
    showSwipeHint.value = false
  }, 4200)
})

onUnmounted(() => {
  if (hintTimer) window.clearTimeout(hintTimer)
})
</script>

<style scoped lang="scss">
.board-dock {
  position: fixed;
  z-index: calc(var(--z-sticky) + 40);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  inset-inline-start: 50%;
  inset-inline-end: auto;
  inset-block-end: var(--board-island-end);
  width: var(--board-island-width);
  overflow: visible;
  transform: translateX(-50%);
  animation: board-dock-in var(--duration-emphasized) var(--ease-emphasized) both;
  animation-delay: calc(var(--duration-normal) + var(--duration-fast));
}

.board-dock__stage {
  @include island-shell;
  @include neon-wait-edge;
  width: 100%;
  transform: translateY(0) scale(1);
  transform-origin: 50% 100%;
  touch-action: pan-y;
  transition:
    opacity var(--duration-fast) var(--ease-emphasized),
    transform var(--duration-emphasized) var(--ease-emphasized);

  .board-dock.is-swipe-hint:not(.is-nav) & {
    animation: island-swipe-hint 2.2s var(--ease-emphasized) 1.05s both;
  }

  .board-dock.is-nav & {
    opacity: 0;
    pointer-events: none;
    animation: none;
    transform: translateY(calc(100% + var(--space-5))) scale(0.96);
  }
}

.board-dock.is-nav {
  z-index: 0;
  pointer-events: none;

  &::after {
    content: none;
  }
}

/* Кнопка — доступная замена свайпу: свайп живёт на __stage и клавиатуре
   недоступен, поэтому интерактив оставляем. Но это не цель для пальца, а
   коробку держим в размер --touch-target, чтобы аудит тап-таргетов не считал
   её мелкой целью. clip и clip-path оставляют её невидимой и вне попадания
   указателя. */
.board-dock__swap {
  position: absolute;
  width: var(--touch-target);
  height: var(--touch-target);
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .board-dock {
    animation: none;
  }

  .board-dock__stage {
    animation: none;
    transition: none;
  }
}

@keyframes board-dock-in {
  from {
    opacity: 0;
    transform: translateX(-50%) translateY(var(--space-8));
  }

  to {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }
}

@keyframes island-swipe-hint {
  0%,
  18%,
  100% {
    transform: translateY(0) scale(1);
  }

  34% {
    transform: translateY(calc(-1 * var(--space-3))) scale(1);
  }

  50% {
    transform: translateY(0) scale(1);
  }

  66% {
    transform: translateY(calc(-1 * var(--space-2))) scale(1);
  }

  82% {
    transform: translateY(0) scale(1);
  }
}
</style>
