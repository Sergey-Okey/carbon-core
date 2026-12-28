<template>
  <aside class="day-panel" :aria-labelledby="`${panelId}-day`">
    <h3 :id="`${panelId}-day`" class="day-panel__date" aria-live="polite">
      <time :datetime="dateKey">{{ date.getDate() }} {{ monthGenitiveRu }}</time>
      <span>{{ weekdayRuFull }}</span>
    </h3>

    <CalendarAgendaSection title="Задачи" heading="h4">
      <template #action>
        <AppButton type="button" variant="ghost" icon-only aria-label="Добавить задачу" @click="emit('add-task', dateKey)">
          <Plus :size="20" aria-hidden="true" />
        </AppButton>
      </template>
      <p v-if="!tasks.length" class="day-create__note">На этот день задач нет</p>
      <ul v-else class="day-list">
        <li v-for="task in tasks" :key="task.id" class="task-entry">
          <CalendarItemCard
            :title="task.title"
            kind="task"
            :details-id="`${panelId}-task-${task.id}-details`"
            :expanded="expandedTaskId === task.id"
            :toggle-label="`${expandedTaskId === task.id ? 'Свернуть' : 'Показать'} сведения о задаче «${task.title}»`"
            title-action
            :title-action-label="`Открыть задачу «${task.title}», ${taskPeriodTitle(task).toLowerCase()}`"
            :done="task.done"
            :overdue="isTaskOverdue(task)"
            @open="emit('open-task', task.id)"
            @toggle-details="toggleTaskDetails(task.id)"
          >
            <template #leading>
              <button
                type="button"
                class="task-row__complete"
                :class="{ 'is-done': task.done }"
                :disabled="task.done"
                :aria-label="task.done ? `Задача «${task.title}» выполнена` : `Выполнить задачу «${task.title}»`"
                @click.stop="emit('toggle-task', task.id)"
              >
                <CircleCheck v-if="task.done" :size="20" aria-hidden="true" />
                <Circle v-else :size="20" aria-hidden="true" />
              </button>
            </template>
            <template v-if="task.targetTime || isTaskOverdue(task) || taskPeriodKey(task)" #meta>
              <span
                v-if="task.targetTime"
                class="calendar-item-card__meta-item calendar-item-card__meta-item--time"
              >
                <Clock3 :size="16" aria-hidden="true" />
                <time>{{ task.targetTime }}</time>
              </span>
              <span
                v-if="isTaskOverdue(task)"
                class="calendar-item-card__meta-item calendar-item-card__meta-item--overdue"
              >
                <AlertTriangle :size="16" aria-hidden="true" />
                <span>Просрочена</span>
              </span>
              <span
                v-if="taskPeriodKey(task)"
                class="calendar-item-card__meta-item task-row__horizon"
              >
                {{ taskPeriodTitle(task) }}
              </span>
            </template>
            <template #details>
              <p v-if="task.description" class="task-row__description">
                {{ task.description }}
              </p>
              <div v-if="tagsOf(task).length" class="task-row__tag-list">
                <ul class="task-row__tags" aria-label="Теги">
                  <li
                    v-for="tag in tagsOf(task)"
                    :key="tag.id"
                    class="task-row__tag"
                    :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
                  >
                    {{ tag.name }}
                  </li>
                </ul>
              </div>
              <form
                v-if="!task.done"
                class="task-move"
                @submit.prevent="emit('move-task', task.id, moveDate)"
              >
                <AppDatePicker
                  :id="`${panelId}-move-${task.id}`"
                  v-model="moveDate"
                  :label="`Новая дата задачи «${task.title}»`"
                  placeholder="Дата"
                />
                <AppButton
                  type="submit"
                  size="md"
                  variant="secondary"
                  :disabled="!moveDate || moveDate === dateKey"
                >
                  Перенести
                </AppButton>
              </form>
            </template>
            <template #actions>
              <AppButton
                type="button"
                size="md"
                variant="ghost"
                @click="emit('open-task', task.id)"
              >
                <Pencil :size="16" aria-hidden="true" />
                Изменить
              </AppButton>
              <AppButton
                type="button"
                size="md"
                variant="ghost"
                class="calendar-item-card__danger-action"
                @click="emit('delete-task', task.id)"
              >
                <Trash2 :size="16" aria-hidden="true" />
                Удалить задачу
              </AppButton>
            </template>
          </CalendarItemCard>
        </li>
      </ul>

      <div v-if="overdueToMove" class="day-hint">
        <span>{{ overdueToMove === 1 ? 'Есть просроченная задача' : 'Есть просроченные задачи' }}</span>
        <AppButton type="button" variant="secondary" @click="emit('move-overdue', dateKey)">
          Перенести на завтра
        </AppButton>
      </div>
    </CalendarAgendaSection>

    <CalendarAgendaSection title="События" heading="h4" :open-request="eventOpenRequest">
      <template #action>
        <AppButton type="button" variant="ghost" icon-only aria-label="Добавить событие" @click="emit('add-event')">
          <Plus :size="20" aria-hidden="true" />
        </AppButton>
      </template>
      <CalendarDayEvents
        v-if="events.length"
        :date-key="dateKey"
        :events="events"
        @edit-event="emit('edit-event', $event)"
        @delete-event="emit('delete-event', $event)"
      />
      <p v-else class="day-create__note">Событий нет</p>
    </CalendarAgendaSection>

    <CalendarAgendaSection v-if="habits.length" title="Привычки" heading="h4">
      <p class="habit-date">
        <time :datetime="dateKey">{{ weekdayRuFull }}, {{ date.getDate() }} {{ monthGenitiveRu }}</time>
      </p>
      <p v-if="dateKey > todayKey" class="day-create__note">
        Отметить привычки можно в выбранный день.
      </p>
      <ul :id="`${panelId}-habits-list`" class="day-list">
        <li v-for="habit in habits" :key="habit.id">
          <button
            type="button"
            class="habit-row"
            :class="{ 'is-done': habit.done }"
            :aria-pressed="habit.done"
            :disabled="habit.done || dateKey > todayKey"
            :aria-label="habitAria(habit)"
            @click="emit('toggle-habit', habit.id, dateKey)"
          >
            <CircleCheck v-if="habit.done" class="habit-row__icon" :size="20" aria-hidden="true" />
            <Circle v-else class="habit-row__icon" :size="20" aria-hidden="true" />
            <span class="habit-title">{{ habit.title }}</span>
            <span v-if="habit.streak > 0" class="habit-streak">
              <Flame :size="14" aria-hidden="true" />
              <span aria-hidden="true">{{ habit.streak }}</span>
            </span>
          </button>
        </li>
      </ul>
    </CalendarAgendaSection>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AlertTriangle from 'lucide-vue-next/dist/esm/icons/triangle-alert.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Clock3 from 'lucide-vue-next/dist/esm/icons/clock-3.js'
