<template>
  <Teleport to="body" :disabled="!isHeaderAnchored && !isMobile">
  <div
    class="timi-panel"
    :class="{
      'is-menu-hidden': uiStore.mobileMenuHidden,
      'is-compact': isCompact,
      'is-thinking': status === 'typing',
      'has-choices': hasChoices,
      'is-header-anchored': isHeaderAnchored,
      'is-offscreen': !boardVisible,
      'is-keyboard-open': keyboardOpen,
    }"
    :style="{ '--timi-keyboard-inset': `${keyboardInset}px` }"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
    <Transition name="timi-choice" mode="out-in">
      <div
        v-if="hasChoices"
        key="choices"
        class="timi-panel__choices"
        role="group"
        aria-label="Варианты ответа"
      >
        <div class="timi-panel__choices-head">
          <p v-if="pendingQuestion" class="timi-panel__choices-question">{{ pendingQuestion }}</p>
          <span class="timi-panel__choices-hint">Выберите вариант или напишите свой</span>
        </div>
        <button
          v-for="option in pendingOptions"
          :key="option.label"
          type="button"
          class="timi-panel__choice"
          @click.stop="choose(option.label)"
        >
          <span class="timi-panel__choice-icon" aria-hidden="true">
            <component :is="timiIcon(option.icon)" :size="16" />
          </span>
          <span class="timi-panel__choice-label">{{ option.label }}</span>
        </button>
      </div>

      <div v-else key="top" class="timi-panel__top">
        <button
          type="button"
          class="timi-panel__round"
          aria-label="Новый чат"
          @click.stop="handleRestart"
          :disabled="isRestartDisabled"
          :aria-disabled="isRestartDisabled"
        >
          <Plus :size="20" class="timi-panel__icon" aria-hidden="true" />
        </button>

        <div
          class="timi-panel__status"
          :class="{ 'is-error': status === 'error' }"
          aria-live="polite"
        >
          <span
            v-if="!hasTopic"
            class="timi-panel__trail"
            :class="{ 'is-typing': status === 'typing' }"
            aria-hidden="true"
          >
            <i /><i /><i />
            <span class="timi-panel__runner" />
          </span>
          <span class="timi-panel__word" role="status">
            <AlertCircle v-if="status === 'error'" :size="16" class="timi-panel__icon timi-panel__icon--error" aria-hidden="true" />
            <span class="timi-panel__word-text">{{ topic }}</span>
          </span>
        </div>

        <button
          type="button"
          class="timi-panel__round"
          aria-label="Очистить чат"
          @click.stop="handleClear"
          :disabled="isClearDisabled"
          :aria-disabled="isClearDisabled"
        >
          <Eraser :size="18" class="timi-panel__icon" aria-hidden="true" />
        </button>
      </div>
    </Transition>

    <Transition name="timi-applied">
      <div
        v-if="appliedActions.length"
        class="timi-panel__applied"
        aria-live="polite"
      >
        <span
          v-for="(item, index) in visibleActions"
          :key="`${item.kind}-${index}`"
          class="timi-panel__applied-item"
          :class="{ 'is-warn': item.kind === 'warn' }"
        >
          <span class="timi-panel__applied-icon" aria-hidden="true">
            <component :is="TIMI_ACTION_ICONS[item.kind]" :size="16" />
          </span>
          <span class="timi-panel__applied-text">{{ item.text }}</span>
          <button
            v-if="canUndoBulk && index === visibleActions.length - 1"
            type="button"
            class="timi-panel__undo"
            @click.stop="restoreLastBulk"
          >
            <Undo2 :size="14" class="timi-panel__undo-icon" aria-hidden="true" />
          </button>
        </span>
        <button
          v-if="hiddenActionCount"
          type="button"
          class="timi-panel__applied-item timi-panel__applied-more"
          aria-haspopup="dialog"
          @click.stop="reportSheetOpen = true"
        >
          <span class="timi-panel__applied-icon" aria-hidden="true">
            <MoreHorizontal :size="14" />
          </span>
          <span class="timi-panel__applied-text">+{{ hiddenActionCount }} ещё</span>
        </button>
      </div>
    </Transition>

    <!-- eslint-disable-next-line vuejs-accessibility/click-events-have-key-events, vuejs-accessibility/no-static-element-interactions -->
    <div class="timi-panel__body" @click="focusField">
      <textarea
        ref="fieldEl"
        v-model="draft"
        class="timi-panel__input"
        rows="1"
        placeholder="Спросите Тими…"
        aria-label="Тими"
        @input="onInput"
        @focus="onFieldFocus"
        @blur="onFieldBlur"
        @keydown.enter.exact.prevent="submit"
      />
      <button
        v-if="status === 'typing'"
        type="button"
        class="timi-panel__send timi-panel__send--cancel"
        aria-label="Отменить ответ"
        @click.stop="cancel"
      >
        <Square :size="16" class="timi-panel__send-icon" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="timi-panel__send"
        aria-label="Отправить"
        :disabled="isSendDisabled"
        :aria-disabled="isSendDisabled"
        @click.stop="submit"
      >
        <ArrowUp :size="20" class="timi-panel__send-icon" aria-hidden="true" />
      </button>
    </div>
  </div>
  </Teleport>

  <Teleport to="body">
    <Transition name="timi-report-sheet">
      <div
        v-if="reportSheetOpen"
        class="timi-report-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Отчёт действий"
        @click.self="reportSheetOpen = false"
      >
        <div class="timi-report-sheet__panel">
          <header class="timi-report-sheet__head">
            <h2 class="timi-report-sheet__title">Отчёт действий</h2>
            <button
              type="button"
              class="timi-report-sheet__close"
              aria-label="Закрыть отчёт"
              @click="reportSheetOpen = false"
            >
              <X :size="18" aria-hidden="true" />
            </button>
          </header>
          <div class="timi-report-sheet__list">
            <div
              v-for="(item, index) in appliedActions"
              :key="`sheet-${item.kind}-${index}`"
              class="timi-report-sheet__row"
              :class="{ 'is-warn': item.kind === 'warn' }"
            >
              <span class="timi-report-sheet__icon" aria-hidden="true">
                <component :is="TIMI_ACTION_ICONS[item.kind]" :size="16" />
              </span>
              <span class="timi-report-sheet__text">{{ item.text }}</span>
              <button
                v-if="canUndoBulk && index === appliedActions.length - 1"
                type="button"
                class="timi-report-sheet__undo"
                aria-label="Отменить последнее действие"
                @click.stop="restoreLastBulk"
              >
                <Undo2 :size="16" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { AlertCircle, Archive, ArrowUp, Check, Eraser, MoreHorizontal, Pencil, Plus, Square, Trash2, Undo2, X } from 'lucide-vue-next'
