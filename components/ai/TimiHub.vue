<template>
  <Teleport to="body" :disabled="isMobile || props.attachedDock">
    <section
      class="timi-hub"
      :class="{
        'is-empty': !messages.length,
        'is-mobile-workspace': isMobile && !props.attachedDock,
        'is-docked': docked,
        'is-attached nodrag nopan nowheel': props.attachedDock,
      }"
      aria-label="Тими"
      :style="hubAccentStyle"
      @keydown.esc="onEscape"
    >
    <template v-if="!docked">
    <div v-if="!isMobile" class="timi-hub__canvas" aria-hidden="true">
      <canvas
        v-if="!messages.length"
        ref="skyRef"
        class="timi-hub__sky"
        aria-hidden="true"
        focusable="false"
      />
    </div>

    <header v-if="!isMobile" class="timi-hub__bar">
      <TimiAvatar :size="28" spin :thinking="status === 'typing'" />
      <button
        type="button"
        class="timi-hub__bar-close"
        aria-label="Закрыть Тими"
        @click="uiStore.closeAiAgent()"
      >
        <X :size="16" aria-hidden="true" />
      </button>
    </header>

    <details v-if="isMobile && chats.length > 1" class="timi-hub__workspace-menu">
      <summary aria-label="Действия Тими"><Ellipsis :size="20" aria-hidden="true" /></summary>
      <div class="timi-hub__workspace-options">
        <nav v-if="isMobile && chats.length > 1" class="timi-hub__chats" aria-label="Чаты Тими">
      <div
        v-for="chat in chats"
        :key="chat.id"
        class="timi-hub__chat"
        :class="{ 'is-active': chat.id === activeChatId }"
      >
        <button
          type="button"
          class="timi-hub__chat-open"
          :aria-current="chat.id === activeChatId ? 'true' : undefined"
          @click="switchChat(chat.id)"
        >
          {{ chatTitle(chat) }}
        </button>
        <button
          type="button"
          class="timi-hub__chat-kill"
          aria-label="Удалить чат"
          @click.stop="deleteChat(chat.id)"
        >
          <X :size="12" aria-hidden="true" />
        </button>
      </div>
        </nav>
      </div>
    </details>

    <header v-if="!messages.length" class="timi-hub__head">
      <div v-if="isMobile && !pendingCard" class="timi-hub__orb-stage">
        <div ref="heroOrb" class="timi-hub__orb">
          <TimiHeroOrb :animated="settings.animationsEnabled" />
        </div>
      </div>
      <template v-else-if="!pendingCard">
        <h2 class="timi-hub__name">{{ phraseOfDay }}</h2>
        <div class="timi-starters">
          <AppButton variant="secondary" class="timi-starters__action" @click="composer?.startQuestion('С чего начать сегодня, чтобы приблизиться к цели?')">Выбрать главное на сегодня</AppButton>
          <AppButton variant="secondary" class="timi-starters__action" @click="composer?.startQuestion('Какой следующий шаг поможет завершить активный этап?')">Наметить следующий шаг</AppButton>
        </div>
      </template>
      <h2 v-else class="timi-hub__name">{{ pendingCard.title }}</h2>
    </header>

    <div
      ref="feedEl"
      class="timi-hub__feed"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      @scroll.passive="onFeedScroll"
    >
      <TransitionGroup
        tag="div"
        class="timi-hub__list"
        :name="feedTransition"
      >
        <TimiMessage
          v-for="(message, index) in messages"
          :key="message.id"
          :message="message"
          :mobile-workspace="isMobile && !docked"
          :can-retry="message.role === 'agent' && index === messages.length - 1 && status !== 'typing'"
          :disabled="status === 'typing'"
          @edit="onEditMessage"
          @retry="retryLast"
          @cancel-queued="onCancelQueued"
          @widget-action="onWidgetAction(message.id, $event)"
        />
      </TransitionGroup>

      <div
        v-if="status === 'typing' && isMobile && !docked"
        class="timi-hub__mobile-typing"
        role="status"
      >
        <span ref="typingOrb" class="timi-hub__typing-avatar" :class="{ 'is-in-flight': orbInFlight }">
          <TimiAvatar :size="26" spin thinking />
        </span>
        <span class="timi-hub__typing-chip">{{ buildingPlan ? result : 'Собираю ответ…' }}</span>
      </div>
      <div
        v-else-if="status === 'typing'"
        class="timi-hub__typing"
        :aria-hidden="buildingPlan ? undefined : 'true'"
      >
        <span v-if="buildingPlan" class="timi-hub__typing-note" role="status">
          Составляю план…
        </span>
        <span class="timi-hub__dot" />
        <span class="timi-hub__dot" />
        <span class="timi-hub__dot" />
      </div>
    </div>

    </template>
    <TimiDockStatus
      v-else-if="showDockResult"
      :result="result"
      :busy="false"
      :failed="false"
    />
    <TimiPanel
      ref="composer"
      :docked="docked"
      :mobile-workspace="isMobile && !props.attachedDock"
      :dock-notice="dockNotice"
      @inset="setInset"
      @first-send="launchOrb"
      @close-dock="closeDock"
    />
  </section>
  </Teleport>
