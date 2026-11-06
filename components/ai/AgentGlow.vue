<template>
  <div class="agent-glow" aria-hidden="true">
    <canvas ref="canvasRef" class="agent-glow__canvas" />
  </div>
</template>

<script setup lang="ts">
import type { HeroGlowHandle } from '~/composables/useHeroGlow'
import { mountDayGlow } from '~/composables/useHeroGlow'

// Один холст на поверхность агента. Волна — тот же OGL-шейдер, что в hero
// онбординга: прозрачный холст, пауза вне вьюпорта, смена темы без пересоздания
// контекста. `mountHeroGlow` здесь не годится — он красит фон секции.
const canvasRef = ref<HTMLCanvasElement | null>(null)
let glow: HeroGlowHandle | null = null
let disposed = false

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function mount() {
  const canvas = canvasRef.value
  if (!canvas || !import.meta.client || glow) return
  const handle = await mountDayGlow(canvas, { reduceMotion: prefersReducedMotion() })
  if (disposed) {
    handle?.dispose()
    return
  }
  glow = handle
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
  inset-inline: 0;
  inset-block-end: 0;
  z-index: 0;
  block-size: var(--space-16);
  overflow: hidden;
  pointer-events: none;

  // Свет живёт у нижней кромки и уходит в прозрачность кверху: шва между
  // полосой и поверхностью нет ни в тёмной, ни в светлой теме.
  mask-image: linear-gradient(to top, rgb(0 0 0) 0%, transparent 100%);
  -webkit-mask-image: linear-gradient(to top, rgb(0 0 0) 0%, transparent 100%);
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

// На светлой теме волна почти не видна: шейдер рисует её краской по светлому
// фону, и без приглушения она читалась бы серой полосой. Правило вынесено в
// отдельный не-scoped блок: сборщик Vue вешал `:global(...) &` на сам html.
@media (prefers-reduced-motion: reduce) {
  .agent-glow__canvas {
    transition: none;
  }
}
</style>

<style lang="scss">
html.light-theme .agent-glow__canvas.is-ready {
  opacity: 0.35;
}
</style>