import { TIMI_ERROR_TOPIC } from '~/composables/useTimi'
import type { TimiActionReport } from '~/composables/useTimi'

const { send, clear, newChat, messages, status, activeChatId, pendingOptions, askOption, buildingPlan, appliedActions, cancel, canUndoBulk, restoreLastBulk, dismissAppliedActions } = useTimi()

const TIMI_ACTION_ICONS: Record<TimiActionReport['kind'], typeof Plus> = {
  add: Plus,
  archive: Archive,
  remove: Trash2,
  complete: Check,
  update: Pencil,
  warn: AlertCircle,
}

const reportSheetOpen = ref(false)
const visibleActions = computed(() => appliedActions.value.slice(0, 3))
const hiddenActionCount = computed(() => Math.max(0, appliedActions.value.length - 3))
const pendingQuestion = computed(() => {
  const list = messages.value
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const message = list[index]
    if (message.role === 'agent' && message.question) return message.question
  }
  return ''
})
watch(appliedActions, (list) => {
  if (list.length <= 3) reportSheetOpen.value = false
})
const uiStore = useUIStore()

const draft = ref('')
const fieldEl = ref<HTMLTextAreaElement | null>(null)
const narrowed = ref(false)

let swipeMoved = false
let touchStartX = 0
let touchStartY = 0
let touchInScrollableField = false

function swipeThreshold(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--space-12')
  const px = Number.parseFloat(raw)
  return Number.isFinite(px) && px > 0 ? px : 48
}

function onTouchStart(event: TouchEvent) {
  const touch = event.changedTouches[0]
  touchStartX = touch.clientX
  touchStartY = touch.clientY
  swipeMoved = false

  const field = (event.target as HTMLElement | null)?.closest<HTMLTextAreaElement>(
    '.timi-panel__input',
  )
  touchInScrollableField = Boolean(field && field.scrollHeight > field.clientHeight)
}

