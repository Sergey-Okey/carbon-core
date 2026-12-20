<template>
  <aside class="brand-stage" :class="{ 'brand-stage--ambient': ambient }" :aria-hidden="ambient ? true : undefined" @pointermove="moveRipple" @pointerleave="leaveRipple" @pointercancel="leaveRipple">
    <div class="brand-stage__visual" :class="{ 'is-live': live }" :role="ambient ? undefined : 'img'"
      :aria-label="ambient ? undefined : 'Пиксельный знак COF в волне'">
      <div ref="shaderRoot" class="brand-stage__shader" aria-hidden="true" @webglcontextlost.capture="disposeWave" />
      <svg class="brand-stage__scene" viewBox="0 0 640 360" :preserveAspectRatio="ambient ? 'xMidYMid slice' : 'xMidYMid meet'" aria-hidden="true" focusable="false">
        <defs>
          <pattern :id="gridId" width="7" height="7" patternUnits="userSpaceOnUse">
            <rect width="3" height="3" rx="1.15" />
          </pattern>
          <mask :id="pixelId" x="0" y="0" width="640" height="360" maskUnits="userSpaceOnUse" mask-type="alpha">
            <rect width="640" height="360" :fill="'url(#' + gridId + ')'" />
          </mask>
          <g v-if="!ambient" :id="markId">
            <rect v-for="pixel in markPixels" :key="pixel.key" :x="pixel.x" :y="pixel.y" width="9" height="9" rx="3.5" />
          </g>
        </defs>

        <g :mask="'url(#' + pixelId + ')'">
          <g class="brand-stage__folds">
            <path class="brand-stage__trace" :d="wave" stroke-width="92" />
            <path class="brand-stage__trace brand-stage__trace--echo" :d="echo" stroke-width="29" />
          </g>
        </g>

        <use v-if="!ambient" class="brand-stage__word" :href="'#' + markId" />
      </svg>
    </div>
  </aside>
</template>

<script setup lang="ts">
import type { ShaderMount } from '@paper-design/shaders'
import { cofGlyphs, cofWaveShader } from './cofWaveShader'

const props = defineProps<{ ambient?: boolean }>()

const shaderRoot = ref<HTMLElement | null>(null)
const live = ref(false)
let renderer: ShaderMount | undefined
let themeObserver: MutationObserver | undefined
let media: MediaQueryList | undefined
let revision = 0
let rippleFrame = 0
let lastRippleTime = 0
const ripple = { x: 0.5, y: 0.5, strength: 0 }
const rippleTarget = { ...ripple }

function paintRipple(time: number) {
  rippleFrame = 0
  if (!renderer) return
  const dt = lastRippleTime ? Math.min(time - lastRippleTime, 48) : 16
  lastRippleTime = time
  const move = 1 - Math.exp(-dt / 85)
  const fade = 1 - Math.exp(-dt / 170)
  ripple.x += (rippleTarget.x - ripple.x) * move
  ripple.y += (rippleTarget.y - ripple.y) * move
  ripple.strength += (rippleTarget.strength - ripple.strength) * fade
  const pending = Math.abs(ripple.x - rippleTarget.x) + Math.abs(ripple.y - rippleTarget.y)
    + Math.abs(ripple.strength - rippleTarget.strength) > 0.002
  if (!pending) Object.assign(ripple, rippleTarget)
  renderer.setUniforms({ u_ripple: [ripple.x, ripple.y, ripple.strength] })
  if (pending) rippleFrame = requestAnimationFrame(paintRipple)
  else lastRippleTime = 0
}

function moveRipple(event: PointerEvent) {
  if (!renderer || event.pointerType !== 'mouse') return
  const root = shaderRoot.value
  if (!root) return
  const bounds = root.getBoundingClientRect()
  if (!bounds.width || !bounds.height) return
  rippleTarget.x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width))
  rippleTarget.y = Math.min(1, Math.max(0, (bounds.bottom - event.clientY) / bounds.height))
  if (ripple.strength === 0) {
    ripple.x = rippleTarget.x
    ripple.y = rippleTarget.y
  }
  rippleTarget.strength = 1
  if (!rippleFrame) rippleFrame = requestAnimationFrame(paintRipple)
}

function leaveRipple() {
  rippleTarget.strength = 0
  if (renderer && !rippleFrame) rippleFrame = requestAnimationFrame(paintRipple)
}

