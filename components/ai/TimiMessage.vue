<template>
  <div
    class="timi-message"
    :class="`timi-message--${message.role}`"
    :aria-label="message.role === 'agent' ? 'Ответ Тими' : 'Ваше сообщение'"
  >
    <!-- Подпись только у ответов Тими -->
    <span v-if="message.role === 'agent'" class="timi-message__sign">Тими</span>
    <p v-if="message.text" class="timi-message__bubble">{{ message.text }}</p>

    <!-- Уточняющий вопрос: варианты живут в панели ввода, а не в ленте -->
    <p v-if="showQuestion" class="timi-message__question">{{ message.question }}</p>


    <!-- Источник: агент проверил данные в интернете -->
    <p v-if="message.searched" class="timi-message__search">
      Смотрел в интернете: {{ message.searched }}
    </p>
  </div>
</template>

<script setup lang="ts">
import type { TimiMessage as TimiMessageModel } from '~/composables/useTimi'

const props = defineProps<{
  message: TimiMessageModel
}>()

/** Вопрос не повторяем, если модель уже задала его в тексте ответа. */
const showQuestion = computed(() => {
  const question = (props.message.question || '').trim()
  if (!question) return false
  const text = (props.message.text || '').toLowerCase().replace(/\s+/g, ' ')
  return !text.includes(question.toLowerCase().replace(/\s+/g, ' '))
})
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


  // Уже выполненные действия — тонкой строкой под ответом
  &__actions {
    @include meta-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: color-mix(in srgb, var(--color-success) 85%, var(--color-text-primary));
  }

  // Источник из интернета — приглушённо, чтобы не спорить с ответом
  &__search {
    @include meta-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: var(--color-text-muted);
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