import Circle from 'lucide-vue-next/dist/esm/icons/circle.js'
import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
import Pencil from 'lucide-vue-next/dist/esm/icons/pencil.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { CalendarEvent } from '~/types/calendarEvent.types'
import type { Task, TaskTag } from '~/types/task.types'
import type { CalendarHabitEntry } from '~/composables/useCalendarData'
import { MONTHS_GENITIVE } from '~/utils/calendarMath'
import { pluralRu } from '~/utils/pluralRu'
import { useTagsStore } from '~/stores/tags.store'

const props = defineProps<{
  dateKey: string
  date: Date
  todayKey: string
  tasks: Task[]
  events: CalendarEvent[]
  eventOpenRequest?: number
  habits: CalendarHabitEntry[]
  isToday: boolean
  overdueCount: number
  globalOverdueCount: number
}>()

const emit = defineEmits<{
  'open-task': [id: string]
  'add-event': []
  'edit-event': [id: string]
  'delete-event': [id: string]
  'move-task': [id: string, dateKey: string]
  'toggle-task': [id: string]
  'delete-task': [id: string]
  'move-overdue': [dateKey: string]
  'add-task': [dateKey: string]
  'toggle-habit': [taskId: string, dateKey: string]
}>()

const tagsStore = useTagsStore()
const panelId = useId()

const expandedTaskId = ref<string | null>(null)

const moveDate = ref('')
watch(expandedTaskId, () => { moveDate.value = props.dateKey })
watch(() => props.dateKey, () => {
  expandedTaskId.value = null
})