function onTouchEnd(event: TouchEvent) {
  if (touchInScrollableField) return

  const touch = event.changedTouches[0]
  const dx = touch.clientX - touchStartX
  const dy = touch.clientY - touchStartY
  const threshold = swipeThreshold()
  const inApplied = Boolean(
    (event.target as HTMLElement | null)?.closest('.timi-panel__applied'),
  )

  if (inApplied) {
    if (Math.abs(dx) >= Math.abs(dy) && dx <= -threshold) {
      swipeMoved = true
      event.preventDefault()
      dismissAppliedActions()
      return
    }
    if (Math.abs(dy) > Math.abs(dx)) return
  }

  if (Math.abs(dx) >= Math.abs(dy)) return
  if (Math.abs(dy) < threshold) return

  swipeMoved = true
  event.preventDefault()

  if (dy < 0) {
    uiStore.setMobileMenuHidden(false)
  } else {
    uiStore.setMobileMenuHidden(true)
  }
}

const hasChoices = computed(() => pendingOptions.value.length > 0)

const route = useRoute()
const isHeaderAnchored = computed(() => route.path !== '/')
const { isMobile } = useMobileLayout()
const { launchReady } = useLaunchGate()
const boardVisible = computed(
  () => launchReady.value && (isHeaderAnchored.value || uiStore.activeNav === 'board'),
)

const keyboardOpen = ref(false)
const keyboardInset = ref(0)
let focusViewportHeight = 0

function syncKeyboardState() {
  const viewport = window.visualViewport
  const inset = viewport
    ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
    : 0
  keyboardInset.value = Math.round(inset)
  const focused = document.activeElement === fieldEl.value
  keyboardOpen.value =
    isMobile.value &&
    focused &&
    (inset > 80 || window.innerHeight < focusViewportHeight - 80)
}

function onFieldFocus() {
  focusViewportHeight = window.innerHeight
  syncKeyboardState()
}

function onFieldBlur() {
  keyboardOpen.value = false
}

function onViewportChange() {
  syncKeyboardState()
}

onMounted(() => {
  window.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('resize', onViewportChange)
  window.visualViewport?.addEventListener('scroll', onViewportChange)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('resize', onViewportChange)
  window.visualViewport?.removeEventListener('scroll', onViewportChange)
})

watch(hasChoices, (value) => {
  if (value) keyboardOpen.value = false
})

function choose(option: string) {
  draft.value = ''
  askOption(option)
}

const isCompact = computed(() => narrowed.value || messages.value.length > 0)
const isRestartDisabled = computed(() => messages.value.length === 0 && draft.value === '')
const isClearDisabled = computed(() => messages.value.length === 0)
const isSendDisabled = computed(() => !draft.value.trim() && status.value !== 'error')

function focusField() {
  if (swipeMoved) {
    swipeMoved = false
    return
  }
  fieldEl.value?.focus()
}

function refocus() {
  nextTick(() => fieldEl.value?.focus())
}

const MAX_INPUT_LINES = 3.5

function resizeField() {
  const el = fieldEl.value
  if (!el) return
  el.style.blockSize = 'auto'
  const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 44
  const max = lineHeight * MAX_INPUT_LINES
  el.style.blockSize = `${Math.min(el.scrollHeight, max)}px`
}

function onInput() {
  narrowed.value = true
  resizeField()
}

const firstUserMessage = computed(() =>
  messages.value.find((message) => message.role === 'user'),
)
const hasTopic = computed(() => Boolean(firstUserMessage.value))

const topic = computed(() => {
  if (status.value === 'error') return TIMI_ERROR_TOPIC
  if (buildingPlan.value) return 'Строю план…'
  return firstUserMessage.value?.text ?? ''
})

function submit(event?: Event) {
  if (event instanceof KeyboardEvent && event.isComposing) return
  const text = draft.value.trim()
  if (!text) {
    send(draft.value)
    return
  }
  send(text)
  draft.value = ''
  nextTick(resizeField)
}

function handleClear() {
  draft.value = ''
  narrowed.value = false
  clear()
  refocus()
  nextTick(resizeField)
}

function handleRestart() {
  draft.value = ''
  narrowed.value = false
  newChat()
  refocus()
  nextTick(resizeField)
}

