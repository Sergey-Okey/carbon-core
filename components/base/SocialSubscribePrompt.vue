<template>
  <Transition name="social-prompt">
    <aside
      v-if="visible"
      class="social-prompt"
      aria-label="Подписка на соцсети COF Board"
    >
      <p class="social-prompt__text">Подпишитесь на нас в соцсетях</p>

      <SocialLinks :ids="channels" label="COF Board в соцсетях" />

      <button
        class="social-prompt__close"
        type="button"
        aria-label="Скрыть приглашение подписаться"
        @click="dismiss"
      >
        <X :size="14" aria-hidden="true" />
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

const visible = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

const channels = computed(() => props.channels ?? SOCIAL_PROMPT_CHANNELS)

function wasDismissed() {
  try {
    return localStorage.getItem(props.storageKey) === '1'
  } catch {
    // Приватный режим: показываем плашку, но не запоминаем отказ.
    return false
  }
}

function dismiss() {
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
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeydown)
})

// Согласие ответили позже паузы — показываем плашку сразу после ответа.
watch(consentStatus, (status) => {
  if (status !== 'pending' && !visible.value) schedule()
})

defineExpose({ dismiss })
</script>

<style scoped lang="scss">
.social-prompt {
  @include glass;

  position: fixed;
  inset-block-end: var(--board-dock-end);
  inset-inline-start: var(--space-4);
  z-index: var(--z-sticky);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  box-sizing: border-box;
  max-inline-size: min(360px, calc(100dvw - 2 * var(--space-4)));
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-bg) 82%, transparent);
  box-shadow: var(--shadow-sm);
  color: var(--color-text-primary);

  @supports not (
    (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))
  ) {
    background: var(--glass-surface-strong);
  }
}

.social-prompt__text {
  flex: 1 1 auto;
  min-inline-size: 0;
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

// Две иконки — в один ряд, без подписей: подпись даёт aria-label ссылки.
.social-prompt :deep(.social-links__list) {
  flex-wrap: nowrap;
  gap: var(--space-2);
}

.social-prompt :deep(.social-links__link) {
  width: var(--space-9);
  height: var(--space-9);
}

// Крестик — не главное действие плашки, но зона касания остаётся честной: 32×32.
.social-prompt__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: var(--space-8);
  height: var(--space-8);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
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
  transform: translateY(var(--space-3));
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
