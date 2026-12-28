<template>
  <div class="year-grid" role="group" :aria-label="`Месяцы ${year} года`">
    <div class="year-grid__months">
      <button
        v-for="month in months"
        :key="month.month"
        type="button"
        class="year-month"
        :class="{
          'is-active': month.month === activeMonth,
          'is-past': isPastMonth(month),
        }"
        :aria-current="month.month === activeMonth ? 'true' : undefined"
        :aria-label="monthAria(month)"
        @click="emit('select-month', month.month)"
      >
        <span class="year-month__head">
          <span class="year-month__title">{{ month.label }}</span>
          <span class="year-month__meta">
            <span v-if="month.eventCount" class="year-month__count" aria-hidden="true">
              {{ monthActivity(month) }}
            </span>
            <span v-if="month.month === activeMonth" class="year-month__selected">
              Активный
            </span>
          </span>
        </span>

        <span class="year-month__weekdays" aria-hidden="true">
          <span v-for="weekday in WEEKDAYS_RU" :key="weekday">{{ weekday }}</span>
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
            :style="activityStyle(day)"
          >
            <span class="mini-day__num">{{ day.day }}</span>
          </span>
        </span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { WEEKDAYS_RU, type YearDay, type YearMonthSummary } from '~/utils/calendarMath'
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

const currentMonthIndex = computed(() => {
  const today = new Date()
  return today.getFullYear() * 12 + today.getMonth()
})

const emit = defineEmits<{
  (event: 'select-month', month: number): void
}>()

function monthAria(month: YearMonthSummary): string {
  const activity = month.eventCount
    ? `, ${month.eventCount} ${pluralRu(month.eventCount, 'дело', 'дела', 'дел')}`
    : ''
  return `${month.label} ${props.year}${activity}`
}

function monthActivity(month: YearMonthSummary): string {
  return `${month.eventCount} ${pluralRu(month.eventCount, 'дело', 'дела', 'дел')}`
}

function isPastMonth(month: YearMonthSummary): boolean {
  return month.year * 12 + month.month < currentMonthIndex.value
}

function activityStyle(day: YearDay) {
  return day.activityColor ? { '--activity-color': day.activityColor } : undefined
}
</script>

<style scoped lang="scss">
.year-grid {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  flex: 1 1 auto;
  min-block-size: 0;
  min-inline-size: 0;
}

.year-grid__months {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  align-content: stretch;
  gap: var(--space-3);
  min-block-size: 0;
  min-inline-size: 0;
}

.year-month {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-inline-size: 0;
  min-block-size: 0;
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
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

}

.year-month__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-block-size: var(--space-6);
}

.year-month__meta {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-2);
}

.year-month__title {
  flex: 1 1 auto;
  min-inline-size: 0;
  overflow: hidden;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.year-month__selected {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  block-size: var(--space-5);
  padding-inline: var(--space-1);
  border-radius: var(--radius-full);
  background-color: color-mix(in srgb, var(--color-accent) 14%, transparent);
  color: var(--color-accent);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
}

.year-month__count {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-tight);
}

.year-month__weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 1px;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  text-align: center;
}

.year-month__weekdays,
.year-month__grid {
  padding-inline: var(--space-2);
}

.year-month__grid {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: repeat(6, minmax(0, 1fr));
  gap: 1px;
  min-block-size: 0;
}

.mini-day {
  position: relative;
  display: grid;
  place-items: center;
  min-inline-size: 0;
  inline-size: 100%;
  min-block-size: 0;
}

.mini-day::before {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: 50%;
  inline-size: min(100%, var(--space-4));
  aspect-ratio: 1;
  border-radius: var(--radius-full);
  content: '';
  transform: translate(-50%, -50%);
}

.mini-day.is-blank {
  visibility: hidden;
}

.mini-day__num {
  position: relative;
  z-index: 1;
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--leading-none);
}

.mini-day.level-0 {
  &::before {
    background-color: transparent;
  }
}

.mini-day.level-1 {
  &::before {
    background: var(
      --activity-color,
      color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-2))
    );
    opacity: 0.45;
  }
}

.mini-day.level-2 {
  &::before {
    background: var(
      --activity-color,
      color-mix(in srgb, var(--color-accent) 24%, var(--color-surface-2))
    );
    opacity: 0.6;
  }
}

.mini-day.level-3 {
  &::before {
    background: var(
      --activity-color,
      color-mix(in srgb, var(--color-accent) 40%, var(--color-surface-2))
    );
    opacity: 0.8;
  }
}

.mini-day.level-4 {
  &::before {
    background: var(
      --activity-color,
      color-mix(in srgb, var(--color-accent) 60%, var(--color-surface-2))
    );
  }

  .mini-day__num {
    color: var(--color-text-primary);
    font-weight: var(--weight-semibold);
  }
}

.year-month.is-active .year-month__title {
  color: var(--color-accent);
}

.year-month.is-active {
  border-color: color-mix(in srgb, var(--color-accent) 62%, var(--ui-border-color));
  background-color: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface-1));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 24%, transparent);
}

.year-month.is-past:not(.is-active) {
  background-color: color-mix(in srgb, var(--color-surface-1) 78%, transparent);
}

.year-month.is-past .year-month__title {
  text-decoration: line-through;
  text-decoration-color: var(--color-text-muted);
}

.year-month.is-past:not(.is-active) .year-month__title {
  color: var(--color-text-muted);
}

@media (max-width: 1023px) {
  .year-grid__months {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    grid-template-rows: repeat(4, minmax(0, 1fr));
  }
}

@media (min-width: 768px) and (max-width: 1023px) {
  .year-grid__months {
    flex: 0 0 auto;
    grid-template-rows: none;
    grid-auto-rows: 1fr;
  }

  .year-month__grid {
    flex: 0 0 auto;
    grid-template-rows: repeat(6, var(--space-5));
  }
}

@media (max-width: 767px) {
  .year-grid__months {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: none;
    // Equal-height implicit rows use the tallest month rather than each
    // row's individual header/content height.
    grid-auto-rows: 1fr;
    flex: 0 0 auto;
  }

  .year-month {
    padding: var(--space-2);
  }

  .year-month__head {
    // Reserve the same two-line heading even when a month lacks a badge or
    // count. Weekday and six-date rows then align across the complete grid.
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: var(--space-6) var(--space-5);
    align-items: center;
    gap: var(--space-1);
  }

  .year-month__meta { min-inline-size: 0; }

  .year-month__count {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .year-month__weekdays,
  .year-month__grid {
    padding-inline: 0;
  }

  .mini-day__num {
    font-size: var(--text-xs);
  }

  .year-month__grid {
    flex: 0 0 auto;
    grid-template-rows: repeat(6, var(--space-5));
  }
}
</style>