</template>

<script setup lang="ts">
import Ellipsis from 'lucide-vue-next/dist/esm/icons/ellipsis.js'
import TimiHeroOrb from './TimiHeroOrb.vue'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import TimiDockStatus from './TimiDockStatus.vue'
import { TIMI_DAY_PHRASES, timiDisciplineRedMix, timiPhraseOfDay } from '~/composables/useTimi'
import type { TimiChat } from '~/composables/useTimi'

const props = defineProps<{ attachedDock?: boolean }>()
const emit = defineEmits<{ ready: []; close: [] }>()
const { phase, pendingCard, chats, activeChatId, messages, status, switchChat, deleteChat, loadHistory, buildingPlan, editUserMessage, retryLast, cancelQueued, applyWidgetAction } = useTimi()
function onWidgetAction(messageId: string, payload: { index: number; action: 'complete' | 'snooze' | 'remove' }) {
  void applyWidgetAction(messageId, payload.index, payload.action)
}
function onEditMessage(id: string, text: string) {
  void editUserMessage(id, text)
}

function onCancelQueued(id: string) {
  cancelQueued(id)
}

const { isMobile } = useMobileLayout()
const uiStore = useUIStore()
const settings = useSettingsStore()
const heroOrb = ref<HTMLElement>()
const typingOrb = ref<HTMLElement>()
const orbInFlight = ref(false)
let finishOrbFlight: (() => void) | undefined

