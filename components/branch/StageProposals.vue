<template>
  <aside class="stage-proposals" aria-label="Предложенные связки этапов">
    <header class="stage-proposals__head">
      <span class="stage-proposals__sign">
        <TimiAvatar :size="16" />
        Тими
      </span>
      <button type="button" class="stage-proposals__close" aria-label="Убрать предложения"
        @click="emit('dismiss')">
        <X :size="16" aria-hidden="true" />
      </button>
    </header>

    <p class="stage-proposals__anchor">
      От этапа <strong>«{{ stageName }}»</strong>:
    </p>

    <p v-if="loading" class="stage-proposals__state" role="status">Тими думает над связками…</p>
    <p v-else-if="!items.length" class="stage-proposals__state">
      Предложений не получилось — попробуй ещё раз позже.
    </p>

    <ul v-else class="stage-proposals__list">
      <li v-for="(item, index) in items" :key="`${item.title}-${index}`" class="stage-proposals__item">
        <span class="stage-proposals__title">{{ item.title }}</span>
        <ul v-if="item.tasks.length" class="stage-proposals__tasks">
          <li v-for="task in item.tasks" :key="task">{{ task }}</li>
        </ul>
        <button type="button" class="stage-proposals__accept" :disabled="busy"
          @click="emit('accept', { index, item })">
          <Plus :size="14" aria-hidden="true" />
          На доску
        </button>
      </li>
    </ul>

    <button type="button" class="stage-proposals__done" @click="emit('dismiss')">Готово</button>
  </aside>
</template>

<script setup lang="ts">
import { Plus, X } from 'lucide-vue-next'

export interface StageProposalItem {
  title: string
  tasks: string[]
}

defineProps<{
  stageName: string
  items: StageProposalItem[]
  loading?: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  (e: 'accept', payload: { index: number; item: StageProposalItem }): void
  (e: 'dismiss'): void
}>()
</script>

<style scoped lang="scss">
.stage-proposals {
  position: absolute;
  inset-block-start: calc(var(--space-4) + var(--space-14));
  inset-inline-end: var(--space-4);
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  inline-size: min(340px, calc(100% - var(--space-8)));
  max-block-size: min(70%, 520px);
  padding: var(--space-3);
  overflow: hidden;
  overflow-y: auto;
  border: 1px dashed color-mix(in srgb, var(--color-accent) 45%, transparent);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-bg) 88%, var(--color-surface-1));
  box-shadow: var(--shadow-md, 0 14px 34px rgba(0, 0, 0, 0.35));

  @media (max-width: 767px) {
    inset-block-start: var(--space-3);
    inset-inline: var(--space-3);
    inline-size: auto;
  }
}

.stage-proposals__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.stage-proposals__sign {
  @include meta-text;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-secondary);
}

.stage-proposals__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-7);
  block-size: var(--space-7);
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  }
}

.stage-proposals__anchor {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
}

.stage-proposals__state {
  @include body-text;
  margin: 0;
  color: var(--color-text-muted);
}

.stage-proposals__list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.stage-proposals__item {
  @include body-text;
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2) var(--space-3);
  border: 1px dashed color-mix(in srgb, var(--color-text-primary) 18%, transparent);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
}

.stage-proposals__title {
  font-weight: var(--weight-semibold);
}

.stage-proposals__tasks {
  margin: 0;
  padding: 0;
  padding-inline-start: var(--space-4);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  list-style: disc;
}

.stage-proposals__accept {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-block-size: var(--control-height-sm);
  padding-inline: var(--space-3);
  border: 0;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-accent) 16%, transparent);
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  cursor: pointer;

  &:disabled {
    opacity: 0.5;
    cursor: wait;
  }

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-accent) 28%, transparent);
  }
}

.stage-proposals__done {
  flex: 0 0 auto;
  inline-size: 100%;
  min-block-size: var(--control-height-sm);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
  }
}
</style>
