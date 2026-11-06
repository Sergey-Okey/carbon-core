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
// блоком панели и в DOM, и в порядке фокуса (вид снимка 06.10).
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
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  padding: 0 var(--space-4) var(--space-2);
  overflow-x: auto;
  overscroll-behavior-x: contain;

  @include hide-scrollbar;
}

.agent-chat-tab {
  // Вкладки чатов — пилюли на surface-1: активная подсвечена акцентом,
  // как в снимке 06.10. Вторичные ступени — обычные ступени текста.
  flex: 0 0 auto;
  max-width: 9.5rem;
  min-width: 0;
  min-height: var(--control-height-sm);
  padding: var(--space-1) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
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
    border-color: color-mix(in srgb, var(--accent) 30%, transparent);
    color: var(--color-text-primary);
  }

  &.active {
    background: color-mix(in srgb, var(--accent) 14%, var(--color-surface-1));
    color: var(--color-text-primary);
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }
}

.agent-chat-tab__title {
  display: block;
  min-width: 0;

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
