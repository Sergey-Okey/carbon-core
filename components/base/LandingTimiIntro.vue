<template>
  <section id="timi" ref="section" class="timi-intro" aria-labelledby="timi-intro-title">
    <div class="timi-intro__shell">
      <div class="timi-intro__intro">
        <h2 id="timi-intro-title" class="timi-intro__title">Познакомьтесь<br class="timi-intro__break"> с Тими</h2>
      </div>

      <div ref="orb" class="timi-intro__orb" aria-hidden="true">
        <svg v-show="!painted || !motionAllowed" viewBox="0 0 48 48" focusable="false">
          <circle v-for="([x, y, radius, opacity], index) in poster" :key="index"
            :cx="x" :cy="y" :r="radius * 0.62" :opacity="opacity" />
        </svg>
        <canvas v-show="painted && motionAllowed" ref="canvas" />
      </div>

      <div class="timi-intro__composer">
        <form class="timi-intro__form" @submit.prevent="submitPreview">
          <TimiAvatar ref="composerOrb" :size="30" spin :thinking="pending" />
          <AppInput :model-value="draft" class="timi-intro__input" type="text" size="md" :maxlength="240"
            @update:model-value="draft = String($event ?? '')"
            autocomplete="off" placeholder="Спросите Тими…" aria-label="Вопрос Тими"
            aria-describedby="landing-timi-preview-hint" />
          <AppButton type="submit" variant="primary" icon-only size="sm"
            aria-label="Спросить Тими" :disabled="pending || !draft.trim()">
            <ArrowUp :size="17" aria-hidden="true" />
          </AppButton>
        </form>
        <p id="landing-timi-preview-hint" class="timi-intro__hint">Демо Тими. Не указывайте личные данные.</p>
      </div>

      <div class="timi-intro__reply" role="status" aria-atomic="true">
        <p v-if="pending" class="timi-intro__thinking">Тими думает…</p>
        <Transition name="timi-reply" :css="motionAllowed">
          <p v-if="reactionVisible" :key="replyRevision"
            :style="{ '--reply-x': replyPosition[0] + '%', '--reply-y': replyPosition[1] + '%' }">
            {{ replyText }}
          </p>
        </Transition>
      </div>

      <div class="timi-intro__mood" aria-hidden="true">
        <Transition name="timi-mood" :css="motionAllowed">
          <span v-if="reactionVisible && smile" :key="replyRevision" class="timi-intro__smile"
            :style="{ insetInlineStart: smilePosition[0] + '%', insetBlockStart: smilePosition[1] + '%' }">
            <Icon :icon="smile" class="timi-intro__emoji" />
          </span>
        </Transition>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useDocumentVisibility, useIntersectionObserver, useMediaQuery, useResizeObserver, useTimeoutFn } from '@vueuse/core'
import { Icon } from '@iconify/vue'
import smilingFace from '@iconify-icons/noto/slightly-smiling-face'
import winkingFace from '@iconify-icons/noto/winking-face'
import sunglassesFace from '@iconify-icons/noto/smiling-face-with-sunglasses'
import happyFace from '@iconify-icons/noto/grinning-face-with-smiling-eyes'
import upsideDownFace from '@iconify-icons/noto/upside-down-face'
import warmSmile from '@iconify-icons/noto/beaming-face-with-smiling-eyes'
import starStruck from '@iconify-icons/noto/star-struck'
import ArrowUp from 'lucide-vue-next/dist/esm/icons/arrow-up.js'
import { makeTimiSphere } from '~/utils/timiAvatar'

