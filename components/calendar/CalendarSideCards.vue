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
          <ChevronDown
            class="side-card__chevron"
            :class="{ 'is-open': holidaysOpen }"
            :size="14"
            aria-hidden="true"
          />
          <PartyPopper class="side-card__icon" :size="15" aria-hidden="true" />
          <span class="side-card__title">Праздники</span>
          <span v-if="holidays.length" class="side-card__count">{{ holidays.length }}</span>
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
          <ChevronDown
            class="side-card__chevron"
            :class="{ 'is-open': eventsOpen }"
            :size="14"
            aria-hidden="true"
          />
          <CalendarDays class="side-card__icon" :size="15" aria-hidden="true" />
          <span class="side-card__title">События</span>
          <span v-if="events.length" class="side-card__count">{{ events.length }}</span>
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

    <section class="side-card side-card--tim" :aria-labelledby="`${cardId}-tim`">
      <h3 :id="`${cardId}-tim`" class="side-card__head">
        <button
          type="button"
          class="side-card__toggle"
          :aria-expanded="timOpen"
          :aria-controls="`${cardId}-tim-body`"
          @click="timOpen = !timOpen"
        >
          <ChevronDown
            class="side-card__chevron"
            :class="{ 'is-open': timOpen }"
            :size="14"
            aria-hidden="true"
          />
          <Sparkles class="side-card__icon" :size="15" aria-hidden="true" />
          <span class="side-card__title">Тими</span>
        </button>
      </h3>
      <div v-show="timOpen" :id="`${cardId}-tim-body`" class="side-card__body">
        <p class="side-tip">{{ tip }}</p>
        <button type="button" class="side-tip__next" @click="nextTip">Ещё совет</button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarDays, ChevronDown, PartyPopper, Sparkles } from 'lucide-vue-next'
import type { Task } from '~/types/task.types'
import { dateFromKey } from '~/utils/calendarMath'
import { holidaysInMonth } from '~/utils/calendarHolidays'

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
const timOpen = ref(false)

const WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб']

const holidays = computed(() => holidaysInMonth(Number(props.monthKey.slice(5, 7)) - 1))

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

const TIPS = [
  'Один большой шаг в день лучше семи мелких раз в неделю.',
  'Сначала самое трудное — пока голова свежая и день ещё не растащили.',
  'Перегруженный день не про силу воли. Уберите одну задачу, а не сон.',
  'Привычка держится на месте в расписании, а не на настроении.',
  'Просроченное не копится — оно переносится. Решите, куда, и идите дальше.',
  'Пустой блок в календаре — тоже план. Он защищает отдых.',
  'Начать с двух минут честнее, чем ждать вдохновения на два часа.',
  'Неделя без цели — это семь дней реакций вместо решений.',
]

// Первый совет выбирается детерминированно, чтобы сервер и клиент
// отрисовали одно и то же; случайность появляется только по кнопке.
function stableTipIndex(): number {
  const seed = Number(props.monthKey.replace(/\D/g, ''))
  return (Number.isFinite(seed) ? seed : 1) % TIPS.length
}

const tipIndex = ref(stableTipIndex())
const tip = computed(() => TIPS[tipIndex.value])

function nextTip() {
  if (TIPS.length < 2) return
  let next = tipIndex.value
  while (next === tipIndex.value) next = Math.floor(Math.random() * TIPS.length)
  tipIndex.value = next
}
</script>

<style scoped lang="scss">
.side-cards {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-inline-size: 0;
}

.side-card {
  padding: var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface-1);
  color: var(--color-text-primary);
}

.side-card__head {
  margin: 0;
  min-inline-size: 0;
}

.side-card__toggle {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-block-size: var(--space-9);
  margin: 0;
  padding: var(--space-1) var(--space-2);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  text-align: start;
  cursor: pointer;
  transition: background var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background-color: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
    }
  }
}

.side-card__title {
  flex: 1 1 auto;
  min-inline-size: 0;
}

.side-card__icon {
  flex: 0 0 auto;
  color: var(--color-text-muted);
}

.side-card__chevron {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  transition: transform var(--transition-standard);

  &:not(.is-open) {
    transform: rotate(-90deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .side-card__chevron {
    transition: none;
  }
}

.side-card__count {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-medium);
}

.side-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2) var(--space-2);
  min-inline-size: 0;
}

// Списки карточек длинные? Сначала растёт колонка справа и получает
// собственную прокрутку; карточка не режет содержимое до нечитаемого.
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

.side-card--tim {
  border-color: color-mix(in srgb, var(--color-accent) 28%, var(--ui-border-color));
  background-color: color-mix(in srgb, var(--color-accent) 6%, var(--color-surface-1));
}

.side-tip {
  @include body-text;
  margin: 0;
  color: var(--color-text-primary);
}

.side-tip__next {
  align-self: flex-start;
  padding: var(--space-1) 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      color: var(--color-text-primary);
    }
  }
}
</style>
