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
        <ul v-if="holidays.length" class="side-list">
          <li v-for="holiday in holidays" :key="`${holiday.day}-${holiday.title}`" class="side-row">
            <span class="side-row__mark">{{ holiday.day }}</span>
            <span class="side-row__text">{{ holiday.title }}</span>
          </li>
        </ul>
        <p v-else class="side-card__empty">В {{ monthTitle.toLowerCase() }} официальных праздников нет.</p>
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
        <ul v-if="events.length" class="side-list">
          <li v-for="event in events" :key="`${event.key}-${event.id}`" class="side-row">
            <span class="side-row__mark">
              {{ event.day }}
              <span class="side-row__weekday">{{ event.weekday }}</span>
            </span>
            <span class="side-row__text">
              <span v-if="event.time" class="side-row__time">{{ event.time }}</span>
              {{ event.title }}
            </span>
          </li>
        </ul>
        <p v-else class="side-card__empty">В {{ monthTitle.toLowerCase() }} событий не запланировано.</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import type { Task } from '~/types/task.types'
import { dateFromKey } from '~/utils/calendarMath'
import { holidaysInMonth } from '~/utils/calendarHolidays'
import { pluralRu } from '~/utils/pluralRu'

const props = defineProps<{
  monthKey: string
  monthTitle: string
  tasksByDay: Map<string, Task[]>
}>()

const cardId = useId()
// Карточки стоят стопкой свёрнутыми: заголовок и счётчик видны сразу,
// содержимое раскрывают по одной, когда нужно.
const holidaysOpen = ref(false)
const eventsOpen = ref(false)

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const holidays = computed(() => holidaysInMonth(Number(props.monthKey.slice(5, 7)) - 1))

const holidaysSummary = computed(() => {
  const count = holidays.value.length
  if (!count) return 'в этом месяце нет'
  return `${count} ${pluralRu(count, 'праздник', 'праздника', 'праздников')}`
})

type EventItem = {
  id: string
  key: string
  day: number
  weekday: string
  time: string
  title: string
}

const events = computed<EventItem[]>(() => {
  const items: EventItem[] = []
  for (const [key, tasks] of props.tasksByDay) {
    if (key.slice(0, 7) !== props.monthKey) continue
    const date = dateFromKey(key)
    for (const task of tasks) {
      if (task.done) continue
      items.push({
        id: task.id,
        key,
        day: date.getDate(),
        weekday: WEEKDAYS_SHORT[date.getDay()] ?? '',
        time: task.targetTime ?? '',
        title: task.title,
      })
    }
  }
  return items
    .sort((a, b) => a.key.localeCompare(b.key) || a.time.localeCompare(b.time))
    .slice(0, 12)
})

const eventsSummary = computed(() => {
  const count = events.value.length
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

.side-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.side-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  padding-block: var(--space-1);
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.side-row__mark {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: baseline;
  justify-content: flex-end;
  min-inline-size: var(--space-7);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.side-row__weekday {
  margin-inline-start: 0.15em;
  font-size: var(--text-2xs);
}

.side-row__text {
  min-inline-size: 0;
  color: var(--color-text-secondary);
}

.side-row__time {
  color: var(--color-text-muted);
  font-variant-numeric: tabular-nums;
}

.side-card__empty {
  @include caption-text;
  margin: 0;
  color: var(--color-text-muted);
}
</style>
