<template>
  <span class="timi-avatar" :class="{ 'is-thinking': thinking, 'is-sphere': styleName === 'sphere', 'is-bursting': burstVisible }" aria-hidden="true"
    :style="{ '--timi-avatar-size': size + 'px' }">
    <svg viewBox="0 0 48 48" focusable="false">
      <circle class="timi-avatar__surface" cx="24" cy="24" r="23" />
      <circle v-if="thinking" class="timi-avatar__inner-glow" cx="24" cy="24" r="19" />
      <g ref="pattern" class="timi-avatar__pattern" :class="{ 'is-spinning': spin && settings.animationsEnabled }">
        <g ref="twist" class="timi-avatar__twist" :style="{ transform: 'rotate(' + twistAngle + 'deg)' }">
          <g v-for="([x, y, radius, opacity], index) in dots" :key="index" class="timi-avatar__particle"
            :class="{ 'has-glint': x < 15 && y < 28 && (index % 2 === 0) }" :style="{ '--dot-delay': (-index * 0.21) + 's' }">
            <circle :cx="x" :cy="y" :r="radius" :opacity="opacity ?? 1" fill="currentColor" />
          </g>
        </g>
      </g>
    </svg>
  </span>
</template>

<script setup lang="ts">
import { normalizeTimiAvatar, TIMI_AVATAR_DOTS, TIMI_COMPACT_SPHERE_DOTS, timiDriftPoint } from '~/utils/timiAvatar'

const props = withDefaults(defineProps<{ size?: number; spin?: boolean; thinking?: boolean; burstOnMount?: boolean }>(), { size: 20 })
const settings = useSettingsStore()
const styleName = computed(() => normalizeTimiAvatar(settings.timiAvatarStyle))
const dots = computed(() => styleName.value === 'sphere' && props.size <= 22
  ? TIMI_COMPACT_SPHERE_DOTS
  : TIMI_AVATAR_DOTS[styleName.value])
const pattern = ref<SVGGElement | null>(null)
const twist = ref<SVGGElement | null>(null)
const twistAngle = ref(0)
const introBurst = ref(props.burstOnMount ?? false)
const activation = ref(0)
let seenActivation = 0

function playBurst() { activation.value += 1 }
defineExpose({ playBurst })
const BURST_MS = 2080
const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const burstVisible = computed(() => props.spin && settings.animationsEnabled && !reduceMotion.value && (props.thinking || introBurst.value))

let drifting: Animation[] = []
let settling: Animation[] = []
let burstSpin: Animation | null = null
let activeShape = dots.value

function clearAnimations(animations: Animation[]) {
  for (const animation of animations) {
    void animation.finished.catch(() => undefined)
    animation.cancel()
  }
  animations.length = 0
}

function resetMotion() {
  clearAnimations(drifting)
  clearAnimations(settling)
  burstSpin = null
}