function disposeWave() {
  if (rippleFrame) cancelAnimationFrame(rippleFrame)
  rippleFrame = 0
  lastRippleTime = 0
  rippleTarget.strength = 0
  ripple.strength = 0
  revision += 1
  live.value = false
  themeObserver?.disconnect()
  themeObserver = undefined
  renderer?.dispose()
  renderer = undefined
}

async function syncWave() {
  disposeWave()
  const root = shaderRoot.value
  if (!root || !media?.matches) return
  const request = revision

  try {
    const { ShaderMount, getShaderColorFromString } = await import('@paper-design/shaders')
    if (request !== revision || !media.matches) return

    const ink = () => ({
      u_ink: getShaderColorFromString(getComputedStyle(root).color),
    })
    renderer = new ShaderMount(root, cofWaveShader, {
      ...ink(),
      u_ripple: [0.5, 0.5, 0],
      u_showMark: props.ambient ? 0 : 1,
    }, { alpha: true }, props.ambient ? 0.45 : 1, 0, 1, 700_000)
    live.value = true
    themeObserver = new MutationObserver(() => renderer?.setUniforms(ink()))
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] })
  } catch {
    // Keep the SVG scene when WebGL is unavailable.
    root.replaceChildren()
    disposeWave()
  }
}

onMounted(() => {
  media = window.matchMedia('(prefers-reduced-motion: no-preference)')
  media.addEventListener('change', syncWave)
  void syncWave()
})

onBeforeUnmount(() => {
  media?.removeEventListener('change', syncWave)
  disposeWave()
})
const id = useId()
const gridId = `${id}-grid`
const pixelId = `${id}-pixels`
const markId = `${id}-cof`
const wave = 'M-70 253 C83 253 123 75 228 121 S371 252 461 192 S535 110 710 138'
const echo = 'M-55 286 C108 279 119 125 219 153 S374 286 466 226 S550 140 704 172'

const markPixels = cofGlyphs.flatMap((glyph, letter) =>
  glyph.flatMap((line, row) => [...line].flatMap((dot, column) => dot === '1' ? [{
    key: `${letter}-${row}-${column}`,
    x: 184 + (letter * 9 + column) * 11,
    y: 131 + row * 11,
  }] : []))
)
</script>

<style scoped lang="scss">
.brand-stage {
  --scene-ink: var(--color-text-inverse);
  --scene-muted: color-mix(in srgb, var(--scene-ink) 70%, var(--auth-brand-surface));
  --scene-wave: color-mix(in srgb, var(--scene-ink) 30%, var(--auth-brand-surface));

  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  align-items: center;
  block-size: 100%;
  min-block-size: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--auth-brand-surface);
  color: var(--scene-ink);
}

.brand-stage__visual {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;

  &::after {
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    box-shadow:
      inset 0 0 var(--space-12) var(--space-2) color-mix(in srgb, var(--color-glow-ink) 24%, transparent),
      inset 0 var(--space-1) var(--space-3) color-mix(in srgb, var(--color-glow-ink) 12%, transparent);
    content: '';
  }
}

.brand-stage--ambient {
  --scene-ink: var(--color-text-secondary);
  --scene-wave: color-mix(in srgb, var(--scene-ink) 35%, transparent);

  background: transparent;
  border-radius: 0;
  pointer-events: none;

  .brand-stage__visual::after {
    display: none;
  }
}

.brand-stage__scene,
.brand-stage__shader {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
}

.brand-stage__shader {
  color: var(--scene-ink);
}

.is-live .brand-stage__scene {
  visibility: hidden;
}

.brand-stage__trace { fill: none; }

.brand-stage__trace { stroke: var(--scene-wave); }
.brand-stage__trace--echo { opacity: 0.62; }
.brand-stage__word { fill: var(--scene-muted); }

@media (prefers-reduced-motion: no-preference) {
  .brand-stage__visual:not(.is-live) .brand-stage__folds {
    animation: auth-fallback-wave 10s ease-in-out infinite;
  }

  .brand-stage__visual:not(.is-live) .brand-stage__word {
    animation: auth-fallback-mark 10s ease-in-out infinite;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .brand-stage--ambient .brand-stage__visual:not(.is-live) .brand-stage__folds {
    animation-duration: 22s;
  }
}

@keyframes auth-fallback-wave {
  0%, 100% { transform: translateY(36px); }
  50% { transform: translateY(-36px); }
}

@keyframes auth-fallback-mark {
  0%, 50%, 100% { opacity: 0.38; }
  25%, 75% { opacity: 1; }
}

@media (max-width: 900px) {
  .brand-stage {
    display: block;
    padding: 0;
    border-radius: 0;
  }

}
</style>
