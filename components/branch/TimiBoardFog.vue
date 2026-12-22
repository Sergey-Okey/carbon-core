<template>
  <Transition name="board-fog">
    <div v-if="active" class="timi-board-fog" aria-hidden="true">
      <div class="timi-board-fog__mist timi-board-fog__mist--left" />
      <div class="timi-board-fog__mist timi-board-fog__mist--right" />
      <i
        v-for="(particle, index) in particles"
        :key="index"
        class="timi-board-fog__point"
        :style="particle"
      />
    </div>
  </Transition>
</template>

<script setup lang="ts">
defineProps<{ active: boolean }>()

// Stable positions: the decorative effect never regenerates on every render.
const particles = Array.from({ length: 28 }, (_, index) => ({
  '--x': ((index * 37 + 11) % 97 + 1) + '%',
  '--y': ((index * 53 + 7) % 95 + 2) + '%',
  '--size': (2 + (index % 3)) + 'px',
  '--dx': ((index * 17) % 105 - 52) + 'px',
  '--dy': ((index * 29) % 85 - 42) + 'px',
  '--duration': (3.4 + (index % 6) * 0.6) + 's',
  '--delay': -(index % 9) * 0.43 + 's',
}))
</script>

<style scoped lang="scss">
.timi-board-fog {
  position: absolute;
  inset: 0;
  // Above the Vue Flow viewport and selection, below fixed board controls.
  z-index: 10;
  overflow: hidden;
  background-color: var(--color-bg);
  opacity: 1;
  pointer-events: none;
  contain: paint;
}

.timi-board-fog__mist {
  position: absolute;
  inset: -18%;
  pointer-events: none;
  opacity: 0.6;
  background:
    radial-gradient(ellipse at 30% 42%, color-mix(in srgb, var(--color-text-primary) 11%, transparent), transparent 49%),
    radial-gradient(ellipse at 68% 60%, color-mix(in srgb, var(--color-accent) 9%, transparent), transparent 58%);
  animation: board-mist-drift 6s ease-in-out infinite alternate;

  &--right {
    opacity: 0.55;
    background:
      radial-gradient(ellipse at 74% 27%, color-mix(in srgb, var(--color-text-primary) 10%, transparent), transparent 47%),
      radial-gradient(ellipse at 18% 80%, color-mix(in srgb, var(--color-accent) 7%, transparent), transparent 54%);
    animation-delay: -2.6s;
    animation-direction: alternate-reverse;
  }
}

.timi-board-fog__point {
  position: absolute;
  inset-inline-start: var(--x);
  inset-block-start: var(--y);
  inline-size: var(--size);
  block-size: var(--size);
  border-radius: 50%;
  background: color-mix(in srgb, white 75%, var(--color-text-secondary));
  box-shadow: 0 0 6px color-mix(in srgb, var(--color-text-primary) 42%, transparent);
  opacity: 0.5;
  pointer-events: none;
  animation: board-point-drift var(--duration) ease-in-out var(--delay) infinite alternate;
}

@keyframes board-mist-drift {
  from { transform: translate3d(-4%, 2%, 0) scale(0.96); }
  to { transform: translate3d(4%, -3%, 0) scale(1.09); }
}

@keyframes board-point-drift {
  from {
    transform: translate3d(0, 0, 0);
    opacity: 0.22;
  }

  to {
    transform: translate3d(var(--dx), var(--dy), 0);
    opacity: 0.8;
  }
}

.board-fog-leave-active {
  transition: opacity 620ms ease-out;
}

.board-fog-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .timi-board-fog {
    display: none;
  }

  .timi-board-fog__mist,
  .timi-board-fog__point {
    animation: none;
  }
}
</style>