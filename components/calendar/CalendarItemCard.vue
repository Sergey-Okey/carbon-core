<template>
  <article
    class="calendar-item-card"
    :class="{
      'is-task': kind === 'task',
      'is-event': kind === 'event',
      'is-done': done,
      'is-overdue': overdue,
    }"
  >
    <div class="calendar-item-card__head">
      <div class="calendar-item-card__leading">
        <slot name="leading" />
      </div>
      <div class="calendar-item-card__content">
        <div class="calendar-item-card__headline">
          <button
            v-if="titleAction"
            type="button"
            class="calendar-item-card__title calendar-item-card__title--button"
            :aria-label="titleActionLabel"
            @click="emit('open')"
          >
            <span class="calendar-item-card__title-text">{{ title }}</span>
          </button>
          <span v-else class="calendar-item-card__title">
            <span class="calendar-item-card__title-text">{{ title }}</span>
          </span>
          <slot name="marker" />
        </div>
        <div v-if="$slots.meta" class="calendar-item-card__meta">
          <slot name="meta" />
        </div>
      </div>
      <button
        type="button"
        class="calendar-item-card__toggle"
        :aria-expanded="expanded"
        :aria-controls="detailsId"
        :aria-label="toggleLabel"
        @click="emit('toggle-details')"
      >
        <ChevronRight
          class="calendar-item-card__chevron"
          :class="{ 'is-open': expanded }"
          :size="16"
          aria-hidden="true"
        />
      </button>
    </div>
    <div
      :id="detailsId"
      v-show="expanded"
      class="calendar-item-card__details"
    >
      <slot name="details" />
      <div v-if="$slots.actions" class="calendar-item-card__actions">
        <slot name="actions" />
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { ChevronRight } from 'lucide-vue-next'

withDefaults(
  defineProps<{
    title: string
    kind: 'task' | 'event'
    detailsId: string
    expanded: boolean
    toggleLabel: string
    titleAction?: boolean
    titleActionLabel?: string
    done?: boolean
    overdue?: boolean
  }>(),
  {
    titleAction: false,
    done: false,
    overdue: false,
  },
)

const emit = defineEmits<{
  open: []
  'toggle-details': []
}>()
</script>

<style scoped lang="scss">
.calendar-item-card {
  display: grid;
  gap: 0;
  box-sizing: border-box;
  inline-size: 100%;
  min-inline-size: 0;
  min-block-size: var(--space-14);
  padding: var(--space-3);
  border: var(--ui-border);
  border-inline-start: 2px solid transparent;
  border-radius: var(--radius-lg);
  background-color: var(--color-surface-2);

  &.is-overdue {
    border-inline-start-color: var(--color-error);
  }

  &.is-done {
    color: var(--color-text-muted);

    .calendar-item-card__title-text {
      color: var(--color-text-muted);
      text-decoration: line-through;
    }
  }
}

.calendar-item-card__head {
  display: grid;
  grid-template-columns: var(--control-icon-size) minmax(0, 1fr) var(--control-icon-size);
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
  min-block-size: var(--control-icon-size);
}

.calendar-item-card__leading {
  display: grid;
  place-items: center;
  min-block-size: var(--control-icon-size);
  min-inline-size: var(--control-icon-size);
  color: var(--color-text-muted);
}

.calendar-item-card__content {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
}

.calendar-item-card__headline {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;
}

.calendar-item-card__title {
  display: block;
  min-inline-size: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  text-decoration: none;
}

.calendar-item-card__title--button {
  cursor: pointer;

  &:hover {
    text-decoration: none;
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.calendar-item-card__title-text {
  display: block;
  @include text-ellipsis;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.calendar-item-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-inline-size: 0;

  :deep(.calendar-item-card__meta-item) {
    @include caption-text;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-inline-size: 0;
    color: var(--color-text-secondary);
  }

  :deep(.calendar-item-card__meta-item svg) {
    flex: 0 0 auto;
    color: var(--color-text-muted);
  }
}

.calendar-item-card__toggle {
  display: grid;
  place-items: center;
  min-block-size: var(--control-icon-size);
  min-inline-size: var(--control-icon-size);
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.calendar-item-card__details {
  display: grid;
  gap: var(--space-2);
  padding-block: var(--space-2) var(--space-3);
}

.calendar-item-card__details :deep(.calendar-item-card__facts) {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0;
}

.calendar-item-card__details :deep(.calendar-item-card__fact) {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-inline-size: 0;
}

.calendar-item-card__details :deep(.calendar-item-card__fact-icon) {
  flex: 0 0 auto;
  color: var(--color-text-muted);
}

.calendar-item-card__details :deep(.calendar-item-card__fact-label) {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.calendar-item-card__details :deep(.calendar-item-card__fact-value) {
  margin: 0;
  color: var(--color-text-primary);
  font-size: var(--text-xs);
}

.calendar-item-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);

  :deep(.calendar-item-card__danger-action) {
    border: 0;
    background: var(--color-error);
    color: var(--color-bg);
  }

  :deep(.calendar-item-card__danger-action:hover:not(:disabled)) {
    opacity: 0.88;
  }
}

.calendar-item-card__chevron {
  transition: transform var(--transition-standard);

  &.is-open {
    transform: rotate(90deg);
  }
}

@media (pointer: coarse) {
  .calendar-item-card__head {
    grid-template-columns: var(--touch-target) minmax(0, 1fr) var(--touch-target);
  }

  .calendar-item-card__leading,
  .calendar-item-card__toggle {
    min-block-size: var(--touch-target);
    min-inline-size: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .calendar-item-card__chevron {
    transition: none;
  }
}
</style>
