<template>
  <aside class="day-panel" :aria-labelledby="`${panelId}-day`">
    <header class="day-panel__head">
      <h3 :id="`${panelId}-day`" class="day-panel__date">
        {{ formatDayRu(date) }}
      </h3>
      <p v-if="statusText" class="day-panel__status" :class="`is-${statusTone}`">
        {{ statusText }}
      </p>
      <button
        type="button"
        class="day-panel__toggle"
        :aria-expanded="!collapsed"
        :aria-controls="`${panelId}-body`"
        @click="collapsed = !collapsed"
      >
        <span class="visually-hidden">
          {{ collapsed ? 'Развернуть панель дня' : 'Свернуть панель дня' }}
        </span>
        <ChevronDown
          class="day-panel__chevron"
          :class="{ 'is-open': !collapsed }"
          :size="16"
          aria-hidden="true"
        />
      </button>
    </header>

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

          <ul v-show="tasksOpen" :id="`${panelId}-tasks-list`" class="day-list">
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

          <ul v-show="habitsOpen" :id="`${panelId}-habits-list`" class="day-list">
            <li v-for="habit in habits" :key="habit.id">
              <button
                type="button"
                class="habit-row"
                :class="{ 'is-done': habit.done }"
                :aria-pressed="habit.done"
                :aria-label="habitAria(habit)"
                @click="emit('toggle-habit', habit.id, dateKey)"
              >
                <span class="habit-check" aria-hidden="true">
                  <Check v-if="habit.done" :size="12" />
                </span>
                <span class="habit-title">{{ habit.title }}</span>
                <span v-if="habit.streak > 0" class="habit-streak">
                  <Flame :size="12" aria-hidden="true" />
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
import { AlertTriangle, Check, ChevronDown, ChevronRight, Flame } from 'lucide-vue-next'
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
// Панель дня стартует свёрнутой карточкой: справа сразу видны праздники,
// события и совет Тими. Разворачивают её, когда нужен состав дня.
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
  if (props.isTomorrow) return 'завтра'
  if (props.isToday) return 'сегодня'
  return ''
})

const statusTone = computed(() => {
  if (overdueToMove.value > 0) return 'bad'
  if (props.isOverloaded) return 'warn'
  return 'muted'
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
.day-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  flex: 0 0 auto;
  min-inline-size: 0;
  min-block-size: 0;
  padding: var(--panel-padding);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background-color: var(--color-surface-1);
  color: var(--color-text-primary);
}

.day-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-inline-size: 0;
}

.day-panel__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
}

.day-panel__toggle {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-8);
  block-size: var(--space-8);
  margin-inline-end: calc(-1 * var(--space-1));
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition: background-color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background-color: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
    }
  }

  @media (pointer: coarse) {
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
  }
}

.day-panel__chevron {
  transition: transform var(--transition-standard);

  &:not(.is-open) {
    transform: rotate(-90deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .day-panel__chevron {
    transition: none;
  }
}

.day-panel__date {
  @include heading-2;
  margin: 0;
  min-inline-size: 0;
  color: var(--color-text-primary);
}

.day-panel__status {
  @include caption-text;
  margin: 0;
  white-space: nowrap;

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
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-medium);
}

.day-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;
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
  border-inline-start: 2px solid transparent;

  &.is-overdue {
    border-inline-start-color: var(--color-error);
  }

  &.is-done {
    color: var(--color-text-muted);

    .task-row__title {
      text-decoration: line-through;
    }
  }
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
  overflow: hidden;
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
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
  font-size: var(--text-2xs);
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

.habit-check {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-5);
  block-size: var(--space-5);
  border: 1px solid color-mix(in srgb, var(--color-text-muted) 60%, transparent);
  border-radius: var(--radius-full);
  color: transparent;
}

.habit-row.is-done .habit-check {
  border-color: var(--color-accent);
  background-color: var(--color-accent);
  color: var(--color-accent-ink);
}

.habit-title {
  flex: 1 1 auto;
  overflow: hidden;
  font-size: var(--text-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.habit-streak {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 1px;
  color: var(--color-warning);
  font-size: var(--text-2xs);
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
  .day-panel {
    padding: var(--space-4);
  }

  .task-row,
  .habit-row {
    min-block-size: var(--space-11);
  }
}
</style>