const emojis = [smilingFace, winkingFace, sunglassesFace, happyFace, upsideDownFace, warmSmile, starStruck]
const replyRevision = ref(0)
const replyText = ref('')
const reactionVisible = ref(false)
const { start: restartReactionTimeout } = useTimeoutFn(() => { reactionVisible.value = false }, 3000, { immediate: false })
const replySpots = [[18, 37], [21, 78], [47, 19], [49, 68], [77, 29], [81, 77]] as const
const replyIndex = ref(-1)
const replyPosition = computed(() => replySpots[replyIndex.value] ?? replySpots[0])
const emojiIndex = ref(-1)
const smile = computed(() => emojis[emojiIndex.value])
let availableEmojis: number[] = []
const smileSpots = [[14, 18], [70, 10], [88, 31], [9, 57], [82, 72], [25, 82]] as const
const smileIndex = ref(-1)
const smilePosition = computed(() => smileSpots[smileIndex.value] ?? smileSpots[0])
const draft = ref('')
const pending = ref(false)
const PREVIEW_TIMEOUT_MS = 15_000
let previewRequest: AbortController | undefined
const composerOrb = ref<{ playBurst: () => void } | null>(null)
let pulsePreview: (() => void) | undefined

function pickAnother(count: number, previous: number) {
  const next = Math.floor(Math.random() * (count - Number(previous >= 0)))
  return previous >= 0 && next >= previous ? next + 1 : next
}

async function submitPreview() {
  const question = draft.value.trim()
  if (!question || pending.value) return
  const controller = new AbortController()
  previewRequest = controller
  pending.value = true
  draft.value = ''
  reactionVisible.value = false
  composerOrb.value?.playBurst()
  pulsePreview?.()

  let message: string
  let timedOut = false
  let rejectCancelled = () => {}
  const cancelled = new Promise<never>((_, reject) => {
    rejectCancelled = () => reject(new Error('Preview cancelled'))
    controller.signal.addEventListener('abort', rejectCancelled, { once: true })
  })
  // The backend model call is bounded to 9s; keep browser transport bounded too.
  const timeout = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, PREVIEW_TIMEOUT_MS)
  try {
    const reply = await Promise.race([$fetch<{ message: string }>('/api/ai/landing', {
      method: 'POST',
      body: { text: question },
      credentials: 'omit',
      signal: controller.signal,
      retry: 0,
    }), cancelled])
    if (typeof reply?.message !== 'string' || !reply.message.trim()) throw new Error('Empty preview response')
    message = reply.message
  } catch (error) {
    if (controller.signal.aborted && !timedOut) return
    const code = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : null
    message = timedOut ? 'Тими не успел ответить. Попробуйте ещё раз.' : code === 429
      ? 'Лимит вопросов исчерпан. Попробуйте чуть позже.'
      : code === 400 ? 'Переформулируйте вопрос без паролей и ключей.' : 'Тими пока не отвечает. Попробуйте ещё раз.'
    if (!draft.value) draft.value = question
  } finally {
    window.clearTimeout(timeout)
    controller.signal.removeEventListener('abort', rejectCancelled)
    if (previewRequest === controller) {
      previewRequest = undefined
      pending.value = false
    }
  }
  if (controller.signal.aborted && !timedOut) return
  replyText.value = message
  if (!availableEmojis.length) {
    availableEmojis = emojis.map((_, index) => index)
    const first = pickAnother(availableEmojis.length, emojiIndex.value)
    emojiIndex.value = availableEmojis.splice(first, 1)[0]
  } else {
    emojiIndex.value = availableEmojis.splice(Math.floor(Math.random() * availableEmojis.length), 1)[0]
  }
  replyIndex.value = pickAnother(replySpots.length, replyIndex.value)
  const [replyX, replyY] = replyPosition.value
  const smileChoices = smileSpots.map((_, index) => index).filter((index) => {
    const [x, y] = smileSpots[index]
    return index !== smileIndex.value && (Math.abs(x - replyX) >= 36 || Math.abs(y - replyY) >= 33)
  })
  if (smileChoices.length) smileIndex.value = smileChoices[Math.floor(Math.random() * smileChoices.length)]
  else smileIndex.value = pickAnother(smileSpots.length, smileIndex.value)
  replyRevision.value += 1
  reactionVisible.value = true
  restartReactionTimeout()
}

