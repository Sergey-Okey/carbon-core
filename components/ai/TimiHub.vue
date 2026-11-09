<template>
  <!-- На десктопе хаб монтируется из шапки, а .header поднимает
       backdrop-filter — он становится контейнерным блоком для fixed-потомка.
       Как старый AiAgentPanel, уносим стакан в body; на телефоне Teleport
       отключён и хаб остаётся в секции «Доска». -->
  <Teleport to="body" :disabled="isMobile">
    <section
      class="timi-hub"
      :class="{ 'is-empty': !messages.length }"
      aria-label="Тими"
      :style="hubAccentStyle"
    >
    <div class="timi-hub__canvas" aria-hidden="true">
      <canvas
        v-if="!messages.length"
        ref="skyRef"
        class="timi-hub__sky"
        aria-hidden="true"
        focusable="false"
      />
    </div>

    <!-- Тикет 0020: на десктопе хаб — окно над тулбаром, поэтому у него
         собственная шапка: название агента слева, закрытие справа. На
         телефоне хаб занимает секцию целиком — там шапка не нужна. -->
    <header v-if="!isMobile" class="timi-hub__bar">
      <h2 class="timi-hub__bar-name">Агент Тими</h2>
      <button
        type="button"
        class="timi-hub__bar-close"
        aria-label="Закрыть Тими"
        @click="uiStore.closeAiAgent()"
      >
        <X :size="16" aria-hidden="true" />
      </button>
    </header>

    <nav v-if="chats.length > 1" class="timi-hub__chats" aria-label="Чаты Тими">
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

    <!-- Призыв пустого чата идёт после вкладок: он занимает центр
         свободной зоны, а не съезжает вниз под растущим flex. -->
    <header v-if="!messages.length" class="timi-hub__head">
      <h2 class="timi-hub__name">{{ phraseOfDay }}</h2>
    </header>

    <div
      ref="feedEl"
      class="timi-hub__feed"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      @scroll.passive="onFeedScroll"
    >
      <TimiMessage
        v-for="(message, index) in messages"
        :key="message.id"
        :message="message"
        :can-retry="message.role === 'agent' && index === messages.length - 1 && status !== 'typing'"
        :disabled="status === 'typing'"
        @edit="onEditMessage"
        @retry="retryLast"
      />

      <div
        v-if="status === 'typing'"
        class="timi-hub__typing"
        :aria-hidden="buildingPlan ? undefined : 'true'"
      >
        <span v-if="buildingPlan" class="timi-hub__typing-note" role="status">
          Строю план: ищу подходы и собираю шаги
        </span>
        <span class="timi-hub__dot" />
        <span class="timi-hub__dot" />
        <span class="timi-hub__dot" />
      </div>
    </div>

    <TimiPanel />
  </section>
  </Teleport>
</template>

<script setup lang="ts">
import { X } from 'lucide-vue-next'
import { TIMI_DAY_PHRASES, timiDisciplineRedMix, timiPhraseOfDay } from '~/composables/useTimi'
import type { TimiChat } from '~/composables/useTimi'

const { chats, activeChatId, messages, status, switchChat, deleteChat, loadHistory, buildingPlan, editUserMessage, retryLast } = useTimi()
// Teleport включается только на десктопе: на телефоне хаб обязан остаться
// в потоке секции «Доска» (тикет 0020).
function onEditMessage(id: string, text: string) {
  void editUserMessage(id, text)
}

const { isMobile } = useMobileLayout()
const uiStore = useUIStore()

const redMixPercent = ref(0)

const hubAccentStyle = computed(() => ({
  '--timi-accent': `color-mix(in srgb, var(--color-accent) ${
    100 - redMixPercent.value
  }%, var(--color-error) ${redMixPercent.value}%)`,
}))

function refreshDisciplineMix() {
  redMixPercent.value = timiDisciplineRedMix()
}

function chatTitle(chat: TimiChat): string {
  return chat.messages.find((message) => message.role === 'user')?.text ?? 'Новый чат'
}

// Раунд 27 (тикет 0020): призыв пустого чата — случайная строка на каждое
// открытие окна. Стартовое значение остаётся детерминированным (фраза дня),
// чтобы SSR и первый кадр не разошлись: случайность добавляется на mount.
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

// ── Волны, свободно гуляющие по всей площади ────────────────────────────────
// Модель: N независимых источников. Каждый источник — широкая волна-сгусток
// (~10 точек сетки в диаметре). Каждый движется по кривой Лиссажу со своими
// частотами и фазами → хаотично «гуляет» по всему холсту, не повторяя путь.
// Где волны накладываются — точки ярче (интерференция). Пульсация внутри
// источника тоже плавная, чтобы волна «дышала». Никаких старт/стоп —
// движение чисто математическое от времени, поэтому непрерывное.
//
// prefers-reduced-motion — один статичный кадр. Вкладка скрыта — цикл
// остановлен. Тема/акцент меняются — MutationObserver.

