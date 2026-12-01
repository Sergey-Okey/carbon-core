<template>
  <div v-if="html" class="note-content" v-html="html" />
  <p v-else class="note-content is-empty">{{ emptyText }}</p>
</template>

<script setup lang="ts">
import { noteIsEmpty, noteToHtml } from '~/utils/noteMarkup'

const props = withDefaults(
  defineProps<{
    source?: string
    emptyText?: string
  }>(),
  {
    source: '',
    emptyText: 'Нет описания',
  }
)

const html = computed(() => (noteIsEmpty(props.source) ? '' : noteToHtml(props.source)))
</script>

<style scoped lang="scss">
.note-content {
  min-width: 0;
  color: var(--color-text-primary);
  font-size: inherit;
  line-height: inherit;
  overflow-wrap: break-word;

  &.is-empty {
    margin: 0;
    color: var(--color-text-muted);
    font-style: italic;
    opacity: 0.72;
  }

  :deep(p) {
    margin: 0 0 var(--space-2);
  }

  :deep(p:last-child) {
    margin-bottom: 0;
  }

  :deep(strong),
  :deep(b) {
    font-weight: var(--weight-semibold);
  }

  :deep(em),
  :deep(i) {
    font-style: italic;
  }

  :deep(ul),
  :deep(ol) {
    margin: 0 0 var(--space-2);
    padding-inline-start: var(--space-5);
  }

  :deep(li) {
    margin-bottom: var(--space-1);
  }

  :deep(ul[data-note='check']) {
    padding-inline-start: 0;
    list-style: none;
  }

  :deep(ul[data-note='check'] li) {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
  }

  :deep(.note-check) {
    flex: 0 0 auto;
    width: var(--space-4);
    height: var(--space-4);
     margin-top: var(--space-1);
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    pointer-events: none;
  }

  :deep(li[data-checked='true'] .note-check) {
    border-color: var(--color-accent);
    background: var(--color-accent);
    box-shadow: inset 0 0 0 2px var(--color-surface-1);
  }

  :deep(li[data-checked='true']) {
    color: var(--color-text-muted);
    text-decoration: line-through;
  }
}
</style>