watch(activeChatId, () => {
  draft.value = ''
  narrowed.value = false
})

watch(activeChatId, () => {
  nextTick(resizeField)
})
</script>

<style scoped lang="scss">
.timi-panel {
  --base-accent: var(--timi-accent, var(--color-accent));
  --accent-ink: lch(from var(--base-accent) calc((60 - l) * infinity) 0 0);
  --adaptive-icon-color: color-mix(in srgb, var(--base-accent) 90%, var(--accent-ink));
  --input-text-ink: lch(from var(--base-accent) calc((50 - l) * infinity) 0 0);

  --card-rim: var(--base-accent);
  --card-rim-soft: color-mix(in srgb, var(--base-accent) 70%, transparent);

  --card-halo-blur: 28px;
  --card-halo-overscan: -4%;
  --card-breath-duration: 16s;
  --card-drift-duration: 22s;

  position: fixed;
  inset-inline: 0;
  inset-block-end: calc(var(--board-tabbar-height) + 3px);
  z-index: 10;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--space-2);
  inline-size: min(100%, 720px);
  margin-inline: auto;
  
  block-size: 40dvh;
  min-block-size: 190px;

  padding: var(--space-3);
  border-radius: var(--radius-agent);
  color: var(--timi-ink, var(--color-text-primary));
  user-select: none;
  touch-action: manipulation;
  overflow: hidden;
  background-color: var(--glass-surface);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  transition: inset-block-end var(--duration-normal) var(--ease-emphasized), block-size var(--duration-normal) var(--ease-emphasized);
  animation: timi-panel-in var(--duration-slow) var(--ease-emphasized);

  &.is-offscreen {
    display: none;
  }


  @include mobile {
    position: fixed;
    inset-inline: 0;
    inset-block-end: calc(
      var(--board-tabbar-height) + var(--space-1) - 1px +
        env(safe-area-inset-bottom, 0px)
    );
    z-index: calc(var(--z-modal) - 1);
    inline-size: min(100%, 720px);
    margin-inline: auto;
    margin-block-end: 0;
    block-size: 40dvh;
    min-block-size: 190px;
    max-block-size: 60dvh;

    &.has-choices {
      block-size: min(60dvh, 560px);
      max-block-size: 60dvh;
    }

    &.is-compact {
      block-size: 20dvh;
      min-block-size: 140px;
    }

    &.is-menu-hidden:not(.is-header-anchored) {
      inset-block-end: 0;
      padding-block-end: calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
      border-end-start-radius: 0;
      border-end-end-radius: 0;
    }

    &.is-keyboard-open.is-menu-hidden:not(.is-header-anchored) {
      inset-block-end: var(--timi-keyboard-inset, 0px);
    }

    &.is-keyboard-open {
      block-size: auto;
      min-block-size: 0;
      max-block-size: none;
      transition: none;
    }

    &.is-compact:has(.timi-panel__applied) {
      block-size: auto;
      max-block-size: 60dvh;
    }

    &.has-choices .timi-panel__applied {
      order: -1;
    }

    .timi-panel__choices {
      flex: 0 0 auto;
      max-block-size: none;
      overflow: visible;
    }

    &.has-choices {
      block-size: auto;
      max-block-size: 60dvh;
      overflow-y: auto;
      overscroll-behavior: contain;

      .timi-panel__choices {
        max-block-size: 34dvh;
      }
    }

    .timi-panel__body {
      flex: 0 0 auto;
      min-block-size: 0;
      margin-block-start: 0;
    }
  }

  &.is-header-anchored {
    inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
    inset-block-end: auto;
    inset-inline-start: auto;
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    inline-size: min(440px, calc(100dvw - var(--space-6)));
    max-inline-size: none;
    block-size: min(70dvh, 640px);
    max-block-size: none;
    margin-inline: 0;

    &.is-compact {
      block-size: auto;
      max-block-size: none;
    }
  }

  &.is-compact {
    block-size: 20dvh;
    min-block-size: 140px;
    max-block-size: min(20dvh, 200px);
  }

  &.has-choices {
    block-size: auto;
    min-block-size: 0;
    max-block-size: min(46dvh, 360px);
  }

  &.is-thinking {
    --card-breath-duration: 7s;
    --card-drift-duration: 11s;
  }

  &::before {
    position: absolute;
    inset: var(--card-halo-overscan);
    z-index: -1;
    content: '';
    pointer-events: none;
    border-radius: inherit;
    filter: blur(var(--card-halo-blur));
    background-repeat: no-repeat;
    background-position: center;
    background-size: 100% 100%;
    animation: timi-card-breath var(--card-breath-duration) ease-in-out infinite;
    background-image:
      linear-gradient(
        180deg,
        var(--card-rim) 0%,
        var(--card-rim-soft) 25%,
        transparent 50%
      ),
      linear-gradient(
        0deg,
        var(--card-rim) 0%,
        var(--card-rim-soft) 25%,
        transparent 50%
      ),
      radial-gradient(
        circle at 50% 50%,
        transparent 0%,
        transparent 28%,
        var(--card-rim-soft) 62%,
        var(--card-rim) 95%
      );
  }

  &::after {
    position: absolute;
    inset: var(--card-halo-overscan);
    z-index: -1;
    content: '';
    pointer-events: none;
    border-radius: inherit;
    filter: blur(var(--card-halo-blur));
    background-repeat: no-repeat;
    background-position: center;
    animation: timi-card-drift var(--card-drift-duration) ease-in-out infinite;
    background-image: radial-gradient(
      circle at 50% 50%,
      transparent 0%,
      transparent 38%,
      var(--card-rim-soft) 72%,
      var(--card-rim) 95%
    );
  }
}