function launchOrb() {
  const orb = heroOrb.value
  const source = orb?.querySelector('canvas')
  if (!orb || !source || !settings.animationsEnabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const start = orb.getBoundingClientRect()
  if (!start.width) return
  finishOrbFlight?.()
  const flying = document.createElement('canvas')
  flying.width = source.width
  flying.height = source.height
  const context = flying.getContext('2d')
  if (!context) return
  context.drawImage(source, 0, 0)
  flying.setAttribute('aria-hidden', 'true')
  Object.assign(flying.style, {
    position: 'fixed', inset: 'auto', top: start.top + 'px', left: start.left + 'px',
    width: start.width + 'px', height: start.height + 'px', pointerEvents: 'none',
    zIndex: 'var(--z-modal)', filter: getComputedStyle(source).filter,
  })
  let animation: Animation | undefined
  orbInFlight.value = true
  const finish = () => {
    animation?.cancel()
    flying.remove()
    if (finishOrbFlight === finish) {
      finishOrbFlight = undefined
      orbInFlight.value = false
    }
  }
  finishOrbFlight = finish
  nextTick(() => {
    if (finishOrbFlight !== finish) return
    const target = typingOrb.value?.getBoundingClientRect()
    if (!target?.width || typeof flying.animate !== 'function') { finish(); return }
    const dx = target.x + target.width / 2 - start.x - start.width / 2
    const dy = target.y + target.height / 2 - start.y - start.height / 2
    const scale = target.width / start.width
    document.body.append(flying)
    animation = flying.animate([
      { transform: 'translate(0, 0) scale(1)', opacity: 1 },
      { transform: `translate(${dx / 2 + 18}px, ${dy / 2 - 18}px) scale(${(1 + scale) / 2})`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0 },
    ], { duration: 450, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' })
    void animation.finished.then(finish, finish)
  })
}
const auth = useAuthStore()

const redMixPercent = ref(0)

const composer = ref<{ startQuestion: (value: string) => void; focus: () => void } | null>(null)
const onBoard = computed(() => !!props.attachedDock)
const docked = onBoard
const showSummary = ref(status.value === 'typing' || !!messages.value.length)
const hasRequest = computed(() => messages.value.some((message) => message.role === 'user' && !message.queued))
const result = computed(() => {
  if (status.value === 'typing') {
    if (phase.value === 'context') return 'Собираю контекст…'
    if (phase.value === 'apply') return 'Применяю изменения…'
    return buildingPlan.value ? 'Составляю план…' : 'Готовлю ответ…'
  }
  const last = messages.value.at(-1)
  if (last?.role !== 'agent') return 'Ответ остановлен'
  return last.text || last.question || 'План обновлён'
})

const hasDockFeedback = computed(() => docked.value && showSummary.value && hasRequest.value && !pendingCard.value)
const dockNotice = computed(() => {
  if (!hasDockFeedback.value) return ''
  return status.value === 'typing' || status.value === 'error' || messages.value.at(-1)?.role !== 'agent'
    ? result.value
    : ''
})
const showDockResult = computed(() => hasDockFeedback.value && !dockNotice.value)

function closeDock() {
  emit('close')
}

function onEscape(event: KeyboardEvent) {
  if (!onBoard.value || event.isComposing || event.defaultPrevented) return
  event.stopPropagation()
  closeDock()
}

watch(activeChatId, () => { showSummary.value = false })
watch(status, state => {
  if (state === 'typing') showSummary.value = true
})
watch(docked, compact => {
  if (compact) stopSky()
  else nextTick(startSky)
})
const composerInset = ref(0)
function setInset(height: number) {
  composerInset.value = height
  nextTick(() => {
    const feed = feedEl.value
    if (feed && stickToBottom.value) feed.scrollTop = feed.scrollHeight
  })
}
const hubAccentStyle = computed(() => ({
  '--composer-inset': composerInset.value ? composerInset.value + 'px' : undefined,
  '--timi-accent': `color-mix(in srgb, var(--color-accent) ${
    100 - redMixPercent.value
  }%, var(--color-error) ${redMixPercent.value}%)`,
}))

function refreshDisciplineMix() {
  redMixPercent.value = timiDisciplineRedMix()
}

function chatTitle(chat: TimiChat): string {
  return chat.messages.find((message) => message.role === 'user')?.text ?? (chat.title || 'Новый чат')
}

const phraseOfDay = ref(timiPhraseOfDay())
let midnightTimer: ReturnType<typeof setTimeout> | null = null

function rollPhrase() {
  const prev = phraseOfDay.value
  const pool = TIMI_DAY_PHRASES.filter((phrase) => phrase !== prev)
  const next = pool[Math.floor(Math.random() * pool.length)]
  if (next) phraseOfDay.value = next
}

function scheduleMidnightPhrase() {
  const now = new Date()
  const midnight = new Date(now)
  midnight.setHours(24, 0, 0, 0)
  midnightTimer = setTimeout(() => {
    rollPhrase()
    scheduleMidnightPhrase()
  }, midnight.getTime() - now.getTime())
}

const feedEl = ref<HTMLElement | null>(null)
const skyRef = ref<HTMLCanvasElement | null>(null)

const stickToBottom = ref(true)

function onFeedScroll() {
  const el = feedEl.value
  if (!el) return
  stickToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}

const feedMuted = ref(false)
const feedTransition = computed(() => (feedMuted.value ? 'timi-feed-instant' : 'timi-feed'))

watch(activeChatId, () => {
  feedMuted.value = true
  nextTick(() => {
    feedMuted.value = false
  })
})


const GRID_STEP = 20
const NODE_MAX = 4000
const REDUCED_FRAME = 2.4

const WAVE_RADIUS = 100

function waveRadius() {
  return Math.min(WAVE_RADIUS, Math.max(48, Math.min(skyW, skyH) * 0.3))
}

const WAVE_COUNT = 5

interface WaveSource {
  baseX: number
  baseY: number
  ampX: number
  ampY: number
  freqX: number
  freqY: number
  phaseX: number
  phaseY: number
  pulseFreq: number
  pulsePhase: number
  gain: number
}

let sources: WaveSource[] = []

function seedSources() {
  sources = Array.from({ length: WAVE_COUNT }, (_, i) => ({
    baseX: 0.15 + Math.random() * 0.7,
    baseY: 0.15 + Math.random() * 0.7,
    ampX: 0.25 + Math.random() * 0.25,
    ampY: 0.25 + Math.random() * 0.25,
    freqX: 0.1 + Math.random() * 0.2 + i * 0.017,
    freqY: 0.1 + Math.random() * 0.2 + i * 0.023,
    phaseX: Math.random() * Math.PI * 2,
    phaseY: Math.random() * Math.PI * 2,
    pulseFreq: 0.3 + Math.random() * 0.4,
    pulsePhase: Math.random() * Math.PI * 2,
    gain: 0.6 + Math.random() * 0.4,
  }))
}

interface Node {
  x: number
  y: number
}

let nodes: Node[] = []
let rafId = 0
let looping = false
let skyW = 0
let skyH = 0
let accentRgb = '214, 214, 214'

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function readAccentRgb() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--accent-rgb')
  const parts = raw.split(',').map((part) => Number(part.trim()))
  let rgb = parts.length === 3 && parts.every((n) => Number.isFinite(n)) ? parts : [214, 214, 214]
  const errRaw = getComputedStyle(document.documentElement).getPropertyValue('--color-error')
  const errRgb = parseRgbOrHex(errRaw)
  const mix = redMixPercent.value / 100
  if (errRgb && mix > 0) {
    rgb = rgb.map((c, i) => Math.round(c * (1 - mix) + errRgb[i] * mix))
  }
  accentRgb = rgb.join(', ')
}

function parseRgbOrHex(value: string): number[] | null {
  const trimmed = value.trim()
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 3) {
      return hex.split('').map((c) => parseInt(c + c, 16))
    }
    if (hex.length === 6) {
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
    }
    return null
  }
  const parts = trimmed.split(/[\s,]+/).filter(Boolean).map(Number)
  return parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite) ? parts.slice(0, 3) : null
}