const section = ref<HTMLElement | null>(null)
const orb = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const painted = ref(false)
const visible = ref(false)
const documentVisibility = useDocumentVisibility()
const settings = useSettingsStore()
const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const motionAllowed = computed(() => !reduceMotion.value && settings.animationsEnabled)
const playing = computed(() => visible.value && motionAllowed.value && documentVisibility.value === 'visible')
useIntersectionObserver(section, ([entry]) => { visible.value = entry?.isIntersecting ?? false }, { threshold: 0.03 })


const poster = makeTimiSphere(196)
const tau = Math.PI * 2
const count = 540
const golden = Math.PI * (3 - Math.sqrt(5))
const points = Array.from({ length: count }, (_, i) => {
  const t = (i + 0.5) / count
  const y = 1 - 2 * t
  return {
    y,
    ring: Math.sqrt(1 - y * y),
    angle: golden * i,
    grain: (i * 13 % 87) / 86,
  }
})

let redraw: () => void = () => {}
useResizeObserver(orb, () => redraw())
let cleanup: (() => void) | undefined
onMounted(() => {
  if (!section.value || !orb.value || !canvas.value) return
  const host = orb.value
  const surface = canvas.value
  const ctx = surface.getContext('2d')
  if (!ctx) return

  const gsap = useGSAP()
  const pose = { turn: 0, petals: 0, waist: 0, bands: 0, tilt: 0.3, mist: 0 }
  const impact = { strength: 0, flare: 0, mode: 0, spin: 0 }
  let previewBurst: ReturnType<typeof gsap.timeline> | undefined
  let nextBurst = 0
  const pointer = { x: 0, y: 0, strength: 0 }
  const effects = { magnet: 1, vortex: 0, lens: 0, shards: 0, current: 0, phase: 0 }
  let hovering = false
  let pointerInside = false
  let size = 0
  let restColor = ''
  let reactionGradient: CanvasGradient | undefined

  function paint() {
    if (!ctx || !size) return
    const center = size / 2
    const strength = pointer.strength
    const blast = impact.strength
    const scale = size * 0.345
    const tiltCos = Math.cos(pose.tilt)
    const tiltSin = Math.sin(pose.tilt)
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = restColor

    for (const point of points) {
      // Flower lobes, an hourglass and rolling latitude layers share the same rotating points.
      const row = Math.round(point.y * 4) / 4
      const sector = Math.floor(point.grain * 5)
      const angle = point.angle + pose.turn + impact.spin + pose.bands * row * 1.8
        + (impact.mode === 2 ? blast * point.y * 2.5 : 0)
      const bloom = pose.petals * Math.cos(point.angle * 5 + pose.turn * 2 + point.y * 2.8) * 0.32
      const waist = 1 - pose.waist * Math.pow(point.ring, 4) * 0.68
      const mist = pose.mist * point.grain * 0.35
      const burstSpread = 1 + blast * (0.08 + point.grain * (impact.mode === 0 ? 0.40 : 0.18))
      const radial = point.ring * waist * (1 + bloom + mist) * burstSpread
      const x = Math.cos(angle) * radial + (impact.mode === 1 ? blast * Math.sin(sector * 2.4) * 0.28 : 0)
      const y = (point.y + (row - point.y) * pose.bands * 0.91) * (1 + pose.waist * 0.14 + mist) * burstSpread
      const z = Math.sin(angle) * radial

      const tiltY = y * tiltCos - z * tiltSin
      const depth = z * tiltCos + y * tiltSin
      const perspective = 2.8 / (2.8 - depth * 0.35)
      const fieldX = (x * 0.98 - tiltY * 0.17) * perspective
      const fieldY = (tiltY * 0.98 + x * 0.17) * perspective
      const dx = fieldX - pointer.x
      const dy = fieldY - pointer.y
      const distance = Math.hypot(dx, dy)
      const field = strength * Math.max(0, 1 - distance / 1.3)
      const push = field * (-0.62 * effects.magnet + 0.8 * effects.lens + effects.shards * (point.grain - 0.30) * 1.5)
      const swirl = field * effects.vortex * 1.3
      const current = field * effects.current * Math.sin(fieldX * 8 - effects.phase * 6) * 0.34
      const px = center + (fieldX + dx * push - dy * swirl + current) * scale
      const py = center + (fieldY + dy * push + dx * swirl - current * 0.55) * scale
      const front = (depth + 1) * 0.5
      const sheen = Math.max(0, Math.cos(tiltY * 4.4 - pose.turn * 2)) * 0.16
      const opacity = 0.18 + front * 0.52 + sheen + field * 0.48 + impact.flare * 0.28
      ctx.globalAlpha = Math.min(1, Math.max(0.12, opacity))
      ctx.beginPath()
      ctx.arc(px, py, size * (0.00155 + front * 0.0021 + point.grain * 0.0007 + field * 0.002), 0, tau)
      ctx.fill()
    }

    // Tint only the particles with the same agent palette as the board.
    if (reactionGradient && impact.flare > 0) {
      ctx.save()
      ctx.globalCompositeOperation = 'source-atop'
      ctx.globalAlpha = impact.flare
      ctx.fillStyle = reactionGradient
      ctx.fillRect(0, 0, size, size)
      ctx.restore()
    }
    ctx.globalAlpha = 1
  }

  redraw = () => {
    const width = host.clientWidth
    if (!width || !motionAllowed.value) return
    const dpi = Math.min(window.devicePixelRatio || 1, 2)
    if (size !== width || surface.width !== Math.round(width * dpi)) {
      size = width
      surface.width = Math.round(width * dpi)
      surface.height = surface.width
      ctx.setTransform(dpi, 0, 0, dpi, 0, 0)
    }
    const style = getComputedStyle(host)
    restColor = style.color
    reactionGradient = ctx.createLinearGradient(size * 0.18, size * 0.16, size * 0.81, size * 0.84)
    reactionGradient.addColorStop(0, style.getPropertyValue('--color-agent-gradient-edge').trim() || restColor)
    reactionGradient.addColorStop(0.52, style.getPropertyValue('--color-agent-gradient-core').trim() || restColor)
    reactionGradient.addColorStop(1, style.getPropertyValue('--color-agent-gradient-tail').trim() || restColor)
    paint()
    painted.value = true
  }

  const timeline = gsap.timeline({ paused: true, repeat: -1, onUpdate: paint })
  timeline
    .to(pose, { turn: tau, duration: 14, ease: 'none' }, 0)
    .to(pose, { petals: 1, tilt: 0.72, duration: 2.5, ease: 'sine.inOut' }, 0)
    .to(pose, { petals: 0, waist: 0.96, tilt: -0.58, duration: 2.7, ease: 'sine.inOut' }, 2.5)
    .to(pose, { waist: 0, bands: 1, tilt: 0.86, duration: 2.8, ease: 'sine.inOut' }, 5.2)
    .to(pose, { bands: 0, mist: 0.9, tilt: -0.32, duration: 2.7, ease: 'sine.inOut' }, 8)
    .to(pose, { mist: 0, tilt: 0.3, duration: 3.3, ease: 'sine.inOut' }, 10.7)

  pulsePreview = () => {
    if (!motionAllowed.value) return
    previewBurst?.kill()
    redraw()
    impact.mode = nextBurst++ % 3
    const nextTurn = (Math.ceil(impact.spin / tau) + 1) * tau
    previewBurst = gsap.timeline()
      .to(impact, { spin: nextTurn, duration: 1.42, ease: 'power3.inOut' }, 0)
      .to(impact, { strength: 1, flare: 1, duration: 0.32, ease: 'power3.out' }, 0)
      .to(impact, { strength: 0, duration: 1.52, ease: 'power3.out' }, 0.48)
      .to(impact, { flare: 0, duration: 1.2, ease: 'sine.inOut' }, '<0.32')
  }

  const hoverStates = ['magnet', 'vortex', 'lens', 'shards', 'current'] as const
  const hoverSequence = gsap.timeline({ paused: true, repeat: -1 })
  const interval = 1.85
  hoverSequence.to(effects, { phase: tau, duration: hoverStates.length * interval, ease: 'none' }, 0)
  const transitions = [...hoverStates.slice(1), hoverStates[0]]
  transitions.forEach((state, index) => {
    hoverSequence.to(effects, {
      ...Object.fromEntries(hoverStates.map(key => [key, Number(key === state)])),
      duration: 0.78,
      ease: 'sine.inOut',
    }, (index + 1) * interval - 0.78)
  })

  const followX = gsap.quickTo(pointer, 'x', { duration: 0.34, ease: 'power2.out' })
  const followY = gsap.quickTo(pointer, 'y', { duration: 0.34, ease: 'power2.out' })

  function beginHover() {
    if (hovering || !pointerInside || !playing.value) return
    hovering = true
    hoverSequence.play()
    gsap.to(pointer, { strength: 1, duration: 0.3, ease: 'sine.out', overwrite: 'auto' })
  }

  function movePointer(event: PointerEvent) {
    if (event.pointerType === 'touch') return
    const bounds = host.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2.8
    const y = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2.8
    if (!pointerInside) gsap.set(pointer, { x, y })
    else if (playing.value) {
      followX(x)
      followY(y)
    }
    pointerInside = true
    beginHover()
  }

  function leavePointer() {
    pointerInside = false
    hovering = false
    gsap.to(pointer, {
      strength: 0,
      duration: 0.7,
      ease: 'sine.inOut',
      overwrite: 'auto',
      onComplete: () => { if (!pointerInside) hoverSequence.pause(0) },
    })
  }
  host.addEventListener('pointerenter', movePointer)
  host.addEventListener('pointermove', movePointer)
  host.addEventListener('pointerleave', leavePointer)
  host.addEventListener('pointercancel', leavePointer)

  const stop = watch(playing, (run) => {
    if (run) {
      redraw()
      beginHover()
    } else {
      hovering = false
      gsap.killTweensOf(pointer, 'strength')
      pointer.strength = 0
    }
    timeline.paused(!run)
    hoverSequence.paused(!run || !pointerInside)
  }, { immediate: true })
  const stopTheme = watch(() => settings.theme, redraw)
  cleanup = () => {
    stop()
    stopTheme()
    host.removeEventListener('pointerenter', movePointer)
    host.removeEventListener('pointermove', movePointer)
    host.removeEventListener('pointerleave', leavePointer)
    host.removeEventListener('pointercancel', leavePointer)
    timeline.kill()
    hoverSequence.kill()
    gsap.killTweensOf(pointer)
    previewBurst?.kill()
    pulsePreview = undefined
    redraw = () => {}
  }
})