const overdueToMove = computed(() =>
  props.isToday ? props.globalOverdueCount : props.overdueCount
)

const monthGenitiveRu = computed(() => MONTHS_GENITIVE[props.date.getMonth()] ?? '')

const weekdayRuFull = computed(() =>
  props.date.toLocaleDateString('ru-RU', { weekday: 'long' })
)

function tagsOf(task: Task): TaskTag[] {
  if (task.tags?.length) return task.tags
  return tagsStore.getTagsByIds(task.tagIds)
}

function isTaskOverdue(task: Task): boolean {
  return !task.done && props.dateKey < props.todayKey
}

const TASK_HORIZON_TYPES: ReadonlySet<Task['type']> = new Set([
  'TASK_WEEK',
  'TASK_MONTH',
  'TASK_YEAR',
])

const TASK_TYPE_TITLES: Record<Task['type'], string> = {
  HABIT: 'Привычка',
  TASK_DAY: 'День',
  TASK_WEEK: 'Неделя',
  TASK_MONTH: 'Месяц',
  TASK_YEAR: 'Год',
  PURCHASE: 'Покупка',
}

function taskPeriodKey(task: Task): boolean {
  return TASK_HORIZON_TYPES.has(task.type)
}

function taskPeriodTitle(task: Task): string {
  return TASK_TYPE_TITLES[task.type]
}

function toggleTaskDetails(taskId: string): void {
  expandedTaskId.value = expandedTaskId.value === taskId ? null : taskId
}

function habitAria(habit: CalendarHabitEntry): string {
  const action = habit.done ? 'Выполнено' : 'Отметить привычку'
  const streak = habit.streak > 0
    ? `, серия ${habit.streak} ${pluralRu(habit.streak, 'день', 'дня', 'дней')}`
    : ''
  return `${action} «${habit.title}»${streak}`
}
</script>

<style scoped lang="scss">
.day-panel {
  display: grid;
  gap: var(--space-3);
  min-inline-size: 0;
}

.day-panel__date {
  @include heading-1;
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-2) 0;

  span {
    font-size: var(--text-md);
    font-weight: var(--weight-normal);
    color: var(--color-text-secondary);
  }
}

.day-list, .task-row__tags {
  padding: 0;
  margin: 0;
  list-style: none;
}

.day-list > li + li {
  border-block-start: var(--ui-border);
}

.habit-row, .task-row__complete {
  display: flex;
  align-items: center;
  min-inline-size: var(--touch-target);
  min-block-size: var(--touch-target);
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-md);
  text-align: start;

  &:not(:disabled) {
    cursor: pointer;

    &:hover { color: var(--color-text-primary); }
  }

  &:focus-visible { @include focus-ring; }
  &.is-done { color: var(--color-success); }
}

.task-row__complete { justify-content: center; }

.habit-row {
  inline-size: 100%;
  min-block-size: var(--space-12);
  padding-block: var(--space-1);
}

.habit-row__icon {
  margin-inline: calc((var(--touch-target) - 1em) / 2);
  font-size: var(--text-xl);
  flex: none;
}

.habit-date {
  margin: 0;
  padding: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);

  &::first-letter { text-transform: uppercase; }
}

.habit-title {
  color: var(--color-text-primary);
  overflow-wrap: anywhere;
  flex: 1;
}

.is-done .habit-title {
  color: var(--color-text-secondary);
  text-decoration: line-through;
}

.habit-streak {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-inline-start: var(--space-2);
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
}

.day-create__note, .task-row__description {
  margin: 0;
  padding-block-end: var(--space-2);
  font-size: var(--text-md);
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.task-row__description { white-space: pre-wrap; }

.task-row__tags, .task-move, .day-hint {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.task-row__tag {
  border-inline-start: var(--space-1) solid var(--tag-color);
  padding-inline-start: var(--space-2);
  overflow-wrap: anywhere;
}

.task-move > :first-child { flex: 1 1 9rem; }

.day-hint {
  padding-block: var(--space-2);
  color: var(--color-text-secondary);
}

.calendar-item-card__meta-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

@include mobile {
  .task-move, .day-hint {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .task-move > :deep(.app-button), .day-hint > :deep(.app-button) {
    inline-size: 100%;
  }
}

.calendar-item-card__meta-item--overdue { color: var(--color-error); }
</style>
