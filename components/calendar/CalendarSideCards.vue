<template>
  <div class="side-cards">
    <section class="side-card" :aria-labelledby="`${cardId}-holidays`">
      <h3 :id="`${cardId}-holidays`" class="side-card__head">
        <button
          type="button"
          class="side-card__toggle"
          :aria-expanded="holidaysOpen"
          :aria-controls="`${cardId}-holidays-body`"
          @click="holidaysOpen = !holidaysOpen"
        >
          <span class="side-card__copy">
            <strong class="side-card__title">Праздники</strong>
            <span class="side-card__summary">{{ holidaysSummary }}</span>
          </span>
          <span class="side-card__icon">
            <ChevronDown
              class="side-card__chevron"
              :class="{ 'is-open': holidaysOpen }"
              :size="18"
              aria-hidden="true"
            />
          </span>
        </button>
      </h3>
      <div v-show="holidaysOpen" :id="`${cardId}-holidays-body`" class="side-card__body">
        <p v-if="loading" class="side-card__empty" role="status" aria-live="polite">
          Загружаем официальные праздники…
        </p>
        <p v-else-if="error" class="holiday-error" role="alert">
          Не удалось загрузить праздники.
          <button type="button" class="holiday-error__retry" @click="retry">Повторить</button>
        </p>
        <template v-else-if="holidayRanges.length">
          <ul class="holiday-list">
            <li
              v-for="(range, index) in holidayRanges"
              :key="range.key"
              class="holiday-row"
              :style="{ '--item-index': index }"
            >
              <span class="side-card__date-badge">{{ range.label }}</span>
              <span class="holiday-row__text">
                <span class="holiday-row__title">{{ range.title }}</span>
                <span class="holiday-row__meta">{{ range.meta }}</span>
              </span>
            </li>
          </ul>
        </template>
        <p v-else class="side-card__empty">
          В {{ monthTitle.toLowerCase() }} официальных праздников нет.
        </p>
      </div>
    </section>

    <section class="side-card" :aria-labelledby="`${cardId}-events`">
      <h3 :id="`${cardId}-events`" class="side-card__head">
        <button
          type="button"
          class="side-card__toggle"
          :aria-expanded="eventsOpen"
          :aria-controls="`${cardId}-events-body`"
          @click="eventsOpen = !eventsOpen"
        >
          <span class="side-card__copy">
            <strong class="side-card__title">События</strong>
            <span class="side-card__summary">{{ eventsSummary }}</span>
          </span>
          <span class="side-card__icon">
            <ChevronDown
              class="side-card__chevron"
              :class="{ 'is-open': eventsOpen }"
              :size="18"
              aria-hidden="true"
            />
          </span>
        </button>
      </h3>
      <div v-show="eventsOpen" :id="`${cardId}-events-body`" class="side-card__body">
        <ul v-if="calendarEventItems.length" class="side-card__timeline">
          <li
            v-for="(event, index) in calendarEventItems"
            :key="`${event.key}-${event.id}`"
            class="side-card__timeline-item"
            :style="{ '--item-index': index }"
          >
            <span class="side-card__timeline-dot" aria-hidden="true"></span>
            <span class="side-card__timeline-time">{{ event.time || '—' }}</span>
            <CalendarItemCard
              class="side-card__timeline-card"
              :title="event.title"
              kind="event"
              :details-id="`${cardId}-event-${event.id}-details`"
              :expanded="expandedEventId === event.id"
              :toggle-label="`${expandedEventId === event.id ? 'Свернуть' : 'Показать'} сведения о событии «${event.title}»`"
              @toggle-details="toggleEventDetails(event.id)"
            >
              <template #meta>
                <span class="side-card__timeline-date">{{ event.dateLabel }}</span>
              </template>
              <template #details>
                <dl class="calendar-item-card__facts">
                  <div class="calendar-item-card__fact">
                    <CalendarDays
                      class="calendar-item-card__fact-icon"
                      :size="18"
                      aria-hidden="true"
                    />
                    <dt class="calendar-item-card__fact-label">Дата</dt>
                    <dd class="calendar-item-card__fact-value">{{ event.dateLabel }}</dd>
                  </div>
                  <div class="calendar-item-card__fact calendar-item-card__fact--time">
                    <Clock3
                      class="calendar-item-card__fact-icon"
                      :size="18"
                      aria-hidden="true"
                    />
                    <dt class="calendar-item-card__fact-label">Время</dt>
                    <dd class="calendar-item-card__fact-value">{{ event.time || 'Не указано' }}</dd>
                  </div>
                </dl>
              </template>
              <template #actions>
                <AppButton
                  type="button"
                  size="sm"
                  variant="secondary"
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
        <p v-else class="side-card__empty">В {{ monthTitle.toLowerCase() }} событий не запланировано.</p>
        <AppButton
          type="button"
          size="sm"
          variant="secondary"
          @click="emit('add-event')"
        >
          <Plus :size="16" aria-hidden="true" />
          Добавить событие
        </AppButton>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, ChevronDown, Clock3, Plus, Trash2 } from 'lucide-vue-next'
