<template>
  <aside class="day-panel" :aria-labelledby="`${panelId}-day`">
    <h3 :id="`${panelId}-day`" class="day-panel__head">
      <button
        type="button"
        class="day-panel__toggle"
        :aria-expanded="!collapsed"
        :aria-controls="`${panelId}-body`"
        @click="collapsed = !collapsed"
      >
        <span class="day-panel__copy">
          <strong class="day-panel__date">{{ formatDayRu(date) }}</strong>
          <span v-if="statusText" class="day-panel__status" :class="`is-${statusTone}`">
            {{ statusText }}
          </span>
          <span v-else class="day-panel__status is-muted">
            {{ summaryText }}
          </span>
        </span>
        <span class="day-panel__icon">
          <ChevronDown
            class="day-panel__chevron"
            :class="{ 'is-open': !collapsed }"
            :size="18"
            aria-hidden="true"
          />
        </span>
      </button>
    </h3>

    <div :id="`${panelId}-body`" v-show="!collapsed" class="day-panel__body">
      <div v-if="isEmptyDay" class="day-empty">
        <p class="day-empty__title">День свободен</p>
        <p class="day-empty__text">Ни задач, ни привычек — можно отдохнуть или запланировать дело.</p>
        <AppButton type="button" size="sm" variant="secondary" @click="emit('add-task', dateKey)">
          Добавить задачу
        </AppButton>
      </div>

      <template v-else>
        <section class="day-group" :aria-labelledby="`${panelId}-tasks`">
          <h4 :id="`${panelId}-tasks`" class="day-group__head">
            <button
              type="button"
              class="day-group__toggle"
              :aria-expanded="tasksOpen"
              :aria-controls="`${panelId}-tasks-list`"
              @click="tasksOpen = !tasksOpen"
            >
              <ChevronDown
                class="day-group__chevron"
                :class="{ 'is-open': tasksOpen }"
                :size="14"
                aria-hidden="true"
              />
              <span class="day-group__label">Задачи</span>
              <span class="day-group__count">{{ tasks.length }}</span>
            </button>
          </h4>

          <ul v-show="tasksOpen" :id="`${panelId}-tasks-list`" class="day-list day-list--tasks">
            <li v-for="task in tasks" :key="task.id">
              <button
                type="button"
                class="task-row"
                :class="{ 'is-done': task.done, 'is-overdue': isTaskOverdue(task) }"
                :aria-label="`Открыть задачу «${task.title}»`"
                @click="emit('open-task', task.id)"
              >
                <span v-if="task.targetTime" class="task-row__time">{{ task.targetTime }}</span>
                <span class="task-row__main">
                  <span class="task-row__title">{{ task.title }}</span>
                  <span v-if="tagsOf(task).length" class="task-row__tags" aria-hidden="true">
                    <span
                      v-for="tag in tagsOf(task)"
                      :key="tag.id"
                      class="tag-dot"
                      :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
                    />
                  </span>
                </span>
                <span class="task-row__state">{{ taskState(task) }}</span>
                <ChevronRight class="task-row__chevron" :size="12" aria-hidden="true" />
              </button>
            </li>
          </ul>
          <p v-if="tasksOpen && !tasks.length" class="day-group__empty">Задач нет</p>
        </section>

        <section class="day-group" :aria-labelledby="`${panelId}-habits`">
          <h4 :id="`${panelId}-habits`" class="day-group__head">
            <button
              type="button"
              class="day-group__toggle"
              :aria-expanded="habitsOpen"
              :aria-controls="`${panelId}-habits-list`"
              @click="habitsOpen = !habitsOpen"
            >
              <ChevronDown
                class="day-group__chevron"
                :class="{ 'is-open': habitsOpen }"
                :size="14"
                aria-hidden="true"
              />
              <span class="day-group__label">Привычки</span>
              <span class="day-group__count">{{ doneHabits }}/{{ habits.length }}</span>
            </button>
          </h4>

          <ul v-show="habitsOpen" :id="`${panelId}-habits-list`" class="day-list day-list--habits">
            <li v-for="habit in habits" :key="habit.id">
              <button
                type="button"
                class="habit-row"
                :class="{ 'is-done': habit.done }"
                :aria-pressed="habit.done"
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
          <p v-if="habitsOpen && !habits.length" class="day-group__empty">Привычек нет</p>
        </section>
      </template>

      <section v-if="isOverloaded || overdueToMove > 0" class="day-hints" aria-label="Подсказки">
        <h4 class="visually-hidden">Подсказки</h4>

        <p v-if="isOverloaded" class="day-hint day-hint--overload">
          <AlertTriangle :size="14" aria-hidden="true" />
          <span>День перегружен: {{ load.workload }} {{ pluralRu(load.workload, 'задача', 'задачи', 'задач') }}</span>
        </p>

        <div v-if="overdueToMove > 0" class="day-hint day-hint--overdue">
          <p class="day-hint__text">
            <AlertTriangle :size="14" aria-hidden="true" />
            <span>
              {{ overdueToMove }}
              {{ pluralRu(overdueToMove, 'просроченная задача', 'просроченные задачи', 'просроченных задач') }},
              перенести?
            </span>
          </p>
          <AppButton
            type="button"
            size="sm"
            variant="secondary"
            @click="emit('move-overdue', dateKey)"
          >
            Перенести на завтра
          </AppButton>
        </div>
      </section>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  Flame,
} from 'lucide-vue-next'
import type { Task, TaskTag } from '~/types/task.types'
import type { CalendarHabitEntry } from '~/composables/useCalendarData'
import type { DayLoad } from '~/utils/calendarMath'
import { formatDayRu } from '~/utils/calendarMath'
import { pluralRu } from '~/utils/pluralRu'
import { useTagsStore } from '~/stores/tags.store'

