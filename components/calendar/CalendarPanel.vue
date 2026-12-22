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
        :event-counts-by-day="eventCountsByDay"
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
        @add-task="createTaskOnDay"
        @add-event="openCalendarEventForm"
      />

      <div ref="agenda" class="calendar__side" role="region" aria-label="Сведения календаря" tabindex="0">
        <CalendarDayPanel
          :date-key="selectedKey"
          :date="selectedDate"
          :today-key="todayKey"
          :tasks="selectedTasks"
          :events="selectedEvents"
          @add-event="openSelectedDateEventForm"
          @edit-event="editCalendarEvent"
          @delete-event="deleteCalendarEvent"
          @move-task="moveCalendarTask"
          :habits="selectedHabits"
          :is-today="isSelectedToday"
          :overdue-count="selectedOverdueCount"
          :global-overdue-count="movableOverdue.length"
          @open-task="emit('open-task', $event)"
          @toggle-task="completeCalendarTask"
          @move-overdue="moveOverdue"
          @add-task="emit('add-task', $event)"
          @toggle-habit="(taskId, dateKey) => emit('toggle-habit', taskId, dateKey)"
          @delete-task="deleteCalendarTask"
        />

        <CalendarSideCards
          :month-key="monthKey"
          :holidays="holidays"
          :next-year-holidays="nextYearHolidays"
          :holidays-loading="holidaysLoading"
          :holidays-error="holidaysError"
          @holidays-retry="holidaysRetry"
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
      :event="editingEvent"
      @close="closeEventForm"
      @save="saveCalendarEvent"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import Undo2 from 'lucide-vue-next/dist/esm/icons/undo-2.js'
import { useCalendarData } from '~/composables/useCalendarData'
import { useCalendarHolidays } from '~/composables/useCalendarHolidays'
import { useCalendarReminders } from '~/composables/useCalendarReminders'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import type { CalendarEvent, NewCalendarEvent } from '~/types/calendarEvent.types'
import { browserLog } from '~/utils/browserLog'
import {
  isDateKey,
  dateFromKey,
  getDateKey,
  shiftDateKey,
  toDateKey,
} from '~/utils/calendarMath'
import { useNotification } from '~/composables/useNotification'

const emit = defineEmits<{
  'open-task': [id: string]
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
const { scheduleCalendarReminder, cancelEventReminders } = useCalendarReminders()
const { toggleTask } = useTaskActions()
const eventDateKey = ref('')
const editingEvent = ref<CalendarEvent>()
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
  eventCountsByDay,
  overload,
  overdueByDay,
  canEditTask,
  overdueTasks,
  habitEntriesForDay,
  setView,
  shiftMonth,
  shiftYear,
  goToToday,
} = useCalendarData()

const mode = ref<'month' | 'year'>('month')
const selectedKey = ref(todayKey.value)
const agenda = ref<HTMLElement>()
watch(selectedKey, () => { if (agenda.value) agenda.value.scrollTop = 0 })

const selectedEvents = computed(() =>
  calendarEvents.value
    .filter(event => event.dateKey === selectedKey.value)
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
)
const movableOverdue = computed(() => overdueTasks.value.filter(task => canEditTask(task.id)))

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

const isSelectedToday = computed(() => selectedKey.value === todayKey.value)