import type { CalendarEvent } from '~/types/calendarEvent.types'
import { useCalendarHolidays } from '~/composables/useCalendarHolidays'
import { dateFromKey, MONTHS_GENITIVE } from '~/utils/calendarMath'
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
}>()

const emit = defineEmits<{
  'add-event': []
  'delete-event': [id: string]
}>()

const cardId = useId()
// Карточки стоят стопкой свёрнутыми: заголовок и счётчик видны сразу,
// содержимое раскрывают по одной, когда нужно.
const holidaysOpen = ref(false)
const eventsOpen = ref(false)
const expandedEventId = ref<string | null>(null)

function toggleEventDetails(eventId: string): void {
  expandedEventId.value = expandedEventId.value === eventId ? null : eventId
}

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const holidayYear = computed(() => Number(props.monthKey.slice(0, 4)))
const isDecember = computed(() => Number(props.monthKey.slice(5, 7)) === 12)
const {
  holidays,
  nextYearHolidays,
  loading,
  error,
  retry,
} = useCalendarHolidays(holidayYear, isDecember)
const monthHolidays = computed(() =>
  holidaysInMonth(holidays.value, Number(props.monthKey.slice(5, 7)) - 1),
)
const januaryPreview = computed(() => holidaysInMonth(nextYearHolidays.value, 0))
const isUpcomingPreview = computed(
  () => !monthHolidays.value.length && januaryPreview.value.length > 0,
)
const holidayItems = computed(() =>
  isUpcomingPreview.value ? januaryPreview.value : monthHolidays.value,
)
const visibleHolidayYear = computed(() =>
  isUpcomingPreview.value ? holidayYear.value + 1 : holidayYear.value,
)

// Подряд идущие дни с одинаковым названием схлопываются в одну плашку
// с диапазоном, чтобы повторяющиеся строки не вытесняли другие праздники.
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

const holidaysSummary = computed(() => {
  if (loading.value) return 'загрузка'
  if (error.value) return 'не удалось загрузить'
  const count = holidayRanges.value.length
  if (!count && isUpcomingPreview.value) {
    return `далее: ${januaryPreview.value[0]?.title.toLowerCase() ?? 'праздники'}`
  }
  if (!count) return 'в этом месяце нет'
  return `${count} ${pluralRu(count, 'праздник', 'праздника', 'праздников')}`
})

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
    .sort((a, b) => a.key.localeCompare(b.key) || a.time.localeCompare(b.time))
    .slice(0, 12)
)

const eventsSummary = computed(() => {
  const count = calendarEventItems.value.length
  if (!count) return 'в этом месяце нет'
  return `${count} ${pluralRu(count, 'событие', 'события', 'событий')}`
})
</script>