function sizeSky() {
  const canvas = skyRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.max(1, Math.round(rect.width * dpr))
  canvas.height = Math.max(1, Math.round(rect.height * dpr))
  skyW = rect.width
  skyH = rect.height

  const cols = Math.floor(skyW / GRID_STEP) + 1
  const rows = Math.floor(skyH / GRID_STEP) + 1
  const total = cols * rows

  let step = 1
  while (total / (step * step) > NODE_MAX) step += 1

  nodes = []
  for (let r = 0; r < rows; r += step) {
    for (let c = 0; c < cols; c += step) {
      nodes.push({ x: c * GRID_STEP, y: r * GRID_STEP })
    }
  }
}

function resolveSource(s: WaveSource, time: number): { x: number; y: number; r: number; g: number } {
  const x = (s.baseX + s.ampX * Math.sin(time * s.freqX + s.phaseX)) * skyW
  const y = (s.baseY + s.ampY * Math.cos(time * s.freqY + s.phaseY)) * skyH
  const pulse = 1 + 0.15 * Math.sin(time * s.pulseFreq + s.pulsePhase)
  return { x, y, r: waveRadius() * pulse, g: s.gain }
}

function drawSky(time: number) {
  const canvas = skyRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !skyW || !skyH) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, skyW, skyH)

  const resolved = sources.map((s) => resolveSource(s, time))

  ctx.fillStyle = `rgb(${accentRgb})`

  for (const node of nodes) {
    let intensity = 0
    for (const src of resolved) {
      const dx = node.x - src.x
      const dy = node.y - src.y
      const d2 = dx * dx + dy * dy
      const r2 = src.r * src.r
      const g = Math.exp(-d2 / (r2 * 0.9))
      intensity += src.g * g
    }
    intensity = Math.min(1, intensity)

    if (intensity < 0.05) continue

    const alpha = intensity * intensity
    if (alpha < 0.04) continue

    const radius = 0.8 + 1.0 * intensity
    ctx.globalAlpha = alpha
    ctx.beginPath()
    ctx.arc(node.x, node.y, radius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

function frame(timestamp: number) {
  drawSky(timestamp / 1000)
  rafId = requestAnimationFrame(frame)
}

function startSky() {
  const canvas = skyRef.value
  if (!canvas || looping) return
  refreshDisciplineMix()
  readAccentRgb()
  seedSources()
  sizeSky()
  if (reducedMotion()) {
    drawSky(REDUCED_FRAME)
    return
  }
  looping = true
  rafId = requestAnimationFrame(frame)
}

function stopSky() {
  if (!looping) return
  cancelAnimationFrame(rafId)
  rafId = 0
  looping = false
}

function onVisibility() {
  if (document.hidden) stopSky()
  else startSky()
}

function onResize() {
  sizeSky()
  if (!looping) drawSky(REDUCED_FRAME)
}

let accentObserver: MutationObserver | null = null
let feedResizeObserver: ResizeObserver | null = null

onMounted(() => {
  emit('ready')
  if (docked.value) composer.value?.focus()
  void loadHistory()

  rollPhrase()
  scheduleMidnightPhrase()
  startSky()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('resize', onResize)
  accentObserver = new MutationObserver(() => {
    readAccentRgb()
    if (!looping) drawSky(REDUCED_FRAME)
  })
  accentObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class', 'data-theme'],
  })
  if (feedEl.value && 'ResizeObserver' in window) {
    feedResizeObserver = new ResizeObserver(() => {
      sizeSky()
      if (!looping) drawSky(REDUCED_FRAME)
    })
    feedResizeObserver.observe(feedEl.value)
  }
})

