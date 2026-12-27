<template>
  <div
    class="timi-message"
    role="group"
    :class="[`timi-message--${message.role}`, { 'is-mobile-workspace': mobileWorkspace }]"
    :aria-label="message.role === 'agent' ? 'Ответ Тими' : 'Ваше сообщение'"
  >
    <span v-if="message.role === 'agent'" class="timi-message__sign">
      <TimiAvatar :size="mobileWorkspace ? 24 : 16" :spin="mobileWorkspace && (regenerating || (latest && !disabled))" :thinking="regenerating" />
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

    <p v-else-if="regenerating" class="timi-message__bubble is-regenerating" role="status">
      <component :is="progressIcon || RotateCcw" :size="16" aria-hidden="true" />
      <span>{{ progressLabel || 'Обновляю ответ…' }}</span>
    </p>
    <TimiResponseText v-else-if="message.role === 'agent' && visibleAnswerText" :text="visibleAnswerText" :sources="message.sources" :compact="!mobileWorkspace" class="timi-message__bubble" />
    <p v-else-if="message.role === 'user' && message.text" class="timi-message__bubble">{{ message.text }}</p>

    <p v-if="!editing && !regenerating && message.question && !questionInPanel" class="timi-message__bubble">{{ message.question }}</p>

    <TimiInfoWidgets v-if="message.role === 'agent' && !regenerating" :widgets="message.infoWidgets" />
    <TimiAnswerMedia v-if="message.role === 'agent' && !regenerating" :sources="message.sources" />
    <TimiWidget v-if="message.planWidget && !hideWidget && !regenerating" :widget="message.planWidget" class="timi-message__widget" />

    <TimiWidget
      v-if="message.widget && !hideWidget && !regenerating"
      :widget="message.widget"
      class="timi-message__widget"
      @action="emit('widget-action', $event)"
    />

    <TimiActionSummary v-if="message.actions?.length && !regenerating" :actions="message.actions" :receipt-status="message.receiptStatus" :mobile-workspace="mobileWorkspace" class="timi-message__action-summary" />

    <p v-if="message.searched && !regenerating" class="timi-message__search">
      {{ mobileWorkspace ? 'Поиск:' : 'Искал в интернете —' }} {{ message.searched }}
    </p>

    <div v-if="!editing && (message.queued || canEdit || canCopy || canRetry || canRegenerate)" class="timi-message__tools">
      <span v-if="message.queued" class="timi-message__queued">В очереди</span>
      <button
        v-if="message.queued"
        type="button"
        class="timi-message__tool"
        aria-label="Убрать из очереди"
        @click="emit('cancel-queued', message.id)"
      >
        <X :size="mobileWorkspace ? 15 : 13" aria-hidden="true" />
      </button>
      <button
        v-if="canEdit"
        type="button"
        class="timi-message__tool"
        aria-label="Изменить сообщение"
        :disabled="disabled"
        @click="startEdit"
      >
        <Pencil :size="mobileWorkspace ? 14 : 13" aria-hidden="true" />
      </button>
      <button
        v-if="canCopy"
        type="button"
        class="timi-message__tool"
        :aria-label="copyState === 'copied' ? 'Скопировано' : 'Скопировать сообщение'"
        @click="copyMessage"
      >
        <Check v-if="copyState === 'copied'" :size="16" aria-hidden="true" />
        <Copy v-else :size="15" aria-hidden="true" />
      </button>
      <button
        v-if="canRetry || canRegenerate"
        type="button"
        class="timi-message__tool"
        :aria-label="canRetry ? 'Повторить ответ' : 'Обновить ответ Тими'"
        :disabled="disabled"
        @click="canRetry ? emit('retry') : emit('regenerate')"
      >
        <RotateCcw :size="mobileWorkspace ? 15 : 13" aria-hidden="true" />
      </button>
    </div>
    <p v-if="regenerationError" class="timi-message__error" role="alert">{{ regenerationError }}</p>
    <p v-if="copyState === 'error'" class="timi-message__error" role="alert">Не удалось скопировать</p>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'
import TimiResponseText from './TimiResponseText.vue'
import TimiInfoWidgets from './TimiInfoWidgets.vue'
import TimiAnswerMedia from './TimiAnswerMedia.vue'
import TimiActionSummary from './TimiActionSummary.vue'
import { timiChoiceContext } from '~/utils/timiResponseFormat'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import type { TimiMessage as TimiMessageModel, TimiWidgetActionKind } from '~/composables/useTimi'

const props = defineProps<{
  message: TimiMessageModel
  mobileWorkspace?: boolean
  latest?: boolean
  questionInPanel?: boolean
  hideWidget?: boolean
  canRetry?: boolean
  canRegenerate?: boolean
  regenerating?: boolean
  progressLabel?: string
  progressIcon?: Component
  regenerationError?: string
  disabled?: boolean
}>()