<style scoped lang="scss">
.side-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-inline-size: 0;
}

// Карточка — та же оболочка, что у сворачиваемых списков страницы задач:
// панель, вложенный заголовок-кнопка и одинаковая свёрнутая высота.
.side-card {
  @include surface-panel;
  @include nest-shell(var(--radius-lg), var(--space-2));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-inline-size: 0;
}

.side-card__head {
  margin: 0;
  min-inline-size: 0;
}

.side-card__toggle {
  @include collapse-toggle;
  min-block-size: var(--space-12);
}

.side-card__copy {
  @include collapse-toggle-copy;
}

.side-card__title {
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.side-card__summary {
  @include collapse-toggle-summary;
}

.side-card__icon {
  @include collapse-toggle-icon;
}

.side-card__chevron {
  transition: transform var(--transition-standard);

  &.is-open {
    transform: rotate(180deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .side-card__chevron {
    transition: none;
  }
}

.side-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-1) var(--space-1);
  min-inline-size: 0;
}

.holiday-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

// Дата-бейдж праздника: ровная колонка «12» / «12–14» на глухом фоне.
.side-card__date-badge {
  flex: 0 0 auto;
  min-inline-size: var(--space-12);
  padding-inline: var(--space-2);
  padding-block: var(--space-1);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  border: 1px solid color-mix(in srgb, var(--color-text-secondary) 55%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.holiday-row {
  @include cell-appear(var(--item-index, 0));
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: var(--space-3);
  align-items: center;
  min-inline-size: 0;
}

.holiday-row__text {
  display: grid;
  gap: var(--space-1);
  min-inline-size: 0;
}

.holiday-row__title {
  font-size: var(--text-sm);
  color: var(--color-text-primary);
  overflow-wrap: break-word;
}

.holiday-row__meta {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

// Вертикальная рельса событий (аддендум 1, вариант B): колонка маркера первой,
// 1px-линия центрирована на её оси, точка накладывается на линию по построению.
.side-card__timeline {
  position: relative;
  display: grid;
  gap: var(--space-3);                 /* между соседними событиями §2.2 */
  margin: 0;
  padding: 0;
  list-style: none;
  min-inline-size: 0;

  &::before {
    content: '';
    position: absolute;
    inset-block: var(--space-2) var(--space-2);
    inset-inline-start: calc(var(--space-2) / 2);  /* ось колонки маркера (8px → 4px) */
    inline-size: 1px;                    /* исключение §2: 1px границы */
    translate: -50% 0;                   /* центр 1px-линии на оси */
    background-color: var(--ui-border-color);
  }
}

.side-card__timeline-item {
  @include cell-appear(var(--item-index, 0));
  position: relative;                  /* строка поверх ::before списка */
  display: grid;
  grid-template-columns: var(--space-2) minmax(var(--space-10), auto) minmax(0, 1fr);
  grid-template-areas: 'marker time card';
  gap: var(--space-2);
  align-items: start;
  min-inline-size: 0;
}

.side-card__timeline-dot {
  grid-area: marker;
  inline-size: var(--space-2);
  block-size: var(--space-2);
  margin-block-start: var(--space-4);
  border-radius: var(--radius-full);
  background-color: var(--color-accent);  /* единый акцент с точками сетки месяца */
}

.side-card__timeline-time {
  grid-area: time;
  margin-block-start: var(--space-3);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  white-space: nowrap;
  text-align: end;
}

.side-card__timeline-card {
  grid-area: card;
  min-inline-size: 0;
}

.side-card__timeline-date {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

.side-card__empty {
  @include caption-text;
  margin: 0;
  color: var(--color-text-muted);
}

.holiday-error {
  @include caption-text;
  margin: 0;
  color: var(--color-text-secondary);
}

.holiday-error__retry {
  min-block-size: var(--touch-target);
  padding-inline: var(--space-2);
  border: 0;
  background: transparent;
  color: var(--color-accent);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
