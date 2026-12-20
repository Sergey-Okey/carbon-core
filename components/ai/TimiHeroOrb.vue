<template>
  <button
    ref="orb"
    class="timi-hero-orb"
    type="button"
    aria-label="Шар Тими"
    @click="burst"
    @pointerdown="hold"
    @pointermove="move"
    @pointerup="release"
    @pointercancel="release"
    @lostpointercapture="release"
  >
    <canvas ref="canvas" class="timi-hero-orb__canvas" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ animated: boolean }>()
const orb = ref<HTMLButtonElement>()
const canvas = ref<HTMLCanvasElement>()

// Same normalized Fibonacci surface, perspective and depth buckets as the Expo orb.
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
const OPACITY = [0.24, 0.39, 0.65, 0.92]
const points = Array.from({ length: 300 }, (_, index) => {
  const y = 1 - 2 * (index + 0.5) / 300
  return { y, ring: Math.sqrt(1 - y * y), angle: index * GOLDEN, grain: (index * 13 % 87) / 86 }
})
let resize: ResizeObserver | undefined
let reduced: MediaQueryList | undefined
let frame = 0
let lastFrame = 0
let time = 0
let effectAt = -Infinity
let activePointer: number | null = null
let pressure = 0
let x = 0.5
let y = 0.5
let aimX = 0.5
let aimY = 0.5

function canAnimate() {
  return props.animated && !reduced?.matches && !document.hidden
}

function render(effect: number) {
  const el = canvas.value
  const ctx = el?.getContext('2d')
  if (!el || !ctx) return
  const size = el.width
  const wave = time * 0.68
  const tilt = 0.25 + 0.09 * Math.sin(wave)
  const cosTilt = Math.cos(tilt)
  const sinTilt = Math.sin(tilt)
  ctx.clearRect(0, 0, size, size)
  // Paint neutral ink; currentColor applied by CSS supplies the app theme.
  ctx.fillStyle = '#fff'
  for (const point of points) {
    const spin = time * 0.43 + effect * (0.25 + 0.8 * point.grain)
    const bloom = 0.05 * Math.sin(wave) * Math.cos(point.angle * 5 + wave + point.y * 3)
    const radial = point.ring * (1 + bloom + effect * (0.05 + point.grain * 0.16))
    const dx = Math.cos(point.angle + spin) * radial
    const dz = Math.sin(point.angle + spin) * radial
    const dy = point.y * (1 + 0.03 * Math.sin(wave + point.y * 4))
    const vertical = dy * cosTilt - dz * sinTilt
    const depth = dz * cosTilt + dy * sinTilt
    const perspective = 2.8 / (2.8 - depth * 0.33)
    const front = Math.max(0, Math.min(1, (depth + 1) / 2))
    const px = 0.5 + (dx * 0.986 - vertical * 0.165) * perspective * 0.383
    const py = 0.5 + (vertical * 0.986 + dx * 0.165) * perspective * 0.383
    const distX = px - x
    const distY = py - y
    const local = pressure * Math.exp(-13 * (distX ** 2 + distY ** 2))
    const screenX = px + (x - 0.5) * pressure * 0.14 - distX * local * 0.31
    const screenY = py + (y - 0.5) * pressure * 0.14 - distY * local * 0.31
    ctx.globalAlpha = OPACITY[Math.min(3, Math.floor(front * 4))]
    ctx.beginPath()
    ctx.arc(screenX * size, screenY * size, (0.00155 + front * 0.0028 + point.grain * 0.0007) * size, 0, Math.PI * 2)
    ctx.fill()
  }
}

function tick(timestamp: number) {
  const dt = lastFrame ? Math.min(timestamp - lastFrame, 40) / 1000 : 0
  lastFrame = timestamp
  const follow = 1 - Math.exp(-dt * 14)
  const held = Number(activePointer !== null)
  pressure += (held - pressure) * (1 - Math.exp(-dt * (held ? 9 : 6)))
  x += (aimX - x) * follow
  y += (aimY - y) * follow
  const elapsed = timestamp - effectAt
  const effect = elapsed < 0 ? 0
    : elapsed < 190 ? 0.52 * (1 - (1 - elapsed / 190) ** 2)
      : 0.52 * Math.max(0, 1 - (elapsed - 190) / 620) ** 3
  time += dt * (1 + pressure * 0.65 + effect * 0.6)
  render(effect)
  frame = requestAnimationFrame(tick)
}

function syncMotion() {
  cancelAnimationFrame(frame)
  lastFrame = 0
  if (canAnimate()) frame = requestAnimationFrame(tick)
  else {
    pressure = 0
    activePointer = null
    render(0)
  }
}

function measure() {
  if (!canvas.value || !orb.value) return
  const pixels = Math.max(1, Math.round(orb.value.clientWidth * Math.min(devicePixelRatio || 1, 2)))
  if (canvas.value.width !== pixels || canvas.value.height !== pixels) {
    canvas.value.width = pixels
    canvas.value.height = pixels
  }
  render(0)
}

function move(event: PointerEvent) {
  if (event.pointerId !== activePointer || !orb.value) return
  const bounds = orb.value.getBoundingClientRect()
  aimX = Math.min(1, Math.max(0, (event.clientX - bounds.left) / Math.max(1, bounds.width)))
  aimY = Math.min(1, Math.max(0, (event.clientY - bounds.top) / Math.max(1, bounds.height)))
}

function hold(event: PointerEvent) {
  if (activePointer !== null || event.button !== 0 || !canAnimate()) return
  activePointer = event.pointerId
  orb.value?.setPointerCapture(event.pointerId)
  move(event)
}

function release(event: PointerEvent) {
  if (event.pointerId === activePointer) activePointer = null
}

function burst() {
  if (canAnimate()) effectAt = performance.now()
}

onMounted(() => {
  reduced = matchMedia('(prefers-reduced-motion: reduce)')
  reduced.addEventListener('change', syncMotion)
  document.addEventListener('visibilitychange', syncMotion)
  if (orb.value && typeof ResizeObserver !== 'undefined') {
    resize = new ResizeObserver(measure)
    resize.observe(orb.value)
  }
  measure()
  syncMotion()
})
watch(() => props.animated, syncMotion)

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resize?.disconnect()
  reduced?.removeEventListener('change', syncMotion)
  document.removeEventListener('visibilitychange', syncMotion)
})
</script>

<style scoped lang="scss">
.timi-hero-orb {
  position: relative;
  inline-size: 100%;
  block-size: 100%;
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  cursor: grab;
  touch-action: none;
  user-select: none;

  &:active { cursor: grabbing; }
  &:focus-visible { @include input-focus; }
}

.timi-hero-orb__canvas {
  display: block;
  inline-size: 100%;
  block-size: 100%;
  filter: var(--timi-orb-filter, none);
  pointer-events: none;
}

:global(.light-theme) .timi-hero-orb__canvas {
  --timi-orb-filter: invert(1);
}
</style>