const props = defineProps<{
  dateKey: string
  date: Date
  todayKey: string
  tasks: Task[]
  habits: CalendarHabitEntry[]
  load: DayLoad
  isToday: boolean
  isTomorrow: boolean
  isOverloaded: boolean
  overdueCount: number
  globalOverdueCount: number
}>()

const emit = defineEmits<{
  'open-task': [id: string]
  'move-overdue': [dateKey: string]
  'add-task': [dateKey: string]
  'toggle-habit': [taskId: string, dateKey: string]
}>()

const tagsStore = useTagsStore()
const panelId = useId()

// Обе группы по умолчанию раскрыты: день открывают ради содержимого.
// Свёрнутыми их держат, когда в дне десятки привычек и до задач не добраться.
const tasksOpen = ref(true)
const habitsOpen = ref(true)
// Панель дня стартует свёрнутой карточкой: справа сразу видны праздники
// и события месяца. Разворачивают её, когда нужен состав дня.
const collapsed = ref(true)

const isEmptyDay = computed(() => !props.tasks.length && !props.habits.length)

const doneHabits = computed(() => props.habits.filter((habit) => habit.done).length)

// Для сегодняшнего дня переносим общую просрочку: задачи сегодняшнего дня
// просроченными быть не могут, а вчерашние — могут.
const overdueToMove = computed(() =>
  props.isToday ? props.globalOverdueCount : props.overdueCount
)

// Один тихий статус вместо трёх пилюль: «сегодня» и число дел уже несут дата
// и счётчики разделов, поэтому здесь только то, что требует решения.
const statusText = computed(() => {
  if (overdueToMove.value > 0) {
    return `просрочено ${overdueToMove.value}`
  }
  if (props.isOverloaded) return 'день перегружен'
  return ''
})

const statusTone = computed(() => {
  if (overdueToMove.value > 0) return 'bad'
  if (props.isOverloaded) return 'warn'
  return 'muted'
})

// Свёрнутая карточка без статуса показывает состав дня, как списки задач
// показывают сводку: «2 задачи, 3 привычки».
const summaryText = computed(() => {
  const tasks = props.tasks.length
  const habits = props.habits.length
  if (!tasks && !habits) return 'день свободен'
  const parts: string[] = []
  if (tasks) parts.push(`${tasks} ${pluralRu(tasks, 'задача', 'задачи', 'задач')}`)
  if (habits) parts.push(`${habits} ${pluralRu(habits, 'привычка', 'привычки', 'привычек')}`)
  return parts.join(', ')
})

function tagsOf(task: Task): TaskTag[] {
  if (task.tags?.length) return task.tags
  return tagsStore.getTagsByIds(task.tagIds)
}

function isTaskOverdue(task: Task): boolean {
  return !task.done && props.dateKey < props.todayKey
}

function taskState(task: Task): string {
  if (task.done) return 'Выполнено'
  if (isTaskOverdue(task)) return 'Просрочено'
  return 'В работе'
}

function habitAria(habit: CalendarHabitEntry): string {
  const action = habit.done ? 'Снять отметку с привычки' : 'Отметить привычку'
  const streak = habit.streak > 0
    ? `, серия ${habit.streak} ${pluralRu(habit.streak, 'день', 'дня', 'дней')}`
    : ''
  return `${action} «${habit.title}»${streak}`
}
</script>

<style scoped lang="scss">
// Панель дня — та же сворачиваемая карточка, что списки задач: панель-оболочка,
// заголовок-кнопка с заголовком и сводкой, шеврон справа.
.day-panel {
  @include surface-panel;
  @include nest-shell(var(--radius-lg), var(--space-2));
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  flex: 0 0 auto;
  min-inline-size: 0;
  min-block-size: 0;
}

.day-panel__head {
  margin: 0;
  min-inline-size: 0;
}

