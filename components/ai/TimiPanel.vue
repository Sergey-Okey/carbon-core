<template>
  <!-- Из шапки панель телепортируется в body: иначе backdrop-filter хаба
  делает fixed относительным хабу и панель уезжает в его координаты. -->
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
    }"
    @touchstart.passive="onTouchStart"
    @touchend.passive="onTouchEnd"
  >
    <!-- Варианты ответа живут в панели, пока человек не выберет или не напишет:
    иконки на это время уступают место, затем возвращаются. -->
    <Transition name="timi-choice" mode="out-in">
      <div
        v-if="hasChoices"
        key="choices"
        class="timi-panel__choices"
        role="group"
        aria-label="Варианты ответа"
      >
        <button
          v-for="option in pendingOptions"
          :key="option"
          type="button"
          class="timi-panel__choice"
          @click.stop="choose(option)"
        >
          {{ option }}
        </button>
      </div>

      <!-- Верхний ряд: новый чат слева, тема диалога в центре, очистить справа -->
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

    <!-- Что агент уже сделал — в панели, а не в ленте. -->
    <div v-if="appliedActions.length" class="timi-panel__applied" aria-live="polite">
      <span v-for="item in appliedActions" :key="item" class="timi-panel__applied-item">
        ✓ {{ item }}
      </span>
    </div>

    <!-- Тело — поле ввода; отправка прижата к его нижней кромке -->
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
        @keydown.enter.exact.prevent="submit"
      />
      <button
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
</template>

<script setup lang="ts">
import { AlertCircle, ArrowUp, Eraser, Plus } from 'lucide-vue-next'
import { TIMI_ERROR_TOPIC } from '~/composables/useTimi'

const { send, clear, newChat, messages, status, activeChatId, pendingOptions, askOption, buildingPlan, appliedActions } = useTimi()
const uiStore = useUIStore()

const draft = ref('')
const fieldEl = ref<HTMLTextAreaElement | null>(null)
const narrowed = ref(false)

// Свайп по панели прячет и возвращает нижнее меню. Жест не должен
// превращаться в клик по навигации — для этого глушим событие и держим флаг.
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

  // Горизонтальный жест не перехватываем — он принадлежит ленте.
  if (Math.abs(dx) >= Math.abs(dy)) return

  const threshold = swipeThreshold()
  if (Math.abs(dy) < threshold) return

  // Жест случился: клик после него не должен улетать в меню.
  swipeMoved = true
  event.preventDefault()

  if (dy < 0) {
    uiStore.setMobileMenuHidden(false)
  } else {
    uiStore.setMobileMenuHidden(true)
  }
}

// Пока агент ждёт выбор, в панели живут варианты, а иконки уступают им место.
const hasChoices = computed(() => pendingOptions.value.length > 0)

// На страницах, кроме доски, панель открывают из шапки: встаёт под кнопкой справа.
const route = useRoute()
const isHeaderAnchored = computed(() => route.path !== '/')
const { isMobile } = useMobileLayout()
// Хаб живёт в секции «Доска»; панель вне её не должна висеть поверх других
// экранов, а до конца загрузочной анимации её вообще не показываем.
const { launchReady } = useLaunchGate()
const boardVisible = computed(
  () => launchReady.value && (isHeaderAnchored.value || uiStore.activeNav === 'board'),
)

function choose(option: string) {
  draft.value = ''
  askOption(option)
}

// ── Единый источник правды ────────────────────────────────────────────────
const isCompact = computed(() => narrowed.value || messages.value.length > 0)
const isRestartDisabled = computed(() => messages.value.length === 0 && draft.value === '')
const isClearDisabled = computed(() => messages.value.length === 0)
const isSendDisabled = computed(() => !draft.value.trim() && status.value !== 'error')

// ── Фокус ─────────────────────────────────────────────────────────────────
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

// ── Авторост textarea (до ~3.5 строк) ─────────────────────────────────────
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

// ── Тема / статус: до первого сообщения заголовок пуст ────────────────────
const firstUserMessage = computed(() =>
  messages.value.find((message) => message.role === 'user'),
)
const hasTopic = computed(() => Boolean(firstUserMessage.value))

const topic = computed(() => {
  if (status.value === 'error') return TIMI_ERROR_TOPIC
  if (buildingPlan.value) return 'Строю план…'
  return firstUserMessage.value?.text ?? ''
})

// ── Отправка ──────────────────────────────────────────────────────────────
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
  // Раунд 9 (тикет 0013): «плюс» заводит новый чат, старый остаётся в ленте.
  newChat()
  refocus()
  nextTick(resizeField)
}

watch(activeChatId, () => {
  draft.value = ''
  narrowed.value = false
})

watch(activeChatId, () => {
  // Переключение между чатами не поднимает клавиатуру: поле не фокусируем.
  // Поле всё равно одно и то же, а resizeField убирает остаток высоты после
  // сброса черновика. Клавиатуру вызывают только осознанные «плюс» и
  // «очистить» (handleRestart / handleClear зовут refocus сами).
  nextTick(resizeField)
})
</script>

