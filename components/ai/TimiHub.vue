<template>
  <Teleport to="body" :disabled="isMobile || props.attachedDock">
    <section
      ref="hubRoot"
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

    <header v-if="!messages.length || voiceActive" class="timi-hub__head">
      <div v-if="isMobile && (!pendingCard || voiceActive)" class="timi-hub__orb-stage">
        <div ref="heroOrb" class="timi-hub__orb">
          <TimiHeroOrb ref="sphere" :animated="settings.animationsEnabled" :mode="voiceMode" />
        </div>
        <span v-if="voiceActive" class="timi-hub__voice-label" role="status">
          {{ voiceMode === 'listening' ? 'Слушаю' : voiceMode === 'thinking' ? (status === 'typing' ? progressLabel : 'Распознаю речь…') : 'Отвечаю' }}
        </span>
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
      v-show="!voiceActive"
      ref="feedEl"
      class="timi-hub__feed"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      @scroll.passive="onFeedScroll"
      @wheel.passive="onFeedInteraction"
      @touchmove.passive="onFeedInteraction"
    >
      <TransitionGroup
        tag="div"
        class="timi-hub__list"
        :name="feedTransition"
      >
        <TimiMessage
          v-for="(message, index) in messages"
          :key="message.id"
          :data-timi-message-id="message.id"
          :message="message"
          :mobile-workspace="isMobile && !docked"
          :latest="index === messages.length - 1"
          :question-in-panel="index === messages.length - 1 && composer?.hasVisibleChoices() === true"
          :can-retry="message.failed && index === messages.length - 1 && hasPrompt(index) && !demoBlocked"
          :can-regenerate="!isDemo && !message.failed && (isMobile || index === messages.length - 1) && hasPrompt(index)"
          :regenerating="regeneratingId === message.id"
          :progress-label="progressLabel"
          :progress-icon="progressIcon"
          :regeneration-error="regenerationError?.id === message.id ? regenerationError.text : undefined"
          :disabled="status === 'typing' || demoBlocked"
          @edit="onEditMessage"
          @retry="retryLast()"
          @regenerate="regenerateReply(message.id)"
          @cancel-queued="onCancelQueued"
          @widget-action="onWidgetAction(message.id, $event)"
        />
      </TransitionGroup>

      <div
        v-if="status === 'typing' && !regeneratingId && !voiceActive"
        class="timi-hub__typing"
        :class="{ 'timi-hub__mobile-typing': isMobile }"
        role="status"
      >
        <span ref="typingOrb" class="timi-hub__typing-avatar" :class="{ 'is-in-flight': orbInFlight }">
          <TimiAvatar :size="isMobile ? 24 : 16" :spin="isMobile" thinking />
          <span v-if="!isMobile">Тими</span>
        </span>
        <span class="timi-hub__typing-note">
          <component :is="progressIcon" :size="16" aria-hidden="true" />
          <span>{{ progressLabel }}</span>
          <span v-if="!isMobile" class="timi-hub__typing-dots" aria-hidden="true">
            <span class="timi-hub__dot" />
            <span class="timi-hub__dot" />
            <span class="timi-hub__dot" />
          </span>
        </span>
      </div>
    </div>

    </template>
    <div v-else-if="showDockContent" ref="dockContentEl" class="timi-hub__dock-content">
      <TimiDockProgress
        v-if="showDockProgress"
        :phase="phase"
        :label="progressLabel"
        :icon="progressIcon"
        :animated="settings.animationsEnabled"
      />
      <TimiDockStatus
        v-else-if="showDockResult && (dockResultText || lastDockMessage?.widget || lastDockMessage?.planWidget || lastDockMessage?.infoWidgets?.length || lastDockMessage?.actions?.length || lastDockMessage?.liveWidget || lastDockMessage?.sources?.length)"
        :key="lastDockMessage?.id"
        :result="dockResultText"
        :widget="lastDockMessage?.widget"
        :plan-widget="lastDockMessage?.planWidget"
        :info-widgets="lastDockMessage?.infoWidgets"
        :actions="appliedActions.length ? undefined : lastDockMessage?.actions"
        :receipt-status="lastDockMessage?.receiptStatus"
        :live-widget="lastDockMessage?.liveWidget"
        :sources="lastDockMessage?.sources"
        @widget-action="lastDockMessage && onWidgetAction(lastDockMessage.id, $event)"
        :busy="false"
        :failed="false"
      />
      <TimiChoices
        v-if="showDockChoices"
        flat
        :question="lastDockMessage?.question ?? ''"
        :options="pendingOptions"
        :disabled="demoBlocked"
        @choose="composer?.choose($event)"
      />
    </div>
    <TimiPanel
      ref="composer"
      :docked="docked"
      :mobile-workspace="isMobile && !props.attachedDock"
      :dock-notice="dockNotice"
      :progress-icon="progressIcon"
      @inset="setInset"
      @first-send="launchOrb"
      @voice-mode="voiceMode = $event"
      @speech-beat="sphere?.speechBeat($event)"
      @widget-action="onWidgetAction"
      @close-dock="closeDock"
    />
  </section>
  </Teleport>