const selectedOverdueCount = computed(
  () =>
    selectedTasks.value.filter(
      (task) => !task.done && canEditTask(task.id) && selectedKey.value < todayKey.value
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

function createTaskOnDay(key: string) {
  handleSelect(key)
  emit('add-task', key)
}

function handleNavigate(payload: { months: number }) {
  shiftMonth(payload.months)
}

function closeEventForm() {
  eventDateKey.value = ''
  editingEvent.value = undefined
}

function editCalendarEvent(id: string) {
  const event = calendarEventsStore.events.find(item => item.id === id)
  if (!event) return
  editingEvent.value = event
  eventDateKey.value = event.dateKey
}

function openCalendarEventForm(dateKey: string) {
  editingEvent.value = undefined
  eventDateKey.value = dateKey
}

function openSelectedDateEventForm() {
  openCalendarEventForm(selectedKey.value)
}

async function rescheduleTasks(ids: string[], dateKey: string) {
  if (!isDateKey(dateKey)) return
  const moved = tasksStore.tasks.filter(task =>
    ids.includes(task.id) && !task.done && canEditTask(task.id) && task.targetDate !== dateKey
  )
  if (!moved.length) return
  for (const task of moved) tasksStore.updateTask(task.id, { targetDate: dateKey })
  handleSelect(dateKey)
  if (moved.length === 1) {
    success(`Задача перенесена на ${dateFromKey(dateKey).toLocaleDateString('ru-RU')}.`)
  }
  for (const task of moved) {
    if (!task.targetTime) continue
    try {
      await scheduleCalendarReminder({
        kind: 'task',
        taskId: task.id,
        title: task.title,
        dateKey,
        time: task.targetTime,
      })
    } catch (error) {
      browserLog.warn('calendar', 'Task reminder scheduling failed', {
        message: error instanceof Error ? error.message : String(error),
      })
      warning('Задача сохранена, но уведомления не настроены.')
    }
  }
}

function moveCalendarTask(id: string, dateKey: string) {
  if (!selectedTasks.value.some(task => task.id === id)) return
  return rescheduleTasks([id], dateKey)
}

async function moveOverdue() {
  const source = selectedKey.value
  const pending = () => movableOverdue.value.filter(task =>
    source === todayKey.value || task.targetDate === source
  )
  const ids = new Set(pending().map(task => task.id))
  if (!ids.size) return
  const ok = await confirm(
    `Перенести просроченные задачи (${ids.size}) на завтра?`,
    { confirmLabel: 'Перенести' }
  )
  if (!ok || source !== selectedKey.value) return
  await rescheduleTasks(
    pending().map(task => task.id).filter(id => ids.has(id)),
    shiftDateKey(todayKey.value, 1)
  )
}

function completeCalendarTask(id: string) {
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (!task || task.done || !canEditTask(id)) return

  toggleTask(id)
  success(`Задача «${task.title}» выполнена`)
}

async function deleteCalendarTask(id: string) {
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (!task) return

  const ok = await confirm(`Удалить задачу «${task.title}»?`)
  if (!ok || !canEditTask(id) || !selectedTasks.value.some(item => item.id === id)) return

  tasksStore.deleteTask(id)
  info(`«${task.title}» удалено`)
}

async function deleteCalendarEvent(id: string) {
  const event = calendarEventsStore.events.find((item) => item.id === id)
  if (!event) return

  const ok = await confirm(`Удалить событие «${event.title}»?`)
  if (!ok) return

  calendarEventsStore.removeCalendarEvent(id)
  await cancelEventReminders(id).catch(() => warning('Не удалось отменить напоминания.'))
  info(`Событие «${event.title}» удалено`)
}

async function saveCalendarEvent(input: NewCalendarEvent) {
  const previous = editingEvent.value
  const calendarEvent = previous
    ? calendarEventsStore.updateCalendarEvent(previous.id, input)
    : calendarEventsStore.addCalendarEvent(input)
  if (!calendarEvent) {
    warning('Не удалось сохранить событие. Проверьте название, дату и время.')
    return
  }

  closeEventForm()
  handleSelect(calendarEvent.dateKey)

  try {
    if (!calendarEvent.time) {
      if (previous) await cancelEventReminders(calendarEvent.id)
      return
    }
    await scheduleCalendarReminder({
      kind: 'event',
      eventId: calendarEvent.id,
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
    justify-self: start;
  }
}

.calendar__body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(21rem, 33%, 28rem);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--space-4);
  align-items: stretch;
  flex: 1 1 auto;
  min-block-size: 0;
  min-inline-size: 0;
}

.calendar__side {
  @include hide-scrollbar;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-block-size: 0;
  min-inline-size: 0;
  contain: size;
  overflow-y: auto;
  overscroll-behavior-y: contain;

  > * { flex: 0 0 auto; }

  &:focus-visible {
    outline: var(--focus-ring-width) solid var(--color-text-secondary);
    outline-offset: var(--space-1);
  }
}

@media (max-height: 720px), (min-width: 768px) and (max-width: 1023px) {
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
    contain: none;
    overflow: visible;
    overscroll-behavior-y: auto;
  }
}

@media (max-width: 767px) {
  .calendar__toolbar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'period' 'mode' 'nav';
  }

  .calendar__mode {
    inline-size: 100%;
    max-inline-size: none;
  }

  .calendar__nav {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    justify-self: stretch;
    gap: var(--space-2);
  }

  .calendar__nav :deep(.calendar__arrow-button),
  .calendar__nav :deep(.calendar__reset) {
    inline-size: 100%;
    min-block-size: var(--touch-target);
    margin-inline-start: 0;
    border-radius: var(--radius-sm);
  }

  .calendar__body {
    gap: var(--space-3);
  }

}

</style>