<style scoped lang="scss">
.timi-panel {
  // ── Динамический акцент и адаптированный контраст ─────────────────────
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

  // Панель не липнет к таббару: оставляем зазор и срезаем высоту на его величину.
  // Мобилка: с видимым меню — 3px от него (их даёт сам хаб), со свёрнутым —
  // вплотную к низу. Высота — по контенту: без пустого поля между кнопками
  // и вводом.
  &.is-offscreen {
    display: none;
  }


  @include mobile {
    position: fixed;
    inset-inline: 0;
    // Отступ считаем от меню и учитываем safe-area iPhone: сама панель
    // подстраивается, меню не трогаем.
    inset-block-end: calc(
      var(--board-tabbar-height) + var(--space-1) - 1px +
        env(safe-area-inset-bottom, 0px)
    );
    z-index: var(--z-dropdown);
    inline-size: min(100%, 720px);
    margin-inline: auto;
    margin-block-end: 0;
    // Пустой чат — прежняя высокая панель, диалог — компактная.
    // С вариантами ответа панель растёт до 60% экрана, а не обрезает их.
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

    // Меню спрятано — панель прижата к низу, но safe-area оставляем.
    &.is-menu-hidden {
      inset-block-end: env(safe-area-inset-bottom, 0px);
    }

    .timi-panel__body {
      flex: 1 1 auto;
      margin-block-start: 0;
    }
  }

  &.is-menu-hidden {
    inset-block-end: var(--space-2);
  }

  // Кроме доски панель открывают из шапки: охватывает почти весь экран,
  // с отступами по краям, и не жмётся в угол.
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

  // Вопрос с вариантами: панель раскрывается под кнопки, иконки уступают им
  // место. После выбора класс снимается и панель возвращается к 20dvh.
  &.has-choices {
    block-size: auto;
    min-block-size: 0;
    max-block-size: min(46dvh, 360px);
  }

  &.is-thinking {
    --card-breath-duration: 7s;
    --card-drift-duration: 11s;
  }

  // Контурный градиент панели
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

// Варианты ответа: колонка кнопок внутри панели. Радиус кнопки — вложенный от
// радиуса панели (44) минус её паддинг (12): 32px, углы концентрические.
.timi-panel__choices {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 0 1 auto;
  min-block-size: 0;
  max-block-size: min(52dvh, 420px);
  // Верхний и нижний отступы: первый и последний вариант не липнут к краю.
  padding-block: var(--space-1);
  scroll-padding-block: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;

  @include hide-scrollbar;
}

.timi-panel__choice {
  display: block;
  inline-size: 100%;
  min-block-size: calc(var(--touch-target) + var(--space-2));
  padding: var(--space-3) var(--space-4);
  border: 1px solid color-mix(in srgb, var(--adaptive-icon-color) 42%, transparent);
  border-radius: calc(var(--radius-agent) - var(--space-3));
  background: color-mix(in srgb, var(--color-surface-1) 78%, var(--base-accent));
  color: var(--timi-ink, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-md);
  line-height: var(--leading-normal);
  text-align: start;
  // Две строки вместо обрезки в одну: длинные ответы читаются целиком.
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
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

.timi-choice-enter-active,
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

@media (prefers-reduced-motion: reduce) {
  .timi-choice-enter-active,
  .timi-choice-leave-active,
  .timi-panel__choice {
    transition: none;
  }
}

// Обычные иконки
.timi-panel__icon {
  color: var(--adaptive-icon-color);
  flex-shrink: 0;

  &--error {
    color: var(--color-error);
  }
}

// Кнопки управления (плюс / очистить)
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

// ── Адаптированные точки индикатора загрузки («многоточие») ───────────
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
    // Точки теперь используют адаптированный сочный цвет акцента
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

// ── Название чата: крупное, но не жирное (medium) ─────────────────────
.timi-panel__word-text {
  font-size: var(--text-lg);
  font-weight: var(--weight-medium);
  line-height: 1.2;
  @include text-ellipsis;
  color: var(--input-text-ink);
}

.timi-panel__applied {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  padding-inline: var(--space-1);
}

.timi-panel__applied-item {
  @include meta-text;
  color: color-mix(in srgb, var(--color-success) 85%, var(--color-text-primary));
}

.timi-panel__body {
  display: flex;
  flex: 1;
  align-items: flex-end;
  gap: var(--space-2);
  min-block-size: 0;
  margin-block-start: auto;
}

// Текст ввода и подсказка
.timi-panel__input {
  box-sizing: border-box;
  flex: 1;
  min-inline-size: 0;
  min-block-size: var(--touch-target);
  max-block-size: calc(var(--touch-target) * 3.5);
  // Многострочный текст идёт ровными строками: отступы, а не line-height 44px.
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

// Кнопка отправки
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

.timi-panel__send-icon {
  color: var(--input-text-ink);
  flex-shrink: 0;
}

@media (prefers-reduced-motion: reduce) {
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

// ── Десктоп (тикет 0020) ──────────────────────────────────────────────────
// Панель перестаёт быть отдельным плавающим слоем: она встроена нижней
// частью в карточку хаба. 40dvh/20dvh высоты убираются, живое акцентное
// halo остаётся только на панели (position: relative держит псевдоэлементы
// при панели, а не при стакане). Стекло мобильной панели — фон 72% +
// blur/saturate — сохраняется: доска под композером размывается.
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
    // Верхние углы — как радиус стакана модалки; нижние обрезаны её
    // overflow: hidden, панель стоит в край.
    border-radius: calc(var(--radius-lg) + var(--space-2)) calc(var(--radius-lg) + var(--space-2)) 0 0;
    border-block-start: 1px solid color-mix(in srgb, var(--base-accent) 25%, transparent);
  }

  // Из шапки панель снова отдельный слой: стоит в углу у кнопки, а не в хабе.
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