onBeforeUnmount(() => {
  if (midnightTimer !== null) {
    clearTimeout(midnightTimer)
    midnightTimer = null
  }
  finishOrbFlight?.()
  stopSky()
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('resize', onResize)
  accentObserver?.disconnect()
  accentObserver = null
  feedResizeObserver?.disconnect()
  feedResizeObserver = null
})

watch(() => auth.currentUser?.id, () => { void loadHistory() }, { flush: 'sync' })
watch(pendingCard, card => { if (!card) void loadHistory() })

watch(status, (nextStatus) => {
  if (nextStatus !== 'typing') void loadHistory()

})

watch(
  () => messages.value.length,
  async (len, prevLen) => {
    if (len === 0 && prevLen > 0 && isMobile.value && uiStore.activeNav === 'board') {
      uiStore.setMobileMenuHidden(false)
    }

    if (len) stopSky()
    else {
      await nextTick()
      startSky()
    }
    await nextTick()
    if (!stickToBottom.value) return
    const el = feedEl.value
    if (el) el.scrollTop = el.scrollHeight
  },
)
</script>

<style scoped lang="scss">
.timi-hub {
  --timi-canvas: var(--color-bg);
  --timi-surface: var(--color-surface-1);
  --timi-ink: var(--color-text-primary);
  --timi-ink-dim: color-mix(in srgb, var(--color-text-primary) 68%, var(--color-bg));
  --glass-surface: color-mix(in srgb, var(--timi-surface) 72%, transparent);

  position: relative;
  display: flex;
  flex-direction: column;
  block-size: 100%;
  min-block-size: 0;
  overflow: hidden;
  background-color: var(--timi-canvas);
}

.timi-hub__canvas {
  position: fixed;
  inset: 0;
  z-index: 0;
  background-color: var(--timi-canvas);
  background-image: radial-gradient(
    color-mix(in srgb, var(--timi-ink) 8%, transparent) 1px,
    transparent 1px
  );
  background-size: 20px 20px;
  pointer-events: none;
}

.timi-hub__sky {
  position: absolute;
  inset: 0;
  inline-size: 100%;
  block-size: 100%;
  display: block;
}