@keyframes timi-panel-in {
  from {
    opacity: 0;
    transform: translateY(var(--space-6));
  }
}

@keyframes timi-card-breath {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.03);
  }
}

@keyframes timi-card-drift {
  0% {
    opacity: 0.85;
    transform: translate3d(-1%, 1%, 0) rotate(-0.5deg);
  }
  50% {
    opacity: 1;
    transform: translate3d(1%, -1%, 0) rotate(0.5deg);
  }
  100% {
    opacity: 0.85;
    transform: translate3d(-1%, 1%, 0) rotate(-0.5deg);
  }
}

.timi-panel__top {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  user-select: none;
  flex-shrink: 0;
}

.timi-panel__choices {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 0 1 auto;
  min-block-size: 0;
  max-block-size: min(52dvh, 420px);
  padding-block: var(--space-1);
  scroll-padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;

  @include hide-scrollbar;
}

.timi-panel__choices-head {
  display: grid;
  gap: var(--space-1);
  padding: 0 var(--space-1) var(--space-1);
}

.timi-panel__choices-question {
  margin: 0;
  color: var(--input-text-ink);
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.timi-panel__choices-hint {
  @include caption-text;
  color: var(--color-text-secondary);
}

.timi-panel__choice {
  @include glass;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--control-height-sm);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-1) 78%, var(--base-accent));
  color: var(--timi-ink, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
  text-align: start;
  white-space: normal;
  overflow: hidden;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:active {
    transform: scale(0.985);
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: var(--adaptive-icon-color);
      background: color-mix(in srgb, var(--color-surface-2) 72%, var(--base-accent));
    }
  }
}

.timi-panel__choice-icon {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--timi-accent, var(--color-accent)) 18%, transparent);
  color: var(--timi-accent, var(--color-accent));
}

.timi-panel__choice-label {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-inline-size: 0;
}


.timi-choice-enter-active {
  transition:
    opacity var(--duration-normal) var(--ease-standard) var(--duration-fast),
    transform var(--duration-normal) var(--ease-standard) var(--duration-fast);
}

.timi-choice-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.timi-choice-enter-from,
.timi-choice-leave-to {
  opacity: 0;
  transform: translateY(var(--space-2));
}

.timi-applied-enter-active {
  transition:
    opacity var(--duration-normal) var(--ease-emphasized) var(--duration-fast),
    transform var(--duration-normal) var(--ease-emphasized) var(--duration-fast);
}

.timi-applied-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard);
}

.timi-applied-enter-from {
  opacity: 0;
  transform: translateY(var(--space-2));
}

.timi-applied-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .timi-choice-enter-active,
  .timi-choice-leave-active,
  .timi-applied-enter-active,
  .timi-applied-leave-active,
  .timi-panel__choice {
    transition: none;
  }
}

.timi-panel__icon {
  color: var(--adaptive-icon-color);
  flex-shrink: 0;

  &--error {
    color: var(--color-error);
  }
}

