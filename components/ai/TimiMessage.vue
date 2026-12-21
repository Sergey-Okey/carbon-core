<template>
  <div
    class="timi-message"
    role="group"
    :class="[`timi-message--${message.role}`, { 'is-mobile-workspace': mobileWorkspace }]"
    :aria-label="message.role === 'agent' ? 'Ответ Тими' : 'Ваше сообщение'"
  >
    <span v-if="message.role === 'agent'" class="timi-message__sign">
      <TimiAvatar :size="mobileWorkspace ? 24 : 16" />
      <span v-if="!mobileWorkspace">Тими</span>
    </span>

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

    <p v-if="!editing && message.question && !message.options?.length && !message.text.includes(message.question)" class="timi-message__bubble">{{ message.question }}</p>

    <TimiWidget
      v-if="message.widget"
      :widget="message.widget"
      class="timi-message__widget"
      @action="emit('widget-action', $event)"
    />

    <p v-if="message.searched" class="timi-message__search">
      Искал в интернете — {{ message.searched }}
    </p>

    <div v-if="!editing" class="timi-message__tools">
      <span v-if="message.queued" class="timi-message__queued">В очереди</span>
      <button
        v-if="message.queued"
        type="button"
        class="timi-message__tool"
        aria-label="Убрать из очереди"
        @click="emit('cancel-queued', message.id)"
      >
        <X :size="13" aria-hidden="true" />
      </button>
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
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import type { TimiMessage as TimiMessageModel, TimiWidgetActionKind } from '~/composables/useTimi'

const props = defineProps<{
  message: TimiMessageModel
  mobileWorkspace?: boolean
  canRetry?: boolean
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'edit', id: string, text: string): void
  (event: 'retry'): void
  (event: 'cancel-queued', id: string): void
  (event: 'widget-action', payload: { index: number; action: TimiWidgetActionKind }): void
}>()

const editing = ref(false)
const draft = ref('')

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
    white-space: pre-wrap;
    background-color: color-mix(in srgb, var(--glass-surface) 78%, transparent);
    margin: 0;
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-md);
    color: var(--timi-ink, var(--color-text-primary));
    overflow-wrap: anywhere;
    word-break: normal;
  }

  &--agent &__bubble {
    padding: 0;
    background: transparent;
    line-height: var(--leading-normal);
  }

  &--user &__bubble {
    background: color-mix(
      in srgb,
      var(--timi-accent, var(--color-accent)) 14%,
      var(--glass-surface)
    );
  }

  &__queued {
    @include meta-text;
    color: var(--timi-ink, var(--color-text-secondary));
    opacity: 0.7;
  }

  &__sign {
    @include meta-text;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    margin-block-end: var(--space-1);
    color: var(--timi-ink, var(--color-text-secondary));
    font-weight: var(--weight-semibold);
  }

  &__question {
    @include body-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: var(--timi-ink, var(--color-text-primary));
  }

  &__actions {
    @include meta-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: color-mix(in srgb, var(--color-success) 85%, var(--color-text-primary));
  }

  &__search {
    @include meta-text;
    margin: 0;
    padding-inline: var(--space-1);
    color: var(--color-text-muted);
  }

  &__widget {
    inline-size: 100%;
    max-inline-size: 100%;
  }

  &__tools {
    display: inline-flex;
    gap: var(--space-1);
    padding-inline: var(--space-1);
    opacity: 0.8;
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
    inline-size: var(--space-8);
    block-size: var(--space-8);
    @media (pointer: coarse) { inline-size: var(--space-11); block-size: var(--space-11); }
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
    color: var(--color-text-inverse);

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}
.timi-message.is-mobile-workspace {
  &.timi-message--agent { max-inline-size: 87%; }
  &.timi-message--user { max-inline-size: 83%; }

  .timi-message__sign {
    inline-size: 26px;
    block-size: 26px;
    margin-inline-start: var(--space-1);
    margin-block-end: 2px;
    justify-content: center;
  }

  .timi-message__bubble {
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    padding: var(--space-3);
    background-color: var(--timi-surface);
    line-height: 23px;
  }

  &.timi-message--agent .timi-message__bubble { border-start-start-radius: var(--space-1); }

  &.timi-message--user .timi-message__bubble {
    border-end-end-radius: var(--space-1);
    border-color: color-mix(in srgb, var(--color-accent) 29%, var(--ui-border-color));
    background-color: color-mix(in srgb, var(--color-accent) 23%, var(--timi-surface));
  }
}
</style>