const GRID_STEP = 20
const NODE_MAX = 4000
const REDUCED_FRAME = 2.4

// Радиус «сгустка» одной волны — 100px = 200px диаметр = 10 точек сетки.
// На десктопе холст — маленькая карточка: пять волн по 100px заполняют её
// светлым туманом целиком, поэтому радиус масштабируется от меньшей стороны
// холста (на телефоне min(skyW, skyH) велик — остаётся 100).
const WAVE_RADIUS = 100

function waveRadius() {
  return Math.min(WAVE_RADIUS, Math.max(48, Math.min(skyW, skyH) * 0.3))
}

// Сколько волн гуляет одновременно. 4–6 дают «живую» картину без каши.
const WAVE_COUNT = 5

interface WaveSource {
  // Базовые позиции (0..1 по холсту) — вокруг них качается источник.
  baseX: number
  baseY: number
  // Амплитуда качания по X и Y (в долях холста).
  ampX: number
  ampY: number
  // Частоты Лиссажу — чем сильнее различаются, тем хаотичнее путь.
  freqX: number
  freqY: number
  phaseX: number
  phaseY: number
  // Пульсация радиуса (волна «дышит»).
  pulseFreq: number
  pulsePhase: number
  // Базовая яркость источника.
  gain: number
}

let sources: WaveSource[] = []