.timi-panel__round {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-1) 85%, var(--base-accent));
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--color-surface-2) 70%, var(--base-accent));
      border-color: var(--adaptive-icon-color);
    }
  }
}

.timi-panel__status {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  min-inline-size: 0;

  &.is-error .timi-panel__word-text {
    color: var(--color-error);
  }
}

.timi-panel__trail {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  inline-size: 100%;
  block-size: var(--space-1);
  overflow: hidden;

  i {
    inline-size: calc(var(--space-1) / 1.5);
    block-size: calc(var(--space-1) / 1.5);
    border-radius: var(--radius-full);
    background: var(--adaptive-icon-color);
    box-shadow: 0 0 8px color-mix(in srgb, var(--base-accent) 50%, transparent);
  }

  &.is-typing .timi-panel__runner {
    opacity: 1;
    animation: timi-runner calc(var(--duration-slow) * 4) var(--ease-standard) infinite;
  }
}

.timi-panel__runner {
  position: absolute;
  inset-block-start: calc((var(--space-1) - 2px) / 2);
  inset-inline-start: 0;
  inline-size: 40%;
  block-size: 2px;
  background: var(--base-accent);
  opacity: 0;
  box-shadow: 0 0 10px var(--base-accent);
}

@keyframes timi-runner {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(260%);
  }
}

.timi-panel__word {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-inline-size: 0;
  inline-size: 100%;
}

.timi-panel__word-text {
  font-size: var(--text-lg);
  font-weight: var(--weight-medium);
  line-height: 1.2;
  @include text-ellipsis;
  color: var(--input-text-ink);
}

.timi-panel__applied {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  inline-size: 100%;
  flex-shrink: 0;
  padding-inline: var(--space-3);
  text-align: center;
}

.timi-report-sheet {
  position: fixed;
  inset: 0;
  z-index: calc(var(--z-modal, 1000) + 1);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: var(--space-3);
  padding-block-end: max(var(--space-3), env(safe-area-inset-bottom, 0px));
  background: rgb(0 0 0 / 55%);
}

.timi-report-sheet__panel {
  display: flex;
  flex-direction: column;
  inline-size: min(560px, 100%);
  max-block-size: 85dvh;
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-1) 94%, var(--base-accent));
  color: var(--color-text-primary);
}

.timi-report-sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-block-end: 1px solid var(--ui-border);
}

.timi-report-sheet__title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
}

.timi-report-sheet__close,
.timi-report-sheet__undo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--touch-target);
  block-size: var(--touch-target);
  padding: 0;
  border: 1px solid var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.timi-report-sheet__list {
  display: grid;
  gap: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: var(--space-2) var(--space-3) var(--space-4);
}

.timi-report-sheet__row {
  display: grid;
  grid-template-columns: var(--space-7) minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface-2) 82%, transparent);

  &.is-warn {
    color: var(--color-warning);
  }
}

.timi-report-sheet__icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
}

.timi-report-sheet__text {
  min-inline-size: 0;
  overflow-wrap: break-word;
  line-height: var(--leading-normal);
}

.timi-report-sheet__undo {
  inline-size: var(--space-8);
  block-size: var(--space-8);
  margin-block-start: calc(var(--space-1) * -1);
}

.timi-report-sheet-enter-active,
.timi-report-sheet-leave-active {
  transition:
    opacity var(--duration-normal) var(--ease-standard),
    transform var(--duration-normal) var(--ease-standard);
}

.timi-report-sheet-enter-from,
.timi-report-sheet-leave-to {
  opacity: 0;
  transform: translateY(var(--space-4));
}

@media (prefers-reduced-motion: reduce) {
  .timi-report-sheet-enter-active,
  .timi-report-sheet-leave-active {
    transition: none;
  }
}

.timi-panel__applied-item {
  @include glass;
  @include meta-text;
  display: grid;
  grid-template-columns: var(--space-7) minmax(0, 1fr) var(--space-7);
  align-items: center;
  gap: var(--space-1);
  inline-size: 100%;
  padding-block: var(--space-1);
  padding-inline: var(--space-3);
  border-radius: var(--radius-full);
  color: var(--input-text-ink);
  font-weight: var(--weight-semibold);

  &.is-warn {
    color: var(--color-warning);
  }
}

