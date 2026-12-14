<template>
  <section class="calendar" aria-label="Календарь">
    <div class="calendar__toolbar">
      <div class="calendar__period">
        <h2 class="calendar__month" aria-live="polite">
          {{ mode === 'month' ? monthTitle : yearTitle }}
        </h2>
      </div>
      <AppSegmentedControl
        class="calendar__mode"
        size="sm"
        :model-value="mode"
        :options="MODE_OPTIONS"
        label="Режим календаря"
        @update:model-value="setMode"
      />
      <div class="calendar__nav">
        <AppButton
          type="button"
          size="sm"
          variant="secondary"
          icon-only
          class="calendar__arrow-button"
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
          class="calendar__arrow-button"
          :aria-label="nextLabel"
          @click="step(1)"
        >
          <ChevronRight :size="16" aria-hidden="true" />
        </AppButton>
        <AppButton
          type="button"
          size="sm"
          variant="secondary"
          class="calendar__reset"
          :disabled="isResetDisabled"
          :aria-label="resetLabel"
          @click="resetToToday"
        >
          <Undo2 :size="16" aria-hidden="true" />
          Сброс
        </AppButton>
      </div>
    </div>

    <div v-if="mode === 'month'" class="calendar__body">
      <CalendarMonthGrid
        :matrix="monthMatrix"
        :dots-by-day="dotsByDay"
        :load-by-day="loadByDay"
        :tasks-by-day="tasksByDay"
        :overdue-by-day="overdueByDay"
        :holidays-by-day="holidaysByDay"
        :selected-key="selectedKey"
        :today-key="todayKey"
        :month-title="monthTitle"
        :view-year="viewYear"
        :view-month="viewMonth"
        :overload="overload"
        @select="handleSelect"
        @navigate="handleNavigate"
        @add-task="emit('add-task', $event)"
        @add-event="openCalendarEventForm"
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
          @toggle-task="completeCalendarTask"
          @move-overdue="emit('move-overdue', $event)"
          @add-task="emit('add-task', $event)"
          @toggle-habit="(taskId, dateKey) => emit('toggle-habit', taskId, dateKey)"
          @delete-task="deleteCalendarTask"
        />

        <CalendarSideCards
          :month-key="monthKey"
          :month-title="monthTitle"
          :calendar-events="calendarEvents"
          :holidays="holidays"
          :next-year-holidays="nextYearHolidays"
          :holidays-loading="holidaysLoading"
          :holidays-error="holidaysError"
          @holidays-retry="holidaysRetry"
          @add-event="openSelectedDateEventForm"
          @delete-event="deleteCalendarEvent"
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

    <CalendarEventForm
      v-if="eventDateKey"
      :date-key="eventDateKey"
      @close="eventDateKey = ''"
      @save="saveCalendarEvent"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-vue-next'
import { useCalendarData } from '~/composables/useCalendarData'
import { useCalendarHolidays } from '~/composables/useCalendarHolidays'
import { useCalendarReminders } from '~/composables/useCalendarReminders'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import type { NewCalendarEvent } from '~/types/calendarEvent.types'
import { browserLog } from '~/utils/browserLog'
import {
  dateFromKey,
  getDateKey,
  isOverloaded,
  shiftDateKey,
  toDateKey,
} from '~/utils/calendarMath'
import { useNotification } from '~/composables/useNotification'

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

const calendarEventsStore = useCalendarEventsStore()
const tasksStore = useTasksStore()
const { warning, info, success } = useNotification()
const { confirm } = useConfirm()
const { scheduleCalendarReminder } = useCalendarReminders()
const { toggleTask } = useTaskActions()
const eventDateKey = ref('')
const calendarEvents = computed(() => calendarEventsStore.events)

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

// Единственный вызов useCalendarHolidays на календарь: данные праздников
// нужны и боковой карточке, и сетке месяца (проп holidays-by-day).
const holidayYear = computed(() => Number(monthKey.value.slice(0, 4)))
const isDecember = computed(() => Number(monthKey.value.slice(5, 7)) === 12)
const {
  holidays,
  nextYearHolidays,
  loading: holidaysLoading,
  error: holidaysError,
  retry: holidaysRetry,
} = useCalendarHolidays(holidayYear, isDecember)

const holidaysByDay = computed<Map<string, string>>(() => {
  const map = new Map<string, string>()
  for (const holiday of holidays.value) {
    map.set(toDateKey(holidayYear.value, holiday.month, holiday.day), holiday.title)
  }
  for (const holiday of nextYearHolidays.value) {
    map.set(toDateKey(holidayYear.value + 1, holiday.month, holiday.day), holiday.title)
  }
  return map
})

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

const previousLabel = computed(() =>
  mode.value === 'year' ? 'Предыдущий год' : 'Предыдущий месяц'
)

const nextLabel = computed(() =>
  mode.value === 'year' ? 'Следующий год' : 'Следующий месяц'
)