.timi-starters {
  display: grid;
  gap: var(--space-2);
  width: 100%;
  max-inline-size: 22rem;
}

.timi-starters__action {
  min-block-size: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  white-space: normal;
  overflow-wrap: anywhere;
}

.timi-hub__head {
  flex-direction: column;
  gap: var(--space-4);
  overflow-y: auto;
  overflow-wrap: anywhere;
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  min-block-size: 0;
  padding-inline: var(--space-3);
  text-align: center;
}

.timi-hub.is-empty .timi-hub__feed {
  flex: 0 0 auto;
}

.timi-hub__name {
  @include heading-3;
  margin: 0;
  color: var(--timi-ink);
}

.timi-hub__chats {
  @include hide-scrollbar;
  position: relative;
  z-index: 1;
  flex: 0 0 auto;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  max-block-size: calc(var(--space-16) + var(--space-2));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-inline: var(--space-3);
  padding-block: var(--space-2);
}

.timi-hub__chat {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-1);
  min-inline-size: 0;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--timi-ink) 8%, transparent);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);

  &.is-active {
    background: color-mix(in srgb, var(--timi-ink) 16%, transparent);
  }
}

.timi-hub__chat-open {
  @include meta-text;
  @include text-ellipsis;
  max-inline-size: calc(var(--space-16) * 2);
  padding: var(--space-1) var(--space-3);
  border: none;
  background: none;
  color: var(--timi-ink-dim);
  cursor: pointer;
  touch-action: manipulation;

  .timi-hub__chat.is-active & {
    color: var(--timi-ink);
    font-weight: var(--weight-semibold);
  }
}

.timi-hub__chat-kill {
  display: none;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  margin-inline-end: var(--space-1);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: none;
  color: var(--timi-ink-dim);
  cursor: pointer;
  touch-action: manipulation;

  .timi-hub__chat.is-active & {
    display: inline-flex;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: var(--color-error);
    }
  }
}

.timi-hub__feed {
  @include hide-scrollbar;
  position: relative;
  z-index: 1;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-2);
  min-block-size: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-block: var(--space-2) calc(var(--composer-inset, 40dvh) + var(--space-4));
  padding-inline: var(--space-3);
}

.timi-hub__list {
  display: contents;
}

.timi-feed-enter-active {
  transition:
    opacity var(--duration-normal) var(--ease-standard),
    transform var(--duration-normal) var(--ease-standard);
}

.timi-feed-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard);
}

.timi-feed-enter-from {
  opacity: 0;
  transform: translateY(var(--space-4));
}

.timi-feed-leave-to {
  opacity: 0;
}

.timi-feed-instant-enter-active,
.timi-feed-instant-leave-active,
.timi-feed-instant-move {
  transition: none;
}

.timi-hub__typing {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: var(--space-1);
  padding-block: var(--space-2);
  padding-inline: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--glass-surface);
}

.timi-hub__typing-note {
  @include meta-text;
  margin-inline-end: var(--space-1);
  color: var(--timi-ink-dim, var(--color-text-muted));
}

.timi-hub__dot {
  inline-size: var(--space-1);
  block-size: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--timi-ink-dim);
  animation: timi-dot-pulse calc(var(--duration-normal) * 3) var(--ease-standard) infinite;

  &:nth-child(2) {
    animation-delay: var(--duration-normal);
  }

  &:nth-child(3) {
    animation-delay: calc(var(--duration-normal) * 2);
  }
}

@keyframes timi-dot-pulse {
  0%,
  60%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }

  30% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .timi-hub__dot {
    animation: none;
    opacity: 0.7;
  }

  .timi-feed-enter-active,
  .timi-feed-leave-active {
    transition: none;
  }
}