.timi-panel__applied-icon {
  display: grid;
  place-items: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
}

.timi-panel__applied-text {
  min-inline-size: 0;
  overflow-wrap: break-word;
  text-align: start;
}

.timi-panel__applied-more {
  border: 0;
  background: transparent;
  font: inherit;
  cursor: pointer;
  color: color-mix(in srgb, var(--input-text-ink) 72%, transparent);
}

.timi-panel__undo {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  justify-self: end;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color) 45%, transparent);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--glass-surface) 55%, transparent);
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    border-color var(--duration-fast) var(--ease-standard);

  &::before {
    content: '';
    position: absolute;
    inset: calc((var(--space-6) - var(--touch-target)) / 2);
  }

  &:focus-visible {
    outline: 2px solid var(--adaptive-icon-color);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background: color-mix(in srgb, var(--base-accent) 12%, transparent);
      border-color: var(--adaptive-icon-color);
    }
  }
}

.timi-panel__undo-icon {
  flex-shrink: 0;
}

.timi-panel__body {
  display: flex;
  flex: 1;
  align-items: flex-end;
  gap: var(--space-2);
  min-block-size: 0;
  margin-block-start: auto;
}

.timi-panel__input {
  box-sizing: border-box;
  flex: 1;
  min-inline-size: 0;
  min-block-size: var(--touch-target);
  max-block-size: calc(var(--touch-target) * 3.5);
  padding-block: var(--space-2);
  padding-inline: var(--space-2) 0;
  border: none;
  background: transparent;
  color: var(--input-text-ink);
  font: inherit;
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  resize: none;
  overflow-y: auto;
  overflow-wrap: break-word;
  touch-action: manipulation;

  &::placeholder {
    color: color-mix(in srgb, var(--input-text-ink) 55%, transparent);
    font-size: var(--text-md);
  }
}

.timi-panel__send {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-12);
  block-size: var(--space-12);
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--base-accent) 60%, transparent);
  border-radius: var(--radius-full);
  background-color: var(--base-accent);
  cursor: pointer;
  touch-action: manipulation;
  user-select: none;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    opacity var(--duration-fast) var(--ease-standard);

  &:focus-visible {
    outline: 2px solid var(--input-text-ink);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.35;
    cursor: not-allowed;
    background-color: color-mix(in srgb, var(--base-accent) 40%, var(--color-surface-1));
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      filter: brightness(1.1);
    }
  }
}

.timi-panel__send--cancel {
  background: color-mix(in srgb, var(--color-text-primary) 16%, transparent);
  color: var(--color-text-primary);
}

.timi-panel__send-icon {
  color: var(--input-text-ink);
  flex-shrink: 0;
}

@media (prefers-reduced-motion: reduce) {
  .timi-panel {
    animation: none;
  }

  .timi-panel::before,
  .timi-panel::after {
    animation: none;
  }

  .timi-panel.is-compact {
    transition: none;
  }

  .timi-panel__trail.is-typing .timi-panel__runner {
    animation: none;
    transform: none;
    inline-size: 100%;
  }
}

@include desktop {
  .timi-panel,
  .timi-panel.is-compact,
  .timi-panel.is-menu-hidden {
    position: relative;
    inset: auto;
    inline-size: auto;
    margin-inline: 0;
    block-size: auto;
    min-block-size: 0;
    max-block-size: none;
    border-radius: calc(var(--radius-lg) + var(--space-2)) calc(var(--radius-lg) + var(--space-2)) 0 0;
    border-block-start: 1px solid color-mix(in srgb, var(--base-accent) 25%, transparent);
  }

  .timi-panel.is-header-anchored,
  .timi-panel.is-header-anchored.is-compact {
    position: fixed;
    inset-block-start: calc(var(--overlay-offset-top) + env(safe-area-inset-top, 0px));
    inset-block-end: auto;
    inset-inline-start: auto;
    inset-inline-end: max(var(--space-3), env(safe-area-inset-right, 0px));
    inline-size: min(440px, calc(100dvw - var(--space-6)));
    block-size: min(70dvh, 640px);
    max-block-size: none;
    margin-inline: 0;
    border-radius: var(--radius-agent);
    border-block-start: 1px solid color-mix(in srgb, var(--base-accent) 25%, transparent);
  }
}
</style>