.day-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-inline-size: 0;
}

.day-panel__toggle {
  @include collapse-toggle;
  min-block-size: var(--space-12);
}

.day-panel__copy {
  @include collapse-toggle-copy;
}

.day-panel__date {
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.day-panel__status {
  @include collapse-toggle-summary;

  &.is-muted {
    color: var(--color-text-muted);
  }

  &.is-warn {
    color: var(--color-warning);
  }

  &.is-bad {
    color: var(--color-error);
  }
}

.day-panel__icon {
  @include collapse-toggle-icon;
}

.day-panel__chevron {
  transition: transform var(--transition-standard);

  &.is-open {
    transform: rotate(180deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .day-panel__chevron {
    transition: none;
  }
}

.day-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px dashed color-mix(in srgb, var(--color-text-muted) 30%, transparent);
  border-radius: var(--radius-md);
}

.day-empty__title {
  margin: 0;
  font-size: var(--text-md);
  font-weight: var(--weight-semibold);
}

.day-empty__text {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
}

.day-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-inline-size: 0;
}

.day-group__head {
  margin: 0;
  min-inline-size: 0;
}

.day-group__toggle {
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

  &:hover {
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    min-block-size: var(--touch-target);
  }
}

.day-group__label {
  flex: 1 1 auto;
  min-inline-size: 0;
}

.day-group__chevron {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  transition: transform var(--transition-standard);

  &.is-open {
    transform: rotate(0deg);
  }

  &:not(.is-open) {
    transform: rotate(-90deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .day-group__chevron {
    transition: none;
  }
}

.day-group__count {
  min-inline-size: var(--space-8);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-medium);
  text-align: end;
}

.day-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.day-list--tasks {
  gap: var(--space-2);
}

.day-list--habits {
  gap: var(--space-2);
}

.task-row,
.habit-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  box-sizing: border-box;
  inline-size: 100%;
  min-block-size: var(--space-9);
  padding: var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background-color: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background-color: color-mix(in srgb, var(--color-accent) 7%, transparent);
    }
  }
}

.task-row {
  min-block-size: var(--space-14);
  padding: var(--space-3);
  border: var(--ui-border);
  border-inline-start: var(--ui-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface-2);

  &.is-overdue {
    border-inline-start-color: var(--color-error);
  }

  &.is-done {
    color: var(--color-text-muted);

    .task-row__title {
      color: var(--color-text-muted);
      text-decoration: line-through;
    }
  }
}

.habit-row {
  min-block-size: var(--space-14);
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background-color: var(--color-surface-2);
}

.task-row__time {
  flex: 0 0 auto;
  min-inline-size: var(--space-8);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.task-row__main {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 1px;
  min-inline-size: 0;
}

.task-row__title {
  @include text-clamp(2);
  @include body-text;
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
}

.task-row__tags {
  display: flex;
  gap: var(--space-1);
}

.tag-dot {
  inline-size: 6px;
  block-size: 6px;
  border-radius: var(--radius-full);
  background-color: var(--tag-color, var(--color-accent));
}

.task-row__state {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  white-space: nowrap;
}

.task-row.is-overdue .task-row__state {
  color: var(--color-error);
}

.task-row.is-done .task-row__state {
  color: var(--color-success);
}

.task-row__chevron {
  flex: 0 0 auto;
  color: var(--color-text-muted);
}

.habit-row.is-done {
  color: var(--color-text-muted);
}

.habit-row__icon {
  flex: 0 0 auto;
  color: var(--color-text-muted);
}

.habit-row.is-done .habit-row__icon {
  color: var(--color-accent);
}

.habit-title {
  flex: 1 1 auto;
  @include text-clamp(2);
  @include body-text;
  color: var(--color-text-primary);
  font-weight: var(--weight-medium);
}

.habit-row.is-done .habit-title {
  color: var(--color-text-muted);
}

.habit-streak {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-block-size: var(--space-8);
  margin-inline-start: auto;
  padding-inline: var(--space-2);
  border-radius: var(--radius-sm);
  background-color: var(--color-surface-3);
  color: var(--color-warning);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-semibold);
}

.day-group__empty {
  @include caption-text;
  margin: 0;
  color: var(--color-text-muted);
}

.day-hints {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.day-hint {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3);
  border: 1px solid color-mix(in srgb, var(--color-warning) 28%, transparent);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--color-warning) 7%, transparent);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.day-hint--overdue {
  flex-wrap: wrap;
  justify-content: space-between;
  border-color: color-mix(in srgb, var(--color-error) 28%, transparent);
  background-color: color-mix(in srgb, var(--color-error) 7%, transparent);
}

.day-hint__text {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}

.visually-hidden {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 767px) {
  .task-row,
  .habit-row {
    min-block-size: var(--space-11);
  }
}
</style>