onBeforeUnmount(() => {
  previewRequest?.abort()
  cleanup?.()
})
</script>

<style scoped lang="scss">
.timi-intro {
  padding: clamp(var(--space-8), 6vw, 7rem) var(--space-4);
}

.timi-intro__shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.8fr) minmax(0, 1fr);
  grid-template-areas:
    'title orb .'
    '. composer .';
  align-items: center;
  gap: var(--space-2) clamp(var(--space-4), 3vw, var(--space-10));
  max-inline-size: 87rem;
  margin-inline: auto;
}

.timi-intro__orb {
  position: relative;
  grid-area: orb;
  inline-size: min(100%, 34rem);
  aspect-ratio: 1;
  justify-self: center;
  color: var(--color-accent);

  svg,
  canvas {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }

  svg { fill: currentColor; }
}

.timi-intro__intro {
  grid-area: title;
  align-self: start;
  z-index: 2;
}

.timi-intro__title {
  min-inline-size: 0;
  margin: 0;
  color: var(--color-text-primary);
  font-size: clamp(var(--text-xl), 2.55vw, 2.75rem);
  font-weight: var(--weight-normal);
  line-height: var(--leading-tight);
  letter-spacing: var(--heading-display-tracking);
  overflow-wrap: anywhere;
}

.timi-intro__reply {
  --reply-size: min(16rem, 55%);

  position: relative;
  z-index: 1;
  grid-area: 1 / 1 / 2 / -1;
  align-self: stretch;
  color: var(--color-text-primary);
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  pointer-events: none;

  p {
    position: absolute;
    inset-block-start: clamp(3.4rem, var(--reply-y), calc(100% - 3.4rem));
    inset-inline-start: clamp(calc(var(--reply-size) / 2), var(--reply-x), calc(100% - var(--reply-size) / 2));
    inline-size: var(--reply-size);
    margin: 0;
    text-shadow: 0 0 var(--space-2) var(--color-bg), 0 0 var(--space-1) var(--color-bg);
    translate: -50% -50%;
  }
}