function seedSources() {
  sources = Array.from({ length: WAVE_COUNT }, (_, i) => ({
    // Раскидываем базы по всему холсту, но с небольшим смещением,
    // чтобы источники не стартовали все в центре.
    baseX: 0.15 + Math.random() * 0.7,
    baseY: 0.15 + Math.random() * 0.7,
    ampX: 0.25 + Math.random() * 0.25,
    ampY: 0.25 + Math.random() * 0.25,
    // Частоты разные, не кратные — путь не замыкается быстро.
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

// Позиция источника на текущий момент — Лиссажу вокруг базы.
// Лиссажу (а не синус по одной оси) даёт «гуляние» по всему холсту:
// источник описывает петли, а не ходит по линии.
function resolveSource(s: WaveSource, time: number): { x: number; y: number; r: number; g: number } {
  const x = (s.baseX + s.ampX * Math.sin(time * s.freqX + s.phaseX)) * skyW
  const y = (s.baseY + s.ampY * Math.cos(time * s.freqY + s.phaseY)) * skyH
  // Пульсация радиуса — волна «дышит» (0.85..1.15 от базового).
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

  // Текущие позиции источников на кадр.
  const resolved = sources.map((s) => resolveSource(s, time))

  ctx.fillStyle = `rgb(${accentRgb})`

  for (const node of nodes) {
    // Сумма гауссиан от всех источников — «интерференция волн».
    // Где источники перекрываются — ярче; где нет — темнее.
    let intensity = 0
    for (const src of resolved) {
      const dx = node.x - src.x
      const dy = node.y - src.y
      const d2 = dx * dx + dy * dy
      const r2 = src.r * src.r
      // Гауссов профиль: в центре 1, на краю радиуса ~0.37, дальше → 0.
      // Умножаем на 1.6, чтобы на краю радиуса было почти 0 (визуально
      // «10 точек» — это заметная зона, но с чёткими краями).
      const g = Math.exp(-d2 / (r2 * 0.9))
      intensity += src.g * g
    }
    // Нормализация: не делим на count — перекрытия должны давать ярче.
    // Но ограничиваем сверху, чтобы центр каши не превратился в «белый шар».
    intensity = Math.min(1, intensity)

    if (intensity < 0.05) continue

    // Затухание: квадрат даёт более «резкие» границы сгустка (силуэт),
    // а не размытое пятно.
    const alpha = intensity * intensity
    if (alpha < 0.04) continue

    // Радиус точки: 1px база, до 1.8px в центре сгустка.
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
  stopSky()
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('resize', onResize)
  accentObserver?.disconnect()
  accentObserver = null
  feedResizeObserver?.disconnect()
  feedResizeObserver = null
})

watch(
  () => messages.value.length,
  async (len, prevLen) => {
    if (len > 0 && prevLen === 0) uiStore.setMobileMenuHidden(true)
    else if (len === 0 && prevLen > 0) uiStore.setMobileMenuHidden(false)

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
  // «В край» (раунд 15, тикет 0019) делает внешний контейнер в pages/index.vue:
  // у .dashboard.is-board стоит overflow: hidden, и bleed внутри хаба
  // обрезался им. Здесь хаб занимает уже полную ширину окна.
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

// Призыв пустого чата — по центру свободной зоны, а не прижат к верху:
// он растёт вместо ленты (в .is-empty лента сжимается до содержимого,
// нижний отступ под плавающий композер остаётся и центрирует по факту).
.timi-hub__head {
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
  color: var(--timi-ink);
}

.timi-hub__chats {
  @include hide-scrollbar;
  position: relative;
  z-index: 1;
  flex: 0 0 auto;
  display: flex;
  // Перенос вместо обрезки: плашки не режутся о край окна, а ряд
  // ограничен сверху двумя строками и прокручивается дальше.
  flex-wrap: wrap;
  gap: var(--space-2);
  max-block-size: calc(var(--space-16) + var(--space-2));
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-inline: var(--space-3);
  // Раунд 27: сверху такой же отступ, как снизу — раньше плашки
  // впритыкались к волосяной линии шапки окна (зазор 0 px).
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
  // Плашка чата — матовое стекло: размываем то, что под ней (фон-градиент).
  // Порядок важен: lightningcss склеивает дубли и оставляет последнее,
  // поэтому стандартное свойство идёт после префикса.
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
  padding-block: var(--space-2) calc(40dvh + var(--space-4));
  // Пузыри стоят с обычным отступом, как шапка и вкладки чатов. Фон-градиент
  // идёт «в край» независимо: он на .timi-hub__canvas (position: fixed;
  // inset: 0), а не в ленте, поэтому паддинг ленты на него не влияет.
  padding-inline: var(--space-3);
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

// Долгий план: подпись вместо молчаливых точек.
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
}

// ── Десктоп (тикет 0020) ─────────────────────────────────────────────────────
// Панель — как модалка над тулбаром доски: левый край — ровно край
// свёрнутой панели инструментов, правый — ровно край пилюли вызова агента
// (--timi-dock-left / --timi-dock-width / --timi-dock-top публикует
// BoardControls). Внутри — мобильный вид: холст-небо, лента пузырей,
// композер TimiPanel. Фолбэки — для страниц без дока.
@include desktop {
  .timi-hub {
    position: fixed;
    inset-block-start: auto;
    // Низ модалки — над тулбаром, с зазором в один --space-2.
    inset-block-end: calc(var(--timi-dock-top, var(--space-4)) + var(--space-2));
    inset-inline-start: var(--timi-dock-left, var(--space-4));
    inset-inline-end: auto;
    margin-inline: 0;
    inline-size: var(--timi-dock-width, min(720px, calc(100dvw - 2 * var(--space-4))));
    max-inline-size: calc(100dvw - 2 * var(--space-4));
    // Модалка выше автовысоты карточки: 560 px или столько, сколько
    // осталось между шапкой и тулбаром.
    block-size: min(
      560px,
      calc(
        100dvh - var(--app-header-stack, var(--space-16)) -
          var(--timi-dock-top, calc(var(--space-16) + var(--space-8))) - var(--space-8)
      )
    );
    min-block-size: 0;
    z-index: var(--z-dropdown);
    border: var(--ui-border);
    border-radius: calc(var(--radius-lg) + var(--space-2));
    // Стекло — приём мобильной панели: полупрозрачная поверхность 72% +
    // blur+saturate, чтобы цвета доски позади просвечивали и размывались,
    // как на телефоне под небом-градиентом.
    background-color: var(--glass-surface);
    // Порядок важен: lightningcss склеивает дубли и оставляет последнее,
    // поэтому стандартное свойство идёт после префикса.
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);
  }

  // Шапка окна: название агента и закрытие. Планка тянется на всю ширину
  // стакана, нижняя кромка — волосяная линия, как у остальных панелей.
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
    // Стекло шапки: полупрозрачная поверхность + blur, чтобы планка
    // отделялась от ленты, а доска за окном не читалась сквозь неё.
    background-color: color-mix(in srgb, var(--timi-surface) 55%, transparent);
    // Порядок важен: lightningcss склеивает дубли и оставляет последнее,
    // поэтому стандартное свойство идёт после префикса.
    -webkit-backdrop-filter: var(--glass-filter);
    backdrop-filter: var(--glass-filter);
  }

  .timi-hub__bar-name {
    @include heading-3;
    min-inline-size: 0;
    color: var(--timi-ink);
    @include text-ellipsis;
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

  // Холст-небо — внутри модалки, а не на всё окно (в мобильных
  // правилах он position: fixed).
  .timi-hub__canvas {
    position: absolute;
    inset: 0;
    background-color: transparent;
  }

  // Раунд 27: у полосы вкладок больше нет своей подложки — ни на десктопе,
  // ни на мобиле. Матирование остаётся только у самих плашек и у шапки окна,
  // поэтому список не выглядит вторым «стеклянным» слоем над лентой.

  // Композер встроен в модалку снизу — отступ под плавающую
  // панель (40dvh) больше не нужен.
  .timi-hub__feed {
    padding-block-end: var(--space-2);
  }
}
</style>