watchPostEffect(() => {
  const target = pattern.value
  const spinner = twist.value
  const shape = dots.value
  const activated = activation.value !== seenActivation
  seenActivation = activation.value
  if (!target || !spinner || !props.spin || !settings.animationsEnabled || reduceMotion.value) {
    resetMotion()
    if (target && spinner) introBurst.value = false
    return
  }

  const dotsOnScreen = Array.from(target.querySelectorAll<SVGGElement>('.timi-avatar__particle'))
  if (activeShape !== shape) {
    resetMotion()
    activeShape = shape
  }

  if (activated && !props.thinking) {
    resetMotion()
    introBurst.value = true
  }

  const bursting = props.thinking || introBurst.value
  if (bursting && !drifting.length) {
    clearAnimations(settling)
    const cycles = props.thinking ? Infinity : 1
    const timing = { duration: BURST_MS, iterations: cycles }
    const startAngle = twistAngle.value
    const rotate = (degrees: number) => 'rotate(' + (startAngle + degrees) + 'deg)'
    const acceleration = spinner.animate([
      { transform: rotate(0), easing: 'cubic-bezier(0.5, 0, 0.8, 0.7)' },
      { transform: rotate(24), offset: 0.12, easing: 'cubic-bezier(0.38, 0.2, 0.75, 0.93)' },
      { transform: rotate(620), offset: 0.39, easing: 'cubic-bezier(0.1, 0.72, 0.18, 1)' },
      { transform: rotate(720), offset: 0.88 },
      { transform: rotate(720), offset: 1 },
    ], timing)
    burstSpin = acceleration

    drifting = dotsOnScreen.map((particle, index) => {
      const dot = shape[index]
      const [x, y] = dot
      const offset = (phase: 1 | 2) => {
        const [toX, toY] = timiDriftPoint(dot, index, phase)
        return 'translate(' + (toX - x) + 'px, ' + (toY - y) + 'px)'
      }
      return particle.animate([
        { transform: 'translate(0px, 0px)', easing: 'cubic-bezier(0.5, 0, 0.8, 0.7)' },
        { transform: offset(1), opacity: index % 2 ? 0.62 : 1, offset: 0.24, easing: 'ease-in-out' },
        { transform: offset(2), opacity: index % 3 ? 1 : 0.54, offset: 0.47, easing: 'cubic-bezier(0.18, 0.75, 0.2, 1)' },
        { transform: 'translate(0px, 0px)', opacity: 1, offset: 0.88 },
        { transform: 'translate(0px, 0px)', offset: 1 },
      ], timing)
    })
    drifting.push(acceleration)
    acceleration.finished.then(() => {
      if (burstSpin === acceleration) introBurst.value = false
    }).catch(() => undefined)
  } else if (!bursting && drifting.length) {
    if (burstSpin?.playState === 'finished') {
      resetMotion()
      return
    }
    const currentFrames = dotsOnScreen.map((particle) => {
      const style = getComputedStyle(particle)
      return { transform: style.transform, opacity: style.opacity }
    })
    const matrix = new DOMMatrixReadOnly(getComputedStyle(spinner).transform === 'none'
      ? undefined
      : getComputedStyle(spinner).transform)
    const angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI
    const easing = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
    resetMotion()
    twistAngle.value = angle + 24
    settling = dotsOnScreen.map((particle, index) => particle.animate(
      [currentFrames[index], { transform: 'translate(0px, 0px)', opacity: 1 }],
      { duration: 520, easing },
    ))
    settling.push(spinner.animate(
      [{ transform: 'rotate(' + angle + 'deg)' }, { transform: 'rotate(' + twistAngle.value + 'deg)' }],
      { duration: 520, easing },
    ))
  }

  if (props.thinking && introBurst.value) {
    for (const animation of drifting) animation.effect?.updateTiming({ iterations: Infinity })
    introBurst.value = false
  }
})

onBeforeUnmount(resetMotion)
</script>

<style scoped lang="scss">
.timi-avatar {
  display: inline-grid;
  inline-size: var(--timi-avatar-token-size, var(--timi-avatar-size));
  block-size: var(--timi-avatar-token-size, var(--timi-avatar-size));
  place-items: center;
  flex: 0 0 auto;
  vertical-align: middle;
  color: var(--color-text-primary);
  pointer-events: none;

  svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    overflow: visible;
  }
}

.timi-avatar__surface {
  fill: var(--color-surface-2);
  stroke: var(--ui-border-color);
  stroke-width: 1;
}

.is-sphere:not(.is-thinking) .timi-avatar__surface {
  fill: transparent;
  stroke: transparent;
}

.is-thinking .timi-avatar__surface {
  stroke: var(--color-accent);
  stroke-width: 2;
}

.timi-avatar__inner-glow {
  fill: none;
  stroke: var(--color-accent);
  stroke-width: 3;
  filter: blur(2px);
  opacity: 0.8;
}

.is-bursting .timi-avatar__particle.has-glint circle {
  opacity: 1;
  stroke: currentColor;
  stroke-width: 0.55;
}

.is-bursting .timi-avatar__particle.has-glint circle {
  opacity: 1;
  stroke: currentColor;
  stroke-width: 0.55;
}

.timi-avatar__pattern,
.timi-avatar__twist {
  transform-box: view-box;
  transform-origin: 50% 50%;
}

@media (prefers-reduced-motion: no-preference) {
  .timi-avatar__pattern.is-spinning {
    animation: timi-avatar-orbit 12s linear infinite;

    circle {
      transform-box: fill-box;
      transform-origin: center;
      animation: timi-dot-size 3.8s var(--dot-delay) ease-in-out infinite alternate;
    }
  }

  .is-sphere .timi-avatar__pattern.is-spinning .timi-avatar__particle:not(:nth-child(3n)) circle {
    animation: none;
  }

  .is-thinking .timi-avatar__pattern.is-spinning circle {
    animation-duration: 1.4s;
  }
}

@keyframes timi-dot-size {
  from { transform: scale(0.76); }
  to { transform: scale(1.13); }
}

@keyframes timi-avatar-orbit {
  to { transform: rotate(1turn); }
}
</style>
