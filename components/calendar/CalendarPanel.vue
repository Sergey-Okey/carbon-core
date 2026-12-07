<template>
  <section class="calendar" aria-label="Календарь">
    <header class="calendar__header">
      <div class="calendar__intro">
        <h1 class="calendar__title">Календарь</h1>
      </div>

      <div class="calendar__actions">
        <AppButton type="button" size="sm" variant="secondary" @click="selectToday">
          Сегодня
        </AppButton>
      </div>
    </header>

    <div class="calendar__toolbar">
      <div class="calendar__period">
        <h2 class="calendar__month" aria-live="polite">
          {{ mode === 'month' ? monthTitle : yearTitle }}
        </h2>
        <div class="calendar__arrows">
          <AppButton
            type="button"
            size="sm"
            variant="secondary"
            icon-only
            :aria-label="previousLabel"
            @click="step(-1)"
          >
            <ChevronLeft :size="16" aria-hidden="true" />
          </AppButton>
          <AppButton
            type="button"
            size="sm"
            variant="secondary"
            icon-only
            :aria-label="nextLabel"
            @click="step(1)"
          >
            <ChevronRight :size="16" aria-hidden="true" />
          </AppButton>
        </div>
      </div>
      <AppSegmentedControl
        class="calendar__mode"
        size="sm"
        :model-value="mode"
        :options="MODE_OPTIONS"
        label="Режим календаря"
        @update:model-value="setMode"
      />
    </div>

    <section
      v-if="attentionItems.length"
      class="calendar-attention"
      aria-label="Требует внимания сегодня"
    >
      <h2 class="calendar-attention__title">Требует внимания сегодня</h2>
      <ul class="calendar-attention__list">
        <li v-for="item in attentionItems" :key="item.id">
          <button type="button" class="attention-row" @click="selectToday">
            <AlertTriangle :size="14" aria-hidden="true" />
            <span class="attention-row__label">{{ item.label }}</span>
            <span class="attention-row__hint">{{ item.hint }}</span>
          </button>
        </li>
      </ul>
    </section>

    <div v-if="mode === 'month'" class="calendar__body">
      <CalendarMonthGrid
        :matrix="monthMatrix"
        :dots-by-day="dotsByDay"
        :load-by-day="loadByDay"
        :tasks-by-day="tasksByDay"
        :overdue-by-day="overdueByDay"
        :selected-key="selectedKey"
        :today-key="todayKey"
        :month-title="monthTitle"
        :view-year="viewYear"
        :view-month="viewMonth"
        :overload="overload"
        @select="handleSelect"
        @navigate="handleNavigate"
      />

      <div class="calendar__side">
        <CalendarDayPanel
          :date-key="selectedKey"
          :date="selectedDate"
          :today-key="todayKey"
          :tasks="selectedTasks"
          :habits="selectedHabits"
          :load="selectedLoad"
          :is-today="isSelectedToday"
          :is-tomorrow="isSelectedTomorrow"
          :is-overloaded="selectedIsOverloaded"
          :overdue-count="selectedOverdueCount"
          :global-overdue-count="monthSummary.overdue"
          @open-task="emit('open-task', $event)"
          @move-overdue="emit('move-overdue', $event)"
          @add-task="emit('add-task', $event)"
          @toggle-habit="(taskId, dateKey) => emit('toggle-habit', taskId, dateKey)"
        />

        <CalendarSideCards
          :month-key="monthKey"
          :month-title="monthTitle"
          :tasks-by-day="tasksByDay"
        />
      </div>
    </div>

    <CalendarYearGrid
      v-else
      :year="viewYear"
      :months="yearMatrix"
      :active-month="viewMonth"
      @select-month="openMonth"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { useCalendarData } from '~/composables/useCalendarData'
import {
  dateFromKey,
  getDateKey,
  isOverloaded,
  shiftDateKey,
} from '~/utils/calendarMath'
import { pluralRu } from '~/utils/pluralRu'

const emit = defineEmits<{
  'open-task': [id: string]
  'move-overdue': [dateKey: string]
  'add-task': [dateKey: string]
  'toggle-habit': [taskId: string, dateKey: string]
}>()

const MODE_OPTIONS = [
  { label: 'Месяц', value: 'month' },
  { label: 'Год', value: 'year' },
]

const {
  todayKey,
  viewYear,
  viewMonth,
  monthTitle,
  yearTitle,
  monthMatrix,
  yearMatrix,
  tasksByDay,
  loadByDay,
  dotsByDay,
  habitsByDay,
  overload,
  overdueByDay,
  todayLoad,
  monthSummary,
  loadForDay,
  habitEntriesForDay,
  setView,
  shiftMonth,
  shiftYear,
  goToToday,
} = useCalendarData()

const mode = ref<'month' | 'year'>('month')
const selectedKey = ref(todayKey.value)

const selectedDate = computed(() => dateFromKey(selectedKey.value))

const monthKey = computed(
  () => `${viewYear.value}-${String(viewMonth.value + 1).padStart(2, '0')}`
)

const selectedTasks = computed(() => tasksByDay.value.get(selectedKey.value) ?? [])

const selectedHabits = computed(
  () => habitsByDay.value.get(selectedKey.value) ?? habitEntriesForDay(selectedKey.value)
)

const selectedLoad = computed(
  () => loadByDay.value.get(selectedKey.value) ?? loadForDay(selectedKey.value)
)

