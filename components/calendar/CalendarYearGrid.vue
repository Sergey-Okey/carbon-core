<template>
  <div class="year-grid" role="group" :aria-label="`Месяцы ${year} года`">
    <button
      v-for="month in months"
      :key="month.month"
      type="button"
      class="year-month"
      :class="{ 'is-active': month.month === activeMonth }"
      :aria-label="monthAria(month)"
      @click="emit('select-month', month.month)"
    >
      <span class="year-month__head">
        <span class="year-month__title">{{ month.label }}</span>
        <span class="year-month__count" aria-hidden="true">{{ month.eventCount }}</span>
      </span>

      <span class="year-month__grid" aria-hidden="true">
        <span
          v-for="blank in month.leadingBlanks"
          :key="`blank-${blank}`"
          class="mini-day is-blank"
        />
        <span
          v-for="day in month.days"
          :key="day.key"
          class="mini-day"
          :class="`level-${day.level}`"
        >
          <span class="mini-day__num">{{ day.day }}</span>
          <span v-if="day.level > 0" class="mini-day__dot" />
        </span>
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import type { YearMonthSummary } from '~/utils/calendarMath'
import { pluralRu } from '~/utils/pluralRu'

const props = withDefaults(
  defineProps<{
    year: number
    months: YearMonthSummary[]
    activeMonth?: number | null
  }>(),
  {
    activeMonth: null,
  }
)

const emit = defineEmits<{
  (event: 'select-month', month: number): void
}>()

function monthAria(month: YearMonthSummary): string {
  const events = `${month.eventCount} ${pluralRu(
    month.eventCount,
    'событие',
    'события',
    'событий'
  )}`
  return `${month.label} ${props.year}, ${events}`
}
</script>

<style scoped lang="scss">
.year-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  min-inline-size: 0;
}

.year-month {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-inline-size: 0;
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface-1);
  color: var(--color-text-primary);
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background-color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      border-color: color-mix(in srgb, var(--color-accent) 40%, var(--ui-border-color));
    }
  }

  &.is-active {
    border-color: var(--color-accent);
    box-shadow: inset 0 0 0 1px var(--color-accent);
  }
}

.year-month__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.year-month__title {
  overflow: hidden;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.year-month__count {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
}

.year-month__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 1px;
}

.mini-day {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 1px;
  min-block-size: var(--space-4);
}

.mini-day.is-blank {
  visibility: hidden;
}

.mini-day__num {
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
}

.mini-day__dot {
  inline-size: 3px;
  block-size: 3px;
  border-radius: var(--radius-full);
  background-color: var(--dot-color, transparent);
}

.mini-day.level-1 {
  --dot-color: color-mix(in srgb, var(--color-accent) 35%, transparent);
}

.mini-day.level-2 {
  --dot-color: color-mix(in srgb, var(--color-accent) 55%, transparent);
}

.mini-day.level-3 {
  --dot-color: color-mix(in srgb, var(--color-accent) 78%, transparent);
}

.mini-day.level-4 {
  --dot-color: var(--color-accent);

  .mini-day__num {
    color: var(--color-accent);
    font-weight: var(--weight-semibold);
  }
}

@media (max-width: 1100px) {
  .year-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 767px) {
  .year-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-2);
  }

  .year-month {
    padding: var(--space-2);
  }
}
</style>