</template>

<script setup lang="ts">
import TimiHeroOrb from './TimiHeroOrb.vue'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import Search from 'lucide-vue-next/dist/esm/icons/search.js'
import BookOpenCheck from 'lucide-vue-next/dist/esm/icons/book-open-check.js'
import ListChecks from 'lucide-vue-next/dist/esm/icons/list-checks.js'
import Brain from 'lucide-vue-next/dist/esm/icons/brain.js'
import MessageCircle from 'lucide-vue-next/dist/esm/icons/message-circle.js'
import ClipboardCheck from 'lucide-vue-next/dist/esm/icons/clipboard-check.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import TimiDockStatus from './TimiDockStatus.vue'
import TimiDockProgress from './TimiDockProgress.vue'
import TimiChoices from './TimiChoices.vue'
import { timiIcon } from '~/utils/timiIcons'
import { contrastInk } from '~/utils/contrastColor'
import { timiChoiceContext } from '~/utils/timiResponseFormat'
import { TIMI_DAY_PHRASES, timiDisciplineRedMix, timiPhraseOfDay } from '~/composables/useTimi'
import { useTimiDemoQuota } from '~/composables/useTimiDemoQuota'

const props = defineProps<{ attachedDock?: boolean }>()
const emit = defineEmits<{ ready: []; close: [] }>()
const {
  progressLabel, progressIconId, phase, pendingCard, pendingOptions, activeChatId, messages, status, loadHistory, editUserMessage,
  retryLast, regenerateReply, regeneratingId, regenerationError, cancelQueued, applyWidgetAction, appliedActions,
} = useTimi()
const progressIcon = computed(() => progressIconId.value ? timiIcon(progressIconId.value) : ({
  context: MessageCircle, request: MessageCircle, model: Brain, search: Search,
  sources: BookOpenCheck, plan: ListChecks, tools: ClipboardCheck, apply: Pencil, idle: Brain,
})[phase.value])
const { isDemo, exhausted } = useTimiDemoQuota()
const demoBlocked = computed(() => exhausted.value)

function hasPrompt(index: number) {
  const answer = messages.value[index]
  const prompt = messages.value[index - 1]
  return answer?.role === 'agent' && !answer.photo && prompt?.role === 'user' &&
    !prompt.photo && !prompt.queued && !!prompt.text.trim()
}

function onWidgetAction(messageId: string, payload: { index: number; action: 'complete' | 'snooze' | 'remove' }) {
  void applyWidgetAction(messageId, payload.index, payload.action)
}
function onEditMessage(id: string, text: string) {
  if (demoBlocked.value) return
  if (isMobile.value && !docked.value) {
    composer.value?.startEdit(id, text)
    return
  }
  void editUserMessage(id, text)
}

function onCancelQueued(id: string) {
  cancelQueued(id)
}

const { isMobile } = useMobileLayout()
const uiStore = useUIStore()
const settings = useSettingsStore()
const heroOrb = ref<HTMLElement>()
const sphere = ref<InstanceType<typeof TimiHeroOrb>>()
const voiceMode = ref<'idle' | 'listening' | 'thinking' | 'speaking'>('idle')
const voiceActive = computed(() => isMobile.value && !props.attachedDock && voiceMode.value !== 'idle')
const typingOrb = ref<HTMLElement>()
const orbInFlight = ref(false)
let finishOrbFlight: (() => void) | undefined

