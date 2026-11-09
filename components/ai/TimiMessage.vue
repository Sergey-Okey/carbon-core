<template>
  <div
    class="timi-message"
    :class="`timi-message--${message.role}`"
    :aria-label="message.role === 'agent' ? 'Ответ Тими' : 'Ваше сообщение'"
  >
    <!-- Подпись только у ответов Тими -->
    <span v-if="message.role === 'agent'" class="timi-message__sign">
      <TimiAvatar :size="16" />
      Тими
    </span>

    <!-- Режим правки: своё сообщение можно исправить и отправить заново -->
    <form v-if="editing" class="timi-message__edit" @submit.prevent="submitEdit">
      <textarea
        v-model="draft"
        class="timi-message__edit-field"
        rows="2"
        aria-label="Изменить сообщение"
        @keydown.esc.prevent="cancelEdit"
      />
      <div class="timi-message__edit-actions">
        <button type="button" class="timi-message__edit-cancel" @click="cancelEdit">
          Отмена
        </button>
        <button type="submit" class="timi-message__edit-save" :disabled="!draft.trim()">
          Отправить
        </button>
      </div>
    </form>

    <p v-else-if="message.text" class="timi-message__bubble">{{ message.text }}</p>

    <!-- Уточняющий вопрос: варианты живут в панели ввода, а не в ленте -->
    <p v-if="showQuestion" class="timi-message__question">{{ message.question }}</p>

    <!-- Источник: агент проверил данные в интернете -->
    <p v-if="message.searched" class="timi-message__search">
      Смотрел в интернете: {{ message.searched }}
    </p>

    <div v-if="!editing" class="timi-message__tools">
      <button
        v-if="message.role === 'user'"
        type="button"
        class="timi-message__tool"
        aria-label="Изменить сообщение"
        @click="startEdit"
      >
        <Pencil :size="13" aria-hidden="true" />
      </button>
      <button
        v-if="canRetry"
        type="button"
        class="timi-message__tool"
        aria-label="Повторить ответ"
        :disabled="disabled"
        @click="emit('retry')"
      >
        <RotateCcw :size="13" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Pencil, RotateCcw } from 'lucide-vue-next'
import type { TimiMessage as TimiMessageModel } from '~/composables/useTimi'

const props = defineProps<{
  message: TimiMessageModel
  canRetry?: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'edit', id: string, text: string): void
  (event: 'retry'): void
}>()

const editing = ref(false)
const draft = ref('')

/** Вопрос не повторяем, если модель уже задала его в тексте ответа. */
const showQuestion = computed(() => {
  const question = (props.message.question || '').trim()
  if (!question) return false
  const text = (props.message.text || '').toLowerCase().replace(/\s+/g, ' ')
  return !text.includes(question.toLowerCase().replace(/\s+/g, ' '))
})

function startEdit() {
  draft.value = props.message.text
  editing.value = true
}

function cancelEdit() {
  editing.value = false
}

function submitEdit() {
  const text = draft.value.trim()
  if (!text) return
  editing.value = false
  emit('edit', props.message.id, text)
}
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
    align-items: flex-end;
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
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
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

  // Кнопки «изменить» и «повторить» — тихие, появляются у пузыря
  &__tools {
    display: inline-flex;
    gap: var(--space-1);
    padding-inline: var(--space-1);
    opacity: 0.5;
    transition: opacity var(--transition-standard);

    &:hover,
    &:focus-within {
      opacity: 1;
    }
  }

  &__tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--space-6);
    block-size: var(--space-6);
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--timi-ink, var(--color-text-secondary));
    cursor: pointer;

    &:hover,
    &:focus-visible {
      color: var(--timi-ink, var(--color-text-primary));
      background: color-mix(in srgb, var(--timi-ink, var(--color-text-primary)) 8%, transparent);
    }

    &:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }
  }

  // Правка сообщения: поле и две кнопки
  &__edit {
    display: grid;
    gap: var(--space-2);
    inline-size: min(100%, 420px);
  }

  &__edit-field {
    @include body-text;
    box-sizing: border-box;
    inline-size: 100%;
    padding: var(--space-2) var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--glass-surface) 92%, transparent);
    color: var(--timi-ink, var(--color-text-primary));
    font: inherit;
    line-height: var(--leading-normal);
    resize: vertical;
  }

  &__edit-actions {
    display: inline-flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  &__edit-cancel,
  &__edit-save {
    min-block-size: var(--control-height-sm);
    padding-inline: var(--space-3);
    border-radius: var(--radius-full);
    font: inherit;
    font-size: var(--text-sm);
    cursor: pointer;
  }

  &__edit-cancel {
    border: var(--ui-border);
    background: transparent;
    color: var(--timi-ink, var(--color-text-secondary));
  }

  &__edit-save {
    border: none;
    background: var(--timi-accent, var(--color-accent));
    color: var(--color-text-inverse, #0b0b0b);

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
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