.timi-intro__thinking {
  --reply-x: 50%;
  --reply-y: 88%;

  text-align: center;
}

.timi-intro__mood {
  position: relative;
  z-index: 1;
  grid-area: orb;
  align-self: stretch;
  inline-size: min(100%, 34rem);
  justify-self: center;
  pointer-events: none;
}

.timi-intro__smile {
  position: absolute;
  inline-size: clamp(2.75rem, 5vw, 4.75rem);
  translate: -50% -50%;
  aspect-ratio: 1;

  .timi-intro__emoji {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .timi-reply-enter-active,
  .timi-reply-leave-active,
  .timi-mood-enter-active,
  .timi-mood-leave-active {
    transition: opacity 260ms ease, transform 360ms ease;
  }

  .timi-reply-enter-from,
  .timi-reply-leave-to {
    opacity: 0;
    transform: translateY(var(--space-2));
  }

  .timi-mood-enter-from,
  .timi-mood-leave-to {
    opacity: 0;
    transform: translateY(var(--space-3)) rotate(-14deg) scale(0.7);
  }
}

.timi-intro__composer {
  grid-area: composer;
  z-index: 2;
  margin-block-start: calc(-1 * var(--space-5));
  inline-size: min(100%, 32rem);
  justify-self: center;
  min-inline-size: 0;
}

.timi-intro__hint {
  margin: var(--space-2) 0 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
  text-align: center;
}

.timi-intro__form {
  @include ui-matte-surface;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-full);

  &:focus-within {
    border-color: color-mix(in srgb, var(--color-accent) 42%, var(--ui-border-color));
  }

  @include mobile {
    :deep(button[type='submit']) {
      min-inline-size: var(--touch-target);
      min-block-size: var(--touch-target);
    }
  }

  :deep(.app-input.timi-intro__input) {
    flex: 1 1 0;
    min-inline-size: 0;
    padding-inline: var(--space-1);
    border: 0;
    outline: none;
    background: transparent;
    box-shadow: none;

    &:focus-visible {
      background: transparent;
      box-shadow: none;
    }
  }
}

@media (max-width: 899px) {
  .timi-intro__shell {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-areas:
      'title title'
      'orb orb'
      'composer composer';
    grid-template-rows: auto;
  }

  .timi-intro__orb,
  .timi-intro__mood { inline-size: min(75vw, 29rem); }

  .timi-intro__reply { grid-area: 2 / 1 / 3 / -1; }
  .timi-intro__composer { margin-block-start: calc(-1 * var(--space-2)); }
}

@media (max-width: 579px) {
  .timi-intro__shell {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'title' 'orb' 'composer';
  }

  .timi-intro__orb,
  .timi-intro__mood { inline-size: min(85vw, 20rem); }

  .timi-intro__reply {
    --reply-size: min(14rem, 67%);
    font-size: var(--text-sm);
  }
  .timi-intro__break { display: none; }

}
</style>