@include mobile {
  .timi-hub.is-mobile-workspace {
    --timi-reserved-dock: var(--composer-inset, calc(var(--space-16) + 2 * var(--touch-target)));
    inline-size: 100%;

    .timi-hub__head {
      padding-block-end: var(--timi-reserved-dock);
      padding-inline: var(--space-2);
      overflow: hidden;
    }

    .timi-hub__orb-stage {
      display: grid;
      flex: 1 1 0;
      inline-size: 100%;
      min-block-size: 0;
      container-type: size;
      place-items: center;
    }

    .timi-hub__orb {
      inline-size: min(100cqw, 100cqh, 440px);
      aspect-ratio: 1;
    }

    .timi-hub__mobile-typing {
      display: grid;
      gap: var(--space-1);
      align-self: flex-start;
    }

    .timi-hub__typing-avatar {
      display: grid;
      inline-size: 26px;
      block-size: 26px;
      margin-inline-start: var(--space-1);
      place-items: center;

      &.is-in-flight { visibility: hidden; }
    }

    .timi-hub__typing-chip {
      @include meta-text;
      padding: var(--space-2) var(--space-3);
      border: var(--ui-border);
      border-radius: var(--radius-md);
      background: var(--timi-surface);
      color: var(--timi-ink-dim);
    }

    .timi-hub__feed {
      inline-size: min(100%, 700px);
      align-self: center;
      padding-inline: var(--space-2);
      padding-block-end: calc(var(--timi-reserved-dock) + var(--space-2));
    }

    &.is-empty .timi-hub__feed {
      padding: 0;
    }
  }

  .timi-hub__workspace-menu {
    position: absolute;
    inset-block-start: var(--space-2);
    inset-inline-end: max(var(--space-2), env(safe-area-inset-right, 0px));
    z-index: 2;

    > summary {
      display: grid;
      inline-size: var(--touch-target);
      block-size: var(--touch-target);
      margin-inline-start: auto;
      place-items: center;
      list-style: none;
      color: var(--timi-ink-dim);
      border-radius: var(--radius-full);
      cursor: pointer;

      &::-webkit-details-marker { display: none; }
      &:focus-visible { @include input-focus; }
    }
  }

  .timi-hub__workspace-options {
    @include ui-matte-surface;
    display: grid;
    gap: var(--space-1);
    inline-size: min(16rem, calc(100dvw - var(--space-4)));
    padding: var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-lg);
  }
}


@include desktop {
  .timi-hub {
    position: fixed;
    inset-block-start: auto;
    inset-block-end: var(--space-4);
    inset-inline-start: var(--space-4);
    inset-inline-end: auto;
    margin-inline: 0;
    inline-size: min(720px, calc(100dvw - 2 * var(--space-4)));
    max-inline-size: calc(100dvw - 2 * var(--space-4));
    block-size: min(
      560px,
      calc(
        100dvh - var(--app-header-stack, var(--space-16)) -
          var(--space-16)
      )
    );
    min-block-size: 0;
    z-index: var(--z-dropdown);
    border: var(--ui-border);
    border-radius: calc(var(--radius-lg) + var(--space-2));
    @include ui-matte-surface(var(--board-toolbar-surface));
  }

  .timi-hub__bar {
    position: relative;
    z-index: 1;
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-block-end: 1px solid color-mix(in srgb, var(--timi-ink) 10%, transparent);
    background-color: color-mix(in srgb, var(--timi-surface) 55%, transparent);
  }

  .timi-hub__bar-close {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    inline-size: var(--space-8);
    block-size: var(--space-8);
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: none;
    color: var(--timi-ink-dim);
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background var(--duration-fast) var(--ease-standard),
      color var(--duration-fast) var(--ease-standard);

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--color-accent) 10%, transparent);
      color: var(--color-text-primary);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: 1px;
    }
  }

  .timi-hub__canvas {
    position: absolute;
    inset: 0;
    background-color: transparent;
  }


  .timi-hub__feed {
    padding-block-end: var(--space-2);
  }

  .timi-hub.is-docked {
    block-size: auto;
    max-block-size: min(44dvh, calc(100dvh - var(--app-header-stack, var(--space-16)) - var(--space-16)));
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: none;

    > * { flex-shrink: 0; }
  }

  .timi-hub.is-attached {
    position: relative;
    z-index: 0;
    inset: auto;
    inline-size: 100%;
    max-inline-size: none;
    border: 0;
    border-radius: inherit;
    background: transparent;
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

</style>