const selectedIsOverloaded = computed(() =>
  isOverloaded(selectedLoad.value, overload.value)
)

const isSelectedToday = computed(() => selectedKey.value === todayKey.value)

const isSelectedTomorrow = computed(
  () => selectedKey.value === shiftDateKey(todayKey.value, 1)
)

const selectedOverdueCount = computed(
  () =>
    selectedTasks.value.filter(
      (task) => !task.done && selectedKey.value < todayKey.value
    ).length
)

type AttentionItem = {
  id: string
  label: string
  hint: string
}

const attentionItems = computed<AttentionItem[]>(() => {
  const items: AttentionItem[] = []
  const overdue = monthSummary.value.overdue

  if (overdue > 0) {
    items.push({
      id: 'overdue',
      label: `${overdue} ${pluralRu(overdue, 'просроченная задача', 'просроченные задачи', 'просроченных задач')}`,
      hint: 'открыть сегодня',
    })
  }

  if (isOverloaded(todayLoad.value, overload.value)) {
    items.push({
      id: 'overload',
      label: `Сегодня перегружено задач: ${todayLoad.value.workload}`,
      hint: 'разгрузить день',
    })
  }

  return items.slice(0, 2)
})

const previousLabel = computed(() =>
  mode.value === 'year' ? 'Предыдущий год' : 'Предыдущий месяц'
)

const nextLabel = computed(() =>
  mode.value === 'year' ? 'Следующий год' : 'Следующий месяц'
)

function setMode(value: string) {
  mode.value = value === 'year' ? 'year' : 'month'
}

function step(direction: number) {
  const currentDay = selectedDate.value.getDate()
  if (mode.value === 'year') shiftYear(direction)
  else shiftMonth(direction)

  // Стрелки месяца/года — явный переход: выбранный день переезжает вместе
  // с видом на то же число, а не остаётся в прошлом месяце.
  const daysInMonth = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  selectedKey.value = getDateKey(
    new Date(viewYear.value, viewMonth.value, Math.min(currentDay, daysInMonth))
  )
}

function selectToday() {
  goToToday()
  selectedKey.value = todayKey.value
  mode.value = 'month'
}

function handleSelect(key: string) {
  selectedKey.value = key
  const date = dateFromKey(key)
  if (date.getFullYear() !== viewYear.value || date.getMonth() !== viewMonth.value) {
    setView(date.getFullYear(), date.getMonth())
  }
}

function handleNavigate(payload: { months: number }) {
  shiftMonth(payload.months)
}

function openMonth(month: number) {
  const currentDay = selectedDate.value.getDate()
  setView(viewYear.value, month)
  const daysInMonth = new Date(viewYear.value, month + 1, 0).getDate()
  selectedKey.value = getDateKey(
    new Date(viewYear.value, month, Math.min(currentDay, daysInMonth))
  )
  mode.value = 'month'
}
</script>

<style scoped lang="scss">
.calendar {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  block-size: 100%;
  min-block-size: 0;
  min-inline-size: 0;
  color: var(--color-text-primary);
}

.calendar__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
}

.calendar__intro {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-inline-size: 0;
}

.calendar__title {
  @include heading-1;
  color: var(--color-text-primary);
}

.calendar__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.calendar__arrows {
  display: flex;
  gap: var(--space-1);
}

.calendar__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.calendar__period {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-inline-size: 0;
}

.calendar__month {
  @include heading-2;
  color: var(--color-text-primary);
}

.calendar__mode {
  flex: 0 0 auto;
  inline-size: min(100%, 13rem);
}

.calendar-attention {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--color-warning) 28%, transparent);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--color-warning) 7%, transparent);
}

.calendar-attention__title {
  margin: 0;
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.02em;
}

.calendar-attention__list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.attention-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  padding: var(--space-2);
  border: none;
  border-radius: var(--radius-sm);
  background-color: transparent;
  color: var(--color-text-primary);
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition: background-color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background-color: color-mix(in srgb, var(--color-warning) 10%, transparent);
    }
  }
}

.attention-row__label {
  flex: 1 1 auto;
  min-inline-size: 0;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
}

.attention-row__hint {
  @include caption-text;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.calendar__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  // Явная строка 1fr: иначе неявная auto-строка растягивается по содержимому
  // панели дня (девять привычек) и выталкивает сетку за экран.
  grid-template-rows: minmax(0, 1fr);
  gap: var(--space-4);
  align-items: stretch;
  flex: 1 1 auto;
  min-block-size: 0;
  min-inline-size: 0;
}

// Правая колонка — стопка карточек. Раскрытые карточки не растягивают
// страницу: колонка листается сама, сетка месяца остаётся на месте.
.calendar__side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-block-size: 0;
  min-inline-size: 0;
  padding-block-end: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

@media (max-width: 1023px) {
  .calendar__body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
  }

  .calendar__side {
    overflow-y: visible;
    padding-block-end: 0;
  }
}

@media (max-width: 767px) {
  .calendar__header {
    align-items: stretch;
  }

  .calendar__actions {
    justify-content: space-between;
  }

  .calendar__mode {
    inline-size: 100%;
  }

  .calendar__body {
    gap: var(--space-3);
  }

  .attention-row__hint {
    display: none;
  }

  .attention-row {
    min-block-size: var(--space-11);
  }
}
</style>
