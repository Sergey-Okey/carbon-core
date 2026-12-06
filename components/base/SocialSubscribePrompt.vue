<template>
  <Transition name="social-prompt">
    <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -->
    <aside
      v-if="visible"
      ref="panelRef"
      class="social-prompt"
      role="dialog"
      aria-modal="false"
      aria-label="Подписка на соцсети COF Board"
      @mouseenter="pauseAuto"
      @mouseleave="resumeAuto"
      @focusin="pauseAuto"
      @focusout="onFocusOut"
    >
      <p class="social-prompt__text">Подпишитесь на нас в соцсетях</p>

      <SocialLinks :ids="channels" tone="brand" label="COF Board в соцсетях" />

      <button
        class="social-prompt__close"
        type="button"
        aria-label="Скрыть приглашение подписаться"
        @click="dismiss"
      >
        <X :size="16" aria-hidden="true" />
      </button>
    </aside>
  </Transition>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { X } from 'lucide-vue-next'
import {
  SOCIAL_PROMPT_CHANNELS,
  SOCIAL_PROMPT_STORAGE_KEY,
  type SocialChannelId,
} from '~/utils/socialLinks'

const props = withDefaults(
  defineProps<{
    /** Пауза перед показом: человек успевает увидеть экран, а не плашку. */
    delay?: number
    channels?: SocialChannelId[]
    storageKey?: string
  }>(),
  {
    delay: 6000,
    channels: undefined,
    storageKey: SOCIAL_PROMPT_STORAGE_KEY,
  }
)

const { consentStatus } = useAnalytics()

// Как у тоста: приглашение живёт ограниченное время и не требует действия.
const AUTO_DISMISS_MS = 12000
const visible = ref(false)
const paused = ref(false)
const panelRef = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let autoTimer: ReturnType<typeof setTimeout> | undefined

const channels = computed(() => props.channels ?? SOCIAL_PROMPT_CHANNELS)

function wasDismissed() {
  try {
    return localStorage.getItem(props.storageKey) === '1'
  } catch {
    // Приватный режим: показываем плашку, но не запоминаем отказ.
    return false
  }
}

function clearAutoTimer() {
  clearTimeout(autoTimer)
  autoTimer = undefined
}

// Тихий уход по таймеру: приглашение не считается отказом и не пишется в хранилище.
function hide() {
  clearAutoTimer()
  visible.value = false
}

function startAutoTimer() {
  clearAutoTimer()
  if (!visible.value || paused.value) return
  autoTimer = setTimeout(hide, AUTO_DISMISS_MS)
}

function pauseAuto() {
  paused.value = true
  clearAutoTimer()
}

// Возврат к чтению ставит таймер заново на полный срок — простая и предсказуемая модель.
function resumeAuto() {
  paused.value = false
  startAutoTimer()
}

function onFocusOut(event: FocusEvent) {
  const host = event.currentTarget as Node | null
  const next = event.relatedTarget as Node | null
  if (host && next && host.contains(next)) return
  resumeAuto()
}

function dismiss() {
  clearAutoTimer()
  visible.value = false
  try {
    localStorage.setItem(props.storageKey, '1')
  } catch {
    // См. выше: без хранилища отказ живёт до перезагрузки.
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') dismiss()
}

// Промо немодальное: клик вне панели закрывает его, но не съедает клик по странице.
function onPointerDown(event: PointerEvent) {
  if (!visible.value) return
  const target = event.target as Node | null
  if (target && panelRef.value?.contains(target)) return
  dismiss()
}

function schedule() {
  clearTimeout(timer)
  if (wasDismissed() || visible.value) return

  timer = setTimeout(() => {
    // Баннер cookie решает свою задачу первым: пока он на экране, ничего не всплывает.
    if (consentStatus.value === 'pending') return
    visible.value = true
  }, props.delay)
}

onMounted(() => {
  if (typeof window === 'undefined') return
  schedule()
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onPointerDown)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  clearAutoTimer()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown)
    document.removeEventListener('pointerdown', onPointerDown)
  }
})

// Появилось — запускаем автоскрытие; ушло любым путём — снимаем таймер.
watch(visible, (isVisible) => {
  if (isVisible) startAutoTimer()
  else clearAutoTimer()
})

// Согласие ответили позже паузы — показываем плашку сразу после ответа.
watch(consentStatus, (status) => {
  if (status !== 'pending' && !visible.value) schedule()
})

defineExpose({ dismiss })
</script>

<style scoped lang="scss">
.social-prompt {
  @include surface-panel;

  position: fixed;
  inset-block-start: calc(var(--app-main-pad-top, 0px) + var(--space-4));
  inset-inline-end: max(var(--space-4), env(safe-area-inset-right, 0px));
  z-index: var(--z-toast);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  box-sizing: border-box;
  inline-size: min(420px, calc(100dvw - var(--space-8)));
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-md);
  color: var(--color-text-primary);

  @include mobile {
    inset-block-start: var(
      --app-main-pad-top,
      calc(env(safe-area-inset-top, 0px) + var(--space-11) + var(--space-4))
    );
    inset-block-end: auto;
    inset-inline: var(--space-3);
    inline-size: auto;
  }
}

.social-prompt__text {
  flex: 1 1 auto;
  min-inline-size: 0;
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

// Две иконки — в один ряд, без подписей: подпись даёт aria-label ссылки.
// Размер круга и глифа — как у значка тоста: 36px / 20px (--space-9 / --space-5).
.social-prompt :deep(.social-links__list) {
  flex: 0 0 auto;
  flex-wrap: nowrap;
  gap: var(--space-2);
}

.social-prompt :deep(.social-links__link) {
  inline-size: var(--space-9);
  block-size: var(--space-9);
}

.social-prompt :deep(.social-links__link svg) {
  inline-size: var(--space-5);
  block-size: var(--space-5);
}

// Крестик — как в тосте: круглый, вторичный цвет, акцентный фон на наведении.
.social-prompt__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  inline-size: var(--space-8);
  block-size: var(--space-8);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
  }
}

.social-prompt-enter-active,
.social-prompt-leave-active {
  transition:
    opacity var(--transition-emphasized),
    transform var(--transition-emphasized);
}

.social-prompt-enter-from,
.social-prompt-leave-to {
  opacity: 0;
  transform: translateX(18px);
}

@media (prefers-reduced-motion: reduce) {
  .social-prompt-enter-active,
  .social-prompt-leave-active {
    transition: opacity var(--transition-standard);
  }

  .social-prompt-enter-from,
  .social-prompt-leave-to {
    transform: none;
  }
}
</style>
