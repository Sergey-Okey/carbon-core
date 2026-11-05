<template>
  <div class="agent-chats" role="group" aria-label="Список чатов">
    <button
      v-for="chat in chats"
      :key="chat.id"
      type="button"
      class="agent-chat-tab"
      :class="{ active: chat.id === activeId }"
      :aria-current="chat.id === activeId ? 'true' : undefined"
      :disabled="disabled"
      @click="emit('select', chat.id)"
    >
      <span class="agent-chat-tab__title">{{ chat.title }}</span>
    </button>
  </div>
</template>

<script setup lang="ts">
import type { AiChat } from '~/types/ai.types'

// Лента чатов: группа с aria-current, не фальшивый tablist. Ряд живёт вторым
// блоком визуально (порядок задаёт панель через flex order), поэтому order: 2.
defineProps<{
  chats: AiChat[]
  activeId: string
  disabled: boolean
}>()

const emit = defineEmits<{
  (e: 'select', chatId: string): void
}>()
</script>

<style scoped lang="scss">
.agent-chats {
  position: relative;
  z-index: 1;
  order: 2;
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--panel-padding) var(--space-2);
  overflow-x: auto;
  overscroll-behavior-x: contain;

  @include hide-scrollbar;
}

.agent-chat-tab {
  flex: 0 0 auto;
  max-width: 11rem;
  min-width: 0;
  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-2) 55%, transparent);

  // Неактивная вкладка — вторичный текст на просветлённой подложке: в тёмной
  // теме --color-text-secondary даёт 4.65:1 на десктопе и 4.32:1 в шторке.
  // Микс двух существующих токенов (70 % secondary + 30 % primary) поднимает
  // инк до 5.9:1 в худшем просвете; в светлой теме контраст тоже растёт.
  color: color-mix(in srgb, var(--color-text-secondary) 70%, var(--color-text-primary));
  font: inherit;
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
    color: var(--color-text-primary);
  }

  &.active {
    border-color: color-mix(in srgb, var(--color-accent) 45%, transparent);
    background: color-mix(in srgb, var(--color-accent) 14%, var(--color-surface-2));
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.agent-chat-tab__title {
  display: block;

  @include text-ellipsis;
}

@include mobile {
  // Переключение чатов — контрол пальца: не меньше 44 px.
  .agent-chat-tab {
    min-height: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .agent-chat-tab {
    transition: none;
  }
}
</style>