const emit = defineEmits<{
  (event: 'edit', id: string, text: string): void
  (event: 'retry' | 'regenerate'): void
  (event: 'cancel-queued', id: string): void
  (event: 'widget-action', payload: { index: number; action: TimiWidgetActionKind }): void
}>()

// The structured question owns the question line whether it is rendered in the feed or composer.
const visibleAnswerText = computed(() => props.message.role === 'agent' && props.message.question
  ? timiChoiceContext(props.message.text, props.message.question, props.questionInPanel ? props.message.options : undefined) : props.message.text)
const editing = ref(false)
const draft = ref('')
const canEdit = computed(() => props.message.role === 'user' && !props.message.photo && !props.message.queued)
const canCopy = computed(() => !props.regenerating && !props.message.queued && !!props.message.text.trim())
const copyState = ref<'idle' | 'copied' | 'error'>('idle')
let copyTimer: ReturnType<typeof setTimeout> | undefined
let copyVersion = 0

function resetCopy() {
  copyVersion++
  clearTimeout(copyTimer)
  copyState.value = 'idle'
}

async function copyMessage() {
  resetCopy()
  const version = copyVersion
  try {
    await navigator.clipboard.writeText(props.message.text)
    if (version === copyVersion) copyState.value = 'copied'
  } catch {
    if (version === copyVersion) copyState.value = 'error'
  }
  if (version === copyVersion) copyTimer = setTimeout(resetCopy, 1600)
}

watch(() => props.message.text, resetCopy)
onBeforeUnmount(resetCopy)

function startEdit() {
  if (props.mobileWorkspace) {
    emit('edit', props.message.id, props.message.text)
    return
  }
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
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: start;
    column-gap: var(--space-2);
    inline-size: min(100%, 720px);
    max-inline-size: 100%;

    > :not(.timi-message__sign) {
      grid-column: 2;
      min-inline-size: 0;
    }
  }

  &--user {
    align-self: flex-end;
    align-items: flex-end;
  }

  &__action-summary {
    inline-size: 100%;
    max-inline-size: 100%;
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
    // Keep transparent narrative above the compositing layer of adjacent matte cards.
    position: relative;
    z-index: 1;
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
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    grid-column: 1;
    grid-row: 1;
    min-block-size: var(--space-6);
    margin: 0;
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
    overflow-wrap: anywhere;
  }

  &__error {
    @include meta-text;
    color: var(--color-error);
    margin: 0;
  }

  &__bubble.is-regenerating {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-block-size: var(--space-6);
    color: var(--color-text-secondary);
    user-select: none;

    > svg { flex: none; }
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
    color: var(--timi-accent-ink, var(--color-accent-ink, var(--color-text-inverse)));

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}
.timi-message.is-mobile-workspace {
  flex: 0 0 auto;
  min-inline-size: 0;

  &.timi-message--agent { max-inline-size: 100%; }
  &.timi-message--user { max-inline-size: 83%; }

  .timi-message__sign {
    inline-size: var(--space-6);
    block-size: var(--space-6);
    margin: 0;
    justify-content: center;
  }

  .timi-message__bubble {
    border: var(--ui-border);
    border-radius: var(--radius-lg);
    padding: calc(var(--space-3) - 1px) var(--space-3);
    background-color: var(--timi-surface);
    font-size: var(--text-md);
    line-height: var(--timi-conversation-leading);
    &:not(.is-regenerating) { user-select: text; }
  }

  &.timi-message--agent .timi-message__bubble {
    // Present the narrative directly, and reserve card surfaces for actual context.
    border: 0;
    background: transparent;
    padding: 0;
  }

  &.timi-message--user .timi-message__bubble {
    border-end-end-radius: var(--space-1);
    border-color: color-mix(in srgb, var(--color-accent) 29%, var(--ui-border-color));
    background-color: color-mix(in srgb, var(--color-accent) 23%, var(--timi-surface));
    .light-theme & {
      border-color: color-mix(in srgb, var(--color-accent) 21%, var(--ui-border-color));
      background-color: color-mix(in srgb, var(--color-accent) 15%, var(--timi-surface));
    }
  }

  .timi-message__tools {
    align-items: center;
    gap: var(--space-1);
    padding: 0;
    opacity: 1;
  }

  .timi-message__tool {
    position: relative;
    inline-size: var(--space-8);
    block-size: var(--space-8);
    color: var(--color-text-secondary);

    &::before {
      content: '';
      position: absolute;
      inset-block: calc((var(--space-8) - var(--touch-target)) / 2);
      inset-inline: -2px;
    }
    &:active { opacity: 0.4; }
  }
}
</style>