function launchOrb() {
  const orb = heroOrb.value
  const source = orb?.querySelector('canvas')
  if (!orb || !source || !settings.animationsEnabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const start = orb.getBoundingClientRect()
  if (start.width < 44 || voiceActive.value) return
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
const timiAccentInk = ref<string>()

const composer = ref<{
  startQuestion: (value: string) => void
  startEdit: (id: string, text: string) => void
  choose: (option: string) => void
  isAsking: boolean
  hasVisibleChoices: () => boolean
  focus: () => void
  getPanelRect: () => DOMRect | undefined
} | null>(null)
const onBoard = computed(() => !!props.attachedDock)
const docked = onBoard
const showSummary = ref(status.value === 'typing' || !!messages.value.length)
const hasRequest = computed(() => messages.value.some((message) => message.role === 'user' && !message.queued))
const lastDockMessage = computed(() => {
  const last = messages.value.at(-1)
  return last?.role === 'agent' ? last : null
})
const result = computed(() => {
  if (status.value === 'typing') {
    return progressLabel.value
  }
  const last = messages.value.at(-1)
  if (last?.role !== 'agent') return 'Ответ остановлен'
  const answer = last.text || last.question || 'Ответ завершён'
  return last.question && !pendingOptions.value.length && !answer.includes(last.question)
    ? [answer, last.question].join('\n\n')
    : answer
})

const hasDockFeedback = computed(() => docked.value && showSummary.value && hasRequest.value && !pendingCard.value &&
  (!demoBlocked.value || lastDockMessage.value !== null))
const dockNotice = computed(() => {
  if (!hasDockFeedback.value) return ''
  return status.value !== 'typing' && (status.value === 'error' || messages.value.at(-1)?.role !== 'agent')
    ? result.value
    : ''
})
const showDockProgress = computed(() => hasDockFeedback.value && status.value === 'typing')
const showDockResult = computed(() => hasDockFeedback.value && status.value !== 'typing' && !dockNotice.value)
const showDockChoices = computed(() => docked.value && !pendingCard.value && status.value !== 'typing' && pendingOptions.value.length > 0)
const showDockContent = computed(() => composer.value?.isAsking !== false && (showDockProgress.value || showDockResult.value || showDockChoices.value))
const dockResultText = computed(() => showDockChoices.value ? timiChoiceContext(result.value, lastDockMessage.value?.question, pendingOptions.value) : result.value)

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
const dockContentEl = ref<HTMLElement | null>(null)
// Reset only when a new answer replaces the progress/result, not as its content changes.
watch([() => lastDockMessage.value?.id, showDockProgress], () => {
  if (dockContentEl.value) dockContentEl.value.scrollTop = 0
}, { flush: 'post' })
const hubRoot = ref<HTMLElement | null>(null)
const composerInset = ref<number | null>(null)
let composerTop: number | null = null

// The composer is teleported to the fixed layout viewport. Reserve only the
// portion actually overlapping this hub, not the height of the whole keyboard
// or bottom bar (the enclosing layout may already have resized).
function refreshComposerInset() {
  const box = hubRoot.value?.getBoundingClientRect()
  const panelBox = composer.value?.getPanelRect?.()
  if (panelBox?.height) composerTop = panelBox.top
  if (!box || composerTop === null) return
  // Position changes (e.g. mobile browser UI or CSS inset transition) do not
  // always resize the panel. Use the actual measured rect and a small gap.
  composerInset.value = Math.max(0, Math.min(box.height, Math.ceil(box.bottom - composerTop) + 8))
}

function setInset(height: number) {
  composerTop = window.innerHeight - height
  refreshComposerInset()
  trackComposerPosition()
}
let composerPositionFrame = 0
let composerPositionUntil = 0
function trackComposerPosition() {
  if (!isMobile.value || typeof window === 'undefined') return
  composerPositionUntil = performance.now() + 450
  if (composerPositionFrame) return
  const frame = () => {
    refreshComposerInset()
    pinFeedBottom()
    if (performance.now() < composerPositionUntil) composerPositionFrame = requestAnimationFrame(frame)
    else composerPositionFrame = 0
  }
  composerPositionFrame = requestAnimationFrame(frame)
}
const hubAccentStyle = computed(() => ({
  '--timi-accent-ink': timiAccentInk.value,
  '--composer-inset': composerInset.value === null ? undefined : composerInset.value + 'px',
  '--timi-accent': `color-mix(in srgb, var(--color-accent) ${
    100 - redMixPercent.value
  }%, var(--color-error) ${redMixPercent.value}%)`,
}))

function refreshDisciplineMix() {
  redMixPercent.value = timiDisciplineRedMix()
  if (import.meta.client) readAccentRgb()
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
let lastFeedHeight = 0
let lastScrollHeight = 0
let feedPinFrame = 0
let answerAnchorId: string | null = null
let answerAnchorTop = 0
let activeRequest: { chat: string; existingIds: Set<string>; regeneratedId: string | null; original?: object; manual: boolean } | null = null

function clearAnswerAnchor() {
  answerAnchorId = null
  if (feedPinFrame) cancelAnimationFrame(feedPinFrame)
  feedPinFrame = 0
}

function onFeedInteraction() {
  // A real gesture always wins over a programmatic anchor or a pending reply.
  if (!answerAnchorId && !activeRequest) return
  clearAnswerAnchor()
  stickToBottom.value = false
  if (activeRequest) activeRequest.manual = true
}

function rememberFeedGeometry(el: HTMLElement) {
  lastFeedHeight = el.clientHeight
  lastScrollHeight = el.scrollHeight
}

function pinFeedBottom() {
  if (voiceActive.value || regeneratingId.value || (!stickToBottom.value && !answerAnchorId)) return
  // Coalesce bursts while streaming or animating the input, rather than postponing the pin.
  const current = feedEl.value
  if (answerAnchorId) {
    const alignAnswer = (el: HTMLElement) => {
      const target = Array.from(el.querySelectorAll<HTMLElement>('[data-timi-message-id]')).find(row => row.dataset.timiMessageId === answerAnchorId)
      if (!target || !el.clientHeight) return
      // Use layout position, not the enter animation's temporary translation.
      const top = target.offsetParent === el ? target.offsetTop : target.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
      const padding = Number.parseFloat(getComputedStyle(el).paddingTop) || 0
      answerAnchorTop = Math.max(0, Math.min(top - padding, el.scrollHeight - el.clientHeight))
      el.scrollTop = answerAnchorTop
      rememberFeedGeometry(el)
    }
    if (current) alignAnswer(current)
    if (!feedPinFrame) feedPinFrame = requestAnimationFrame(() => {
      feedPinFrame = 0
      if (answerAnchorId && feedEl.value && !voiceActive.value && !regeneratingId.value) alignAnswer(feedEl.value)
    })
    return
  }
  if (current) {
    current.scrollTop = current.scrollHeight
    rememberFeedGeometry(current)
  }
  if (feedPinFrame) return
  feedPinFrame = requestAnimationFrame(() => {
    feedPinFrame = 0
    const el = feedEl.value
    if (!el || !stickToBottom.value || answerAnchorId || voiceActive.value || regeneratingId.value) return
    el.scrollTop = el.scrollHeight
    rememberFeedGeometry(el)
  })
}

function onFeedScroll() {
  const el = feedEl.value
  if (!el || voiceActive.value) return
  const geometryChanged = el.clientHeight !== lastFeedHeight || el.scrollHeight !== lastScrollHeight
  rememberFeedGeometry(el)
  // Browser-generated scroll events on resize must not turn off bottom anchoring.
  if (geometryChanged) {
    pinFeedBottom()
    return
  }
  if (answerAnchorId) {
    if (Math.abs(el.scrollTop - answerAnchorTop) <= 2) return
    onFeedInteraction()
  }
  const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < (isMobile.value ? 50 : 24)
  if (activeRequest && (regeneratingId.value || !atBottom)) activeRequest.manual = true
  stickToBottom.value = atBottom
}

// Capture the request before asynchronous mutations. Rehydrating history is
// not a completion, and a regenerated earlier answer retains its original id.
watch([status, regeneratingId], ([state, regenerated]) => {
  if (state === 'typing') {
    if (!activeRequest) {
      clearAnswerAnchor()
      activeRequest = { chat: activeChatId.value, existingIds: new Set(messages.value.map(row => row.id)), regeneratedId: null, manual: false }
    }
    if (regenerated && !activeRequest.regeneratedId) {
      activeRequest.regeneratedId = regenerated
      activeRequest.original = messages.value.find(row => row.id === regenerated)
    }
    return
  }
  const finished = activeRequest
  activeRequest = null
  if (!finished || finished.chat !== activeChatId.value || finished.manual || state !== 'idle' || docked.value) return
  const target = finished.regeneratedId
    ? messages.value.find(row => row.id === finished.regeneratedId && row !== finished.original && !row.failed && regenerationError.value?.id !== row.id)
    : [...messages.value].reverse().find(row => row.role === 'agent' && !row.failed && !finished.existingIds.has(row.id))
  if (!target) return
  clearAnswerAnchor()
  answerAnchorId = target.id
  stickToBottom.value = false
  void nextTick(pinFeedBottom)
}, { flush: 'sync', immediate: true })
watch(activeChatId, () => { activeRequest = null; clearAnswerAnchor() }, { flush: 'sync' })

watch([status, () => messages.value.length, voiceActive], () => trackComposerPosition(), { flush: 'post' })
watch([composerInset, status, voiceActive, () => messages.value.length, () => messages.value.at(-1)?.text, () => messages.value.at(-1)?.question, progressLabel], () => {
  if (voiceActive.value) {
    finishOrbFlight?.()
    return
  }
  pinFeedBottom()
}, { flush: 'post' })
// A newly sent message brings the reader back to the active conversation.
watch(() => messages.value.at(-1)?.id, (id, previous) => {
  if (id && id !== previous && messages.value.at(-1)?.role === 'user') {
    clearAnswerAnchor()
    stickToBottom.value = true
    pinFeedBottom()
  }
}, { flush: 'post' })
const feedMuted = ref(false)
const feedTransition = computed(() => (feedMuted.value ? 'timi-feed-instant' : 'timi-feed'))

watch(activeChatId, () => {
  stickToBottom.value = true
  feedMuted.value = true
  nextTick(() => {
    feedMuted.value = false
    pinFeedBottom()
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
  timiAccentInk.value = contrastInk(`rgb(${accentRgb})`)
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
  trackComposerPosition()
  refreshComposerInset()
  pinFeedBottom()
  sizeSky()
  if (!looping) drawSky(REDUCED_FRAME)
}

let accentObserver: MutationObserver | null = null
let feedResizeObserver: ResizeObserver | null = null
let feedMutationObserver: MutationObserver | null = null
let hubResizeObserver: ResizeObserver | null = null

onMounted(() => {
  emit('ready')
  if (docked.value) composer.value?.focus()
  void loadHistory()

  rollPhrase()
  scheduleMidnightPhrase()
  startSky()
  readAccentRgb()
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
      pinFeedBottom()
      sizeSky()
      if (!looping) drawSky(REDUCED_FRAME)
    })
    feedResizeObserver.observe(feedEl.value)
  }
  if (feedEl.value && 'MutationObserver' in window) {
    feedMutationObserver = new MutationObserver(() => pinFeedBottom())
    feedMutationObserver.observe(feedEl.value, { childList: true, subtree: true, characterData: true })
  }
  if (hubRoot.value && 'ResizeObserver' in window) {
    hubResizeObserver = new ResizeObserver(refreshComposerInset)
    hubResizeObserver.observe(hubRoot.value)
  }
  pinFeedBottom()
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
  feedMutationObserver?.disconnect()
  feedMutationObserver = null
  hubResizeObserver?.disconnect()
  hubResizeObserver = null
  if (feedPinFrame) cancelAnimationFrame(feedPinFrame)
  if (composerPositionFrame) cancelAnimationFrame(composerPositionFrame)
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
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: start;
  align-self: flex-start;
  column-gap: var(--space-2);
  max-inline-size: 85%;
}

.timi-hub__typing-avatar {
  @include meta-text;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-block-size: var(--space-6);
  color: var(--timi-ink, var(--color-text-secondary));
  font-weight: var(--weight-semibold);

  &.is-in-flight { visibility: hidden; }
}

.timi-hub__typing-note {
  @include body-text;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  min-block-size: var(--space-6);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;

  > svg { flex: none; }
}

.timi-hub__typing-dots {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex: none;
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
      position: relative;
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

    @container (width < 44px) or (height < 44px) {
      .timi-hub__orb { display: none; }
    }

    .timi-hub__voice-label {
      position: absolute;
      inset-block-end: max(var(--space-1), (100cqh - min(100cqw, 100cqh, 440px)) / 2);
      color: var(--color-text-secondary);
      font-size: var(--text-sm);
      pointer-events: none;
    }

    .timi-hub__mobile-typing {
      max-inline-size: 100%;
    }

    .timi-hub__typing-avatar {
      inline-size: var(--space-6);
      block-size: var(--space-6);
      justify-content: center;
    }

    .timi-feed-enter-from { transform: translateY(var(--motion-offset-timi-message)); }

    .timi-feed-enter-active { transition-duration: var(--duration-timi-conversation); }

    .timi-hub__feed {
      inline-size: min(100%, 700px);
      align-self: center;
      gap: var(--space-3);
      margin-block-end: var(--timi-reserved-dock);
      padding-inline: var(--space-1);
      padding-block-end: var(--space-3);
      scroll-padding-block-end: var(--space-3);
      overflow-anchor: none;

      :deep(.timi-message),
      .timi-hub__mobile-typing { flex-shrink: 0; }
    }

    &.is-empty .timi-hub__feed {
      margin: 0;
      padding: 0;
    }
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
    @include ui-clear-glass(var(--board-toolbar-surface));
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
    background-color: transparent;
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
    max-block-size: min(54dvh, calc(100dvh - var(--app-header-stack, var(--space-16)) - var(--space-16)));
    overflow: hidden;
    box-shadow: none;
  }

  .timi-hub__dock-content {
    @include hide-scrollbar;
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--space-2);
    min-block-size: 0;
    padding: var(--space-3) var(--space-3) var(--space-2);
    overflow-y: auto;
    overscroll-behavior: contain;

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