const resetLabel = 'Сброс — вернуться к сегодняшнему дню'

const isResetDisabled = computed(() => {
  if (mode.value !== 'month') return false
  const today = dateFromKey(todayKey.value)
  return (
    selectedKey.value === todayKey.value &&
    viewYear.value === today.getFullYear() &&
    viewMonth.value === today.getMonth()
  )
})

function resetToToday() {
  selectedKey.value = todayKey.value
  goToToday()
  mode.value = 'month'
}

function setMode(value: string) {
  mode.value = value === 'year' ? 'year' : 'month'
}

function step(direction: number) {
  const currentDay = selectedDate.value.getDate()
  if (mode.value === 'year') shiftYear(direction)
  else shiftMonth(direction)

  const daysInMonth = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  selectedKey.value = getDateKey(
    new Date(viewYear.value, viewMonth.value, Math.min(currentDay, daysInMonth))
  )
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

function openCalendarEventForm(dateKey: string) {
  eventDateKey.value = dateKey
}

function openSelectedDateEventForm() {
  openCalendarEventForm(selectedKey.value)
}

function completeCalendarTask(id: string) {
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (!task || task.done) return

  toggleTask(id)
  success(`Задача «${task.title}» выполнена`)
}

async function deleteCalendarTask(id: string) {
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (!task) return

  const ok = await confirm(`Удалить задачу «${task.title}»?`)
  if (!ok) return

  tasksStore.deleteTask(id)
  info(`«${task.title}» удалено`)
}

async function deleteCalendarEvent(id: string) {
  const event = calendarEventsStore.events.find((item) => item.id === id)
  if (!event) return

  const ok = await confirm(`Удалить событие «${event.title}»?`)
  if (!ok) return

  calendarEventsStore.removeCalendarEvent(id)
  info(`Событие «${event.title}» удалено`)
}

async function saveCalendarEvent(input: NewCalendarEvent) {
  const calendarEvent = calendarEventsStore.addCalendarEvent(input)
  if (!calendarEvent) {
    warning('Не удалось сохранить событие. Проверьте название, дату и время.')
    return
  }

  eventDateKey.value = ''
  if (!calendarEvent.time) return

  try {
    await scheduleCalendarReminder({
      kind: 'event',
      title: calendarEvent.title,
      dateKey: calendarEvent.dateKey,
      time: calendarEvent.time,
    })
  } catch (error) {
    browserLog.warn('calendar', 'Event reminder scheduling failed', {
      message: error instanceof Error ? error.message : String(error),
    })
    warning('Событие сохранено, но уведомления не настроены.')
  }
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
  container-type: inline-size;
  color: var(--color-text-primary);
}

.calendar__nav {
  display: flex;
  grid-area: nav;
  gap: var(--space-1);
}

.calendar__nav :deep(.calendar__arrow-button),
.calendar__nav :deep(.calendar__reset) {
  border: var(--ui-border);
  background-color: var(--color-surface-2);
  color: var(--color-text-primary);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      border-color: color-mix(in srgb, var(--color-accent) 35%, var(--ui-border-color));
      background-color: color-mix(in srgb, var(--color-accent) 12%, var(--color-surface-2));
    }
  }
}

.calendar__reset {
  margin-inline-start: var(--space-1);
}

.calendar__toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  grid-template-areas: 'period mode nav';
  align-items: center;
  gap: var(--space-3);
}

.calendar__period {
  display: flex;
  grid-area: period;
  align-items: center;
  gap: var(--space-3);
  min-inline-size: 0;
}

.calendar__month {
  @include heading-2;
  flex: 0 0 auto;
  min-inline-size: 11.5rem;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.calendar__mode {
  grid-area: mode;
  inline-size: 13rem;
}

@container (max-width: 560px) {
  .calendar__toolbar {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'period period'
      'mode nav';
  }

  .calendar__period {
    inline-size: 100%;
  }

  .calendar__mode {
    inline-size: 100%;
    max-inline-size: 11rem;
  }

  .calendar__nav {
    justify-self: end;
  }
}

.calendar__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  grid-template-rows: minmax(0, 1fr);
  gap: var(--space-4);
  align-items: stretch;
  flex: 1 1 auto;
  min-block-size: 0;
  min-inline-size: 0;
}

.calendar__side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-block-size: 0;
  min-inline-size: 0;
  padding-block-end: var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

@media (max-height: 720px) {
  .calendar {
    block-size: auto;
  }

  .calendar__body {
    flex: 0 0 auto;
    grid-template-rows: auto;
  }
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
  .calendar__body {
    gap: var(--space-3);
  }

}

@include narrow {
  .calendar__toolbar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'period' 'mode' 'nav';
  }

  .calendar__mode {
    inline-size: 100%;
    max-inline-size: none;
  }

  .calendar__nav {
    justify-self: end;
  }
}
</style>
