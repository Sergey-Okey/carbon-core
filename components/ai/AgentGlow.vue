<template>
  <div class="agent-glow" aria-hidden="true">
    <canvas ref="canvasRef" class="agent-glow__canvas" />
  </div>
</template>

<script setup lang="ts">
import type { HeroGlowHandle } from '~/composables/useHeroGlow'
import { mountAgentGlow } from '~/composables/useHeroGlow'

// Один холст на экран: градиент hero-карточки — тот же OGL-шейдер, что в hero
// онбординга, но с палитрой агента из assets/styles/tokens/_agent.scss.
// Вне вьюпорта кадры стоят (pauseWhenHidden), reduced-motion — статичный кадр.
// Без WebGL холст не монтируется, и карточка остаётся на токене --agent-hero-low.
const canvasRef = ref<HTMLCanvasElement | null>(null)
let glow: HeroGlowHandle | null = null
let disposed = false

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function mount() {
  const canvas = canvasRef.value
  if (!canvas || !import.meta.client || glow) return
  const handle = await mountAgentGlow(canvas, { reduceMotion: prefersReducedMotion() })
  if (disposed) {
    handle?.dispose()
    return
  }
  glow = handle
  if (handle) canvas.classList.add('is-ready')
}

onMounted(() => {
  void mount()
})

onBeforeUnmount(() => {
  disposed = true
  glow?.dispose()
  glow = null
})
</script>

<style scoped lang="scss">
.agent-glow {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}

.agent-glow__canvas {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--duration-slow) var(--ease-standard);

  &.is-ready {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-glow__canvas {
    transition: none;
  }
}
</style>
