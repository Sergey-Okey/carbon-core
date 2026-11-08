<template>
  <div
    class="timi-message"
    :class="`timi-message--${message.role}`"
    :aria-label="message.role === 'agent' ? 'Ответ Тими' : 'Ваше сообщение'"
  >
    <!-- Подпись только у ответов Тими -->
    <span v-if="message.role === 'agent'" class="timi-message__sign">Тими</span>
    <p v-if="message.text" class="timi-message__bubble">{{ message.text }}</p>

    <!-- Уточняющий вопрос агента: варианты — настоящие кнопки выбора -->
    <p v-if="message.question" class="timi-message__question">{{ message.question }}</p>
    <div
      v-if="message.options?.length"
      class="timi-message__options"
      role="group"
      aria-label="Варианты ответа"
    >
      <button
        v-for="option in message.options"
        :key="option"
        type="button"
        class="timi-message__option"
        @click="emit('select', option)"
      >
        {{ option }}
      </button>
    </div>

    <!-- Что агент уже сделал в рабочем пространстве -->
    <p v-if="message.actions?.length" class="timi-message__actions">
      {{ message.actions.join(' · ') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import type { TimiMessage as TimiMessageModel } from '~/composables/useTimi'

defineProps<{
  message: TimiMessageModel
}>()

const emit = defineEmits<{
  (e: 'select', option: string): void
}>()
</script>

<style scoped lang="scss">
.timi-message {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  // Пузыри не растянуты на всю ленту: потолок 85% (замок раунда 14)
  max-inline-size: 85%;

  &--agent {
    align-self: flex-start;
  }

  &--user {
    align-self: flex-end;
  }

  &__bubble {
    @include body-text;
    @include glass;
    margin: 0;
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-md);
    color: var(--timi-ink, var(--color-text-primary));
    // Длинные URL / токены без пробелов
    overflow-wrap: anywhere;
    word-break: normal;
  }

  // Сообщения пользователя — чуть плотнее и с лёгким акцентом
  &--user &__bubble {
    background: color-mix(
      in srgb,
      var(--timi-accent, var(--color-accent)) 14%,
      var(--glass-surface)
    );
  }

  &__sign {
    @include meta-text;
    margin-block-end: 2px;
    padding-inline: var(--space-3);
    color: var(--timi-ink, var(--color-text-secondary));
    opacity: 0.55;
  }

  // Уточняющий вопрос агента и кнопки выбора
  &__question {
    @include body-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: var(--timi-ink, var(--color-text-primary));
  }

  &__options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-inline: var(--space-1);
  }

  &__option {
    flex: 0 0 auto;
    min-block-size: var(--control-height-sm);
    padding: var(--space-1) var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-full);
    background: var(--glass-surface);
    color: var(--timi-ink, var(--color-text-primary));
    font: inherit;
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
    cursor: pointer;
    transition:
      border-color var(--transition-standard),
      background var(--transition-standard);

    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
      background: color-mix(in srgb, var(--color-accent) 10%, var(--glass-surface));
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: 2px;
    }

    @include mobile {
      min-block-size: var(--touch-target);
    }
  }

  // Уже выполненные действия — тонкой строкой под ответом
  &__actions {
    @include meta-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: color-mix(in srgb, var(--color-success) 85%, var(--color-text-primary));
  }
}

// Десктоп (тикет 0020): в карточке Тими текст диалога крупнее — 18px
// (--text-lg) вместо базового body-text.
@include desktop {
  .timi-message__bubble {
    font-size: var(--text-lg);
  }
}
</style>
