<template>
  <g class="timi-path" fill="none" pointer-events="none" aria-hidden="true">
    <path :d="path" class="signal-line" />
    <path v-for="part in parts" :key="part" :d="path" :class="part" v-bind="{ pathLength: 100 }" />
  </g>
</template>

<script setup lang="ts">
defineProps<{ path: string }>()
const parts = ['signal-tail', 'signal-trail', 'signal-core']
</script>

<style scoped lang="scss">
.timi-path {
  stroke-linecap: round;
  stroke: var(--color-agent-gradient-core);
  stroke-width: 2;
}

.signal-line {
  filter: drop-shadow(0 0 var(--space-1) var(--color-agent-gradient-core));
}

.signal-tail, .signal-trail, .signal-core {
  display: none;
  @media (prefers-reduced-motion: no-preference) {
    display: inline;
    stroke-dasharray: var(--length) 140;
    animation: timi-trace 2s linear infinite;
  }
}

.signal-tail {
  --length: 16;
  stroke-width: 4;
  opacity: 0.45;
}

.signal-trail {
  --length: 8;
  stroke: var(--color-agent-gradient-edge);
  filter: drop-shadow(0 0 var(--space-1) var(--color-agent-gradient-core));
}

.signal-core {
  --length: 0.2;
  stroke-width: 5;
  stroke: var(--color-agent-gradient-edge);
  filter: drop-shadow(0 0 var(--space-1) var(--color-agent-gradient-core));
}

@keyframes timi-trace {
  from { stroke-dashoffset: var(--length); }
  to { stroke-dashoffset: calc(var(--length) - 120); }
}
</style>
