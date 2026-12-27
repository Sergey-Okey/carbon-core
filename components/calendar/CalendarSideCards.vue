<template>
  <div class="side-cards">
    <CalendarAgendaSection :title="holidaysTitle" class="side-card" trigger-class="side-card__toggle" body-class="side-card__body">
      <template #title><span class="side-card__title">{{ holidaysTitle }}</span></template>
      <p v-if="holidaysLoading" class="side-card__empty" role="status" aria-live="polite">
        Загружаем официальные праздники…
      </p>
      <p v-else-if="holidaysError" class="holiday-error" role="alert">
        Не удалось загрузить праздники.
        <button
          type="button"
          class="holiday-error__retry"
          @click="emit('holidays-retry')"
        >
          Повторить
        </button>
      </p>
      <ul v-else-if="holidayRanges.length" class="holiday-list">
        <li
          v-for="range in holidayRanges"
          :key="range.key"
          class="holiday-row"
        >
          <span class="holiday-row__day">{{ range.label }}</span>
          <span class="holiday-row__text">
            <span class="holiday-row__title">{{ range.title }}</span>
            <span class="holiday-row__meta">{{ range.meta }}</span>
          </span>
        </li>
      </ul>
      <p v-else class="side-card__empty">
        В {{ prepositionalMonthLabel(props.monthKey) }} официальных праздников нет.
      </p>
    </CalendarAgendaSection>

  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { MONTHS_GENITIVE, prepositionalMonthLabel } from '~/utils/calendarMath'
import {
  groupHolidayRanges,
  holidaysInMonth,
  type CalendarHoliday,
} from '~/utils/calendarHolidays'
import { pluralRu } from '~/utils/pluralRu'

const props = defineProps<{
  monthKey: string
  holidays: CalendarHoliday[]
  nextYearHolidays: CalendarHoliday[]
  holidaysLoading: boolean
  holidaysError: boolean
}>()

const emit = defineEmits<{
  'holidays-retry': []
}>()

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const holidayYear = computed(() => Number(props.monthKey.slice(0, 4)))
const monthHolidays = computed(() =>
  holidaysInMonth(props.holidays, Number(props.monthKey.slice(5, 7)) - 1),
)
const januaryPreview = computed(() => holidaysInMonth(props.nextYearHolidays, 0))
const isUpcomingPreview = computed(
  () => !monthHolidays.value.length && januaryPreview.value.length > 0,
)
const holidaysTitle = computed(() => isUpcomingPreview.value ? `Праздники января ${holidayYear.value + 1}` : 'Праздники')
const holidayItems = computed(() =>
  isUpcomingPreview.value ? januaryPreview.value : monthHolidays.value,
)
const visibleHolidayYear = computed(() =>
  isUpcomingPreview.value ? holidayYear.value + 1 : holidayYear.value,
)

const holidayRanges = computed(() =>
  groupHolidayRanges(holidayItems.value).map((range) => {
    const month = MONTHS_GENITIVE[range.from.month] ?? ''
    const weekday = (day: CalendarHoliday) =>
      WEEKDAYS_SHORT[new Date(visibleHolidayYear.value, day.month, day.day).getDay()] ?? ''
    const single = range.days === 1
    return {
      key: `${range.from.day}-${range.from.title}`,
      label: single ? String(range.from.day) : `${range.from.day}–${range.to.day}`,
      title: range.from.title,
      meta: single
        ? `${month}, ${weekday(range.from)}`
        : `${month}, ${range.days} ${pluralRu(range.days, 'день', 'дня', 'дней')}`,
    }
  })
)

</script>

<style scoped lang="scss">
.side-cards {
  display: grid;
  gap: var(--space-3);
  min-inline-size: 0;
}

.side-card__empty, .holiday-error {
  margin: 0;
  padding-block-end: var(--space-2);
  font-size: var(--text-md);
  color: var(--color-text-secondary);
}

.holiday-error__retry {
  @include inline-link;
  min-block-size: var(--touch-target);
  padding-inline: var(--space-1);
  border: none;
  background: transparent;
  cursor: pointer;
}

.holiday-list {
  padding: 0;
  margin: 0;
  list-style: none;

  li + li { border-block-start: var(--ui-border); }
}

.holiday-row {
  display: flex;
  align-items: baseline;
  padding-block: var(--space-3);
  gap: var(--space-3);
  font-size: var(--text-md);
}

.holiday-row__day {
  flex: 0 0 var(--space-12);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-semibold);
}

.holiday-row__text {
  display: grid;
  gap: var(--space-1);
  overflow-wrap: anywhere;
}

.holiday-row__meta {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}
</style>
