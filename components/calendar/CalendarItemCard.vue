<template>
  <article
    class="calendar-item-card"
    :class="{
      'is-task': kind === 'task',
      'is-event': kind === 'event',
      'is-done': done,
      'is-overdue': overdue,
      'has-leading': !!$slots.leading || kind === 'event',
      'is-expanded': expanded,
    }"
  >
    <div class="calendar-item-card__head">
      <div v-if="$slots.leading" class="calendar-item-card__leading">
        <slot name="leading" />
      </div>
      <div v-else-if="kind === 'event'" class="calendar-item-card__leading calendar-item-card__time">
        <time v-if="time" :datetime="time">{{ time }}</time>
        <span v-else>Весь день</span>
      </div>
      <div class="calendar-item-card__content">
        <div class="calendar-item-card__headline">
          <button
            v-if="titleAction"
            type="button"
            class="calendar-item-card__title calendar-item-card__title--button"
            :aria-label="titleActionLabel || title"
            :data-tooltip="titleActionLabel || title"
            @click="emit('open')"
          >
            <span class="calendar-item-card__title-text" :data-tooltip="title">{{ title }}</span>
          </button>
          <span v-else class="calendar-item-card__title" :data-tooltip="title">
            <span class="calendar-item-card__title-text" :data-tooltip="title">{{ title }}</span>
          </span>
          <slot name="marker" />
        </div>
        <div v-if="$slots.meta" class="calendar-item-card__meta">
          <slot name="meta" />
        </div>
      </div>
      <AppButton
        type="button"
        size="md"
        variant="ghost"
        icon-only
        class="calendar-item-card__toggle"
        :aria-expanded="expanded"
        :aria-controls="detailsId"
        :aria-label="toggleLabel"
        @click="emit('toggle-details')"
      >
        <ChevronRight
          class="calendar-item-card__chevron"
          :class="{ 'is-open': expanded }"
          :size="18"
          aria-hidden="true"
        />
      </AppButton>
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
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'

withDefaults(
  defineProps<{
    title: string
    kind: 'task' | 'event'
    time?: string
    detailsId: string
    expanded: boolean
    toggleLabel: string
    titleAction?: boolean
    titleActionLabel?: string
    done?: boolean
    overdue?: boolean
  }>(),
  {
    time: undefined,
    titleActionLabel: undefined,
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
  min-inline-size: 0;
  padding-block: var(--space-1);
  font-size: var(--text-md);
}

.calendar-item-card__head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) var(--touch-target);
  min-block-size: var(--touch-target);
  align-items: center;
}

.calendar-item-card__time {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
  inline-size: max-content;
  min-inline-size: 4.5rem;
  white-space: nowrap;
  position: relative;
  padding-inline-end: var(--space-3);
  margin-inline-end: var(--space-2);

  &::after {
    position: absolute;
    inset-inline-end: 0;
    inset-block-start: 50%;
    inline-size: var(--space-1);
    block-size: var(--space-1);
    border-radius: var(--radius-full);
    background: var(--color-accent);
    content: '';
    transform: translateY(-50%);
  }
}

.calendar-item-card__content, .calendar-item-card__headline {
  min-inline-size: 0;
}

.calendar-item-card__headline {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}

.calendar-item-card__title {
  flex: 1 1 0;
  min-inline-size: 0;
  display: block;
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
  line-height: var(--body-leading);
  overflow-wrap: anywhere;
}

.is-task .calendar-item-card__title-text {
  display: block;
  @include text-ellipsis;
}

.calendar-item-card__title--button, .calendar-item-card__toggle {
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  min-block-size: var(--touch-target);
  inline-size: 100%;
  padding: 0;
  font: inherit;
  text-align: start;

  &:focus-visible { @include focus-ring; }
}

.calendar-item-card__title--button {
  font-weight: var(--weight-medium);

  @media (hover: hover) and (pointer: fine) {
    &:hover .calendar-item-card__title-text {
      color: var(--color-accent);
    }
  }
}

.calendar-item-card .calendar-item-card__toggle {
  display: grid;
  inline-size: var(--touch-target);
  min-inline-size: var(--touch-target);
  min-block-size: var(--touch-target);
  block-size: var(--touch-target);
  border-radius: var(--radius-sm);
  place-items: center;
  color: var(--color-text-secondary);

  &:hover { background: var(--color-surface-2); }
}

.calendar-item-card__chevron {
  transition: transform var(--transition-standard);
  &.is-open { transform: rotate(90deg); }
}

.is-done .calendar-item-card__title {
  color: var(--color-text-secondary);
  text-decoration: line-through;
}

.calendar-item-card__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  padding-block-end: var(--space-1);
}

.calendar-item-card__details {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
}

.calendar-item-card__actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);

  :deep(.calendar-item-card__danger-action) { color: var(--color-error); }

  @include mobile {
    :deep(.app-button) {
      flex: 1 1 0;
      min-inline-size: 0;
      padding-inline: var(--space-2);
      white-space: normal;
    }
  }
}
</style>
