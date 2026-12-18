<template>
  <div class="side-cards">
    <section class="side-card" :aria-labelledby="`${cardId}-holidays`">
      <h3 :id="`${cardId}-holidays`" class="side-card__head">
        <AppButton
          size="md"
          variant="ghost"
          class="side-card__toggle"
          :aria-expanded="holidaysOpen"
          :aria-controls="`${cardId}-holidays-body`"
          @click="holidaysOpen = !holidaysOpen"
        >
          <span class="side-card__copy">
            <strong class="side-card__title">Праздники</strong>
          </span>
          <span class="side-card__icon">
            <ChevronDown
              class="side-card__chevron"
              :class="{ 'is-open': holidaysOpen }"
              :size="18"
              aria-hidden="true"
            />
          </span>
        </AppButton>
      </h3>
      <div v-show="holidaysOpen" :id="`${cardId}-holidays-body`" class="side-card__body">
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
        <template v-else-if="holidayRanges.length">
          <ul class="holiday-list">
            <li
              v-for="(range, index) in holidayRanges"
              :key="range.key"
              class="holiday-row"
              :style="{ '--item-index': index }"
            >
              <span class="holiday-row__day">{{ range.label }}</span>
              <span class="holiday-row__text">
                <span class="holiday-row__title">{{ range.title }}</span>
                <span class="holiday-row__meta">{{ range.meta }}</span>
              </span>
            </li>
          </ul>
        </template>
        <p v-else class="side-card__empty">
          В {{ prepositionalMonthLabel(props.monthKey) }} официальных праздников нет.
        </p>
      </div>
    </section>

    <section class="side-card" :aria-labelledby="`${cardId}-events`">
      <h3 :id="`${cardId}-events`" class="side-card__head">
        <AppButton
          size="md"
          variant="ghost"
          class="side-card__toggle"
          :aria-expanded="eventsOpen"
          :aria-controls="`${cardId}-events-body`"
          @click="eventsOpen = !eventsOpen"
        >
          <span class="side-card__copy">
            <strong class="side-card__period"><span class="side-card__title">События</span> за месяц</strong>
          </span>
          <span class="side-card__icon">
            <ChevronDown
              class="side-card__chevron"
              :class="{ 'is-open': eventsOpen }"
              :size="18"
              aria-hidden="true"
            />
          </span>
        </AppButton>
      </h3>
      <div v-show="eventsOpen" :id="`${cardId}-events-body`" class="side-card__body">
        <ul v-if="calendarEventItems.length" class="side-card__timeline">
          <li
            v-for="event in calendarEventItems"
            :key="`${event.key}-${event.id}`"
            class="side-card__timeline-item"
          >
            <CalendarItemCard
              :time="event.time"
              :title="event.title"
              kind="event"
              title-action
              :title-action-label="`Изменить событие «${event.title}»`"
              @open="emit('edit-event', event.id)"
              :details-id="`${cardId}-event-${event.id}-details`"
              :expanded="expandedEventId === event.id"
              :toggle-label="`${expandedEventId === event.id ? 'Свернуть' : 'Показать'} сведения о событии «${event.title}»`"
              @toggle-details="toggleEventDetails(event.id)"
            >
              <template #meta>
                <span class="side-card__timeline-date">{{ event.dateLabel }}</span>
              </template>
              <template #actions>
                <AppButton type="button" size="md" variant="ghost" @click="emit('edit-event', event.id)">
                  <Pencil :size="16" aria-hidden="true" />
                  Изменить
                </AppButton>
                <AppButton
                  type="button"
                  size="md"
                  variant="ghost"
                  class="calendar-item-card__danger-action"
                  @click="emit('delete-event', event.id)"
                >
                  <Trash2 :size="16" aria-hidden="true" />
                  Удалить событие
                </AppButton>
              </template>
            </CalendarItemCard>
          </li>
        </ul>
        <p v-else class="side-card__empty">В {{ prepositionalMonthLabel(props.monthKey) }} событий не запланировано.</p>
        <AppButton
          type="button"
          size="lg"
          variant="secondary"
          @click="emit('add-event')"
        >
          Добавить событие
        </AppButton>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { CalendarEvent } from '~/types/calendarEvent.types'
import { dateFromKey, MONTHS_GENITIVE, prepositionalMonthLabel } from '~/utils/calendarMath'
import {
  groupHolidayRanges,
  holidaysInMonth,
  type CalendarHoliday,
} from '~/utils/calendarHolidays'
import { pluralRu } from '~/utils/pluralRu'

const props = defineProps<{
  monthKey: string
  monthTitle: string
  calendarEvents: CalendarEvent[]
  holidays: CalendarHoliday[]
  nextYearHolidays: CalendarHoliday[]
  holidaysLoading: boolean
  holidaysError: boolean
}>()

const emit = defineEmits<{
  'add-event': []
  'edit-event': [id: string]
  'delete-event': [id: string]
  'holidays-retry': []
}>()

const cardId = useId()
const holidaysOpen = ref(false)
const eventsOpen = ref(false)
const expandedEventId = ref<string | null>(null)

function toggleEventDetails(eventId: string): void {
  expandedEventId.value = expandedEventId.value === eventId ? null : eventId
}

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const holidayYear = computed(() => Number(props.monthKey.slice(0, 4)))
const monthHolidays = computed(() =>
  holidaysInMonth(props.holidays, Number(props.monthKey.slice(5, 7)) - 1),
)
const januaryPreview = computed(() => holidaysInMonth(props.nextYearHolidays, 0))
const isUpcomingPreview = computed(
  () => !monthHolidays.value.length && januaryPreview.value.length > 0,
)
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

type CalendarEventItem = {
  id: string
  key: string
  dateLabel: string
  time: string
  title: string
}

const calendarEventItems = computed<CalendarEventItem[]>(() =>
  props.calendarEvents
    .filter((event) => event.dateKey.slice(0, 7) === props.monthKey)
    .map((event) => {
      const date = dateFromKey(event.dateKey)
      return {
        id: event.id,
        key: event.dateKey,
        dateLabel: `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()] ?? ''}, ${WEEKDAYS_SHORT[date.getDay()] ?? ''}`,
        time: event.time ?? '',
        title: event.title,
      }
    })
    .sort((a, b) => a.key.localeCompare(b.key) || (a.time || '24:00').localeCompare(b.time || '24:00'))
)

</script>

<style scoped lang="scss">
.side-card {
  border-block-start: var(--ui-border);
  padding-block: var(--space-2);
}

.side-card__head {
  @include heading-3;
  margin: 0;
}

.side-card .side-card__toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  inline-size: 100%;
  min-block-size: var(--control-height);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  text-align: start;

  :deep(.label) {
    justify-content: space-between;
    inline-size: 100%;
  }
}

.side-card__icon {
  display: grid;
  place-items: center;
  inline-size: var(--touch-target);
  color: var(--color-text-secondary);
}

.side-card__chevron {
  transition: transform var(--transition-standard);
  &.is-open { transform: rotate(180deg); }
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

.holiday-list, .side-card__timeline {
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
