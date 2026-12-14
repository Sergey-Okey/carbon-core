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
          <span class="day-panel__date">
            <span class="day-panel__day-num">{{ date.getDate() }}</span>
            <span class="day-panel__date-side">
              <span class="day-panel__month">{{ monthGenitiveRu }}</span>
              <span class="day-panel__weekday">{{ weekdayRuFull }}</span>
            </span>
          </span>
          <span v-if="statusText" class="day-panel__status" :class="`is-${statusTone}`">
            {{ statusText }}
          </span>
          <span v-else class="day-panel__stats">
            <span class="day-panel__stat">Задачи {{ tasks.length }}</span>
            <span class="day-panel__stat">Привычки {{ habits.length }}</span>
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
        <p class="day-empty__text">Ни задач, ни привычек — можно отдохнуть или запланировать задачи.</p>
        <AppButton
          type="button"
          size="lg"
          variant="secondary"
          class="day-empty__cta"
          @click="emit('add-task', dateKey)"
        >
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
            <li v-for="task in tasks" :key="task.id" class="task-entry">
              <CalendarItemCard
                :title="task.title"
                kind="task"
                :details-id="`${panelId}-task-${task.id}-details`"
                :expanded="expandedTaskId === task.id"
                :toggle-label="`${expandedTaskId === task.id ? 'Свернуть' : 'Показать'} сведения о задаче «${task.title}»`"
                :title-action="true"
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
                    <CircleCheck v-if="task.done" :size="18" aria-hidden="true" />
                    <Circle v-else :size="18" aria-hidden="true" />
                  </button>
                </template>
                <template #meta>
                  <span
                    v-if="task.targetTime"
                    class="calendar-item-card__meta-item calendar-item-card__meta-item--time"
                  >
                    <Clock3 :size="14" aria-hidden="true" />
                    <time>{{ task.targetTime }}</time>
                  </span>
                  <span
                    v-if="isTaskOverdue(task)"
                    class="calendar-item-card__meta-item calendar-item-card__meta-item--overdue"
                  >
                    <AlertTriangle :size="14" aria-hidden="true" />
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
                    <span class="task-row__meta-label">Теги</span>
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
                </template>
                <template #actions>
                  <AppButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    @click="emit('open-task', task.id)"
                  >
                    <Pencil :size="16" aria-hidden="true" />
                    Редактировать
                  </AppButton>
                  <AppButton
                    type="button"
                    size="sm"
                    variant="secondary"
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
                <CircleCheck v-if="habit.done" class="habit-row__icon" :size="18" aria-hidden="true" />
                <Circle v-else class="habit-row__icon" :size="18" aria-hidden="true" />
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
  Clock3,
  Circle,
  CircleCheck,
  Flame,
  Pencil,
  Trash2,
} from 'lucide-vue-next'
import type { Task, TaskTag } from '~/types/task.types'
import type { CalendarHabitEntry } from '~/composables/useCalendarData'
import type { DayLoad } from '~/utils/calendarMath'
import { MONTHS_GENITIVE } from '~/utils/calendarMath'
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
  'toggle-task': [id: string]
  'delete-task': [id: string]
  'move-overdue': [dateKey: string]
  'add-task': [dateKey: string]
  'toggle-habit': [taskId: string, dateKey: string]
}>()

const tagsStore = useTagsStore()
const panelId = useId()

const tasksOpen = ref(true)
const habitsOpen = ref(true)
const expandedTaskId = ref<string | null>(null)

// Панель дня по умолчанию раскрыта там, где она стоит рядом с сеткой (≥1024px),
// и свёрнута на стеке, где она уходит под сетку. На сервере — свёрнута (SSR-guard).
const PANEL_DESKTOP_QUERY = '(min-width: 1024px)'
const collapsed = ref(
  import.meta.client ? !window.matchMedia(PANEL_DESKTOP_QUERY).matches : true,
)

const isEmptyDay = computed(() => !props.tasks.length && !props.habits.length)

const doneHabits = computed(() => props.habits.filter((habit) => habit.done).length)

const overdueToMove = computed(() =>
  props.isToday ? props.globalOverdueCount : props.overdueCount
)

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
  const action = habit.done ? 'Снять отметку с привычки' : 'Отметить привычку'
  const streak = habit.streak > 0
    ? `, серия ${habit.streak} ${pluralRu(habit.streak, 'день', 'дня', 'дней')}`
    : ''
  return `${action} «${habit.title}»${streak}`
}
</script>

<style scoped lang="scss">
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
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-inline-size: 0;
}

.day-panel__day-num {
  // Одна грамматика с тогглами боковых карточек: заголовочная строка text-sm.
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.day-panel__date-side {
  display: flex;
  align-items: baseline;
  min-inline-size: 0;
}

.day-panel__month,
.day-panel__weekday {
  font-size: var(--text-xs);
  color: var(--color-text-secondary);
}

// Одна строка: «13 декабря, воскресенье» — шапка панели дня и тогглы
// боковых карточек держат одну высоту, колонка не «пляшет».
.day-panel__weekday::before {
  content: ', ';
}

.day-panel__stats {
  display: flex;
  gap: var(--space-3);
  min-inline-size: 0;
}

.day-panel__stat {
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-secondary);
  white-space: nowrap;
}

.day-panel__status {
  @include collapse-toggle-summary;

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

/* Кнопка на всю ширину полосы — в одну грамматику с «Добавить событие». */
.day-empty__cta {
  inline-size: 100%;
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
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.day-list > li + li {
  border-block-start: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
}

.habit-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  box-sizing: border-box;
  inline-size: 100%;
  min-block-size: var(--space-11);
  padding: var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background-color: transparent;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  transition:
    background-color var(--transition-standard),
    color var(--transition-standard);

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      background-color: color-mix(in srgb, var(--color-accent) 6%, transparent);
    }
  }
}

.task-row__complete {
  display: grid;
  place-items: center;
  min-block-size: var(--control-icon-size);
  min-inline-size: var(--control-icon-size);
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &.is-done {
    color: var(--color-success);
  }
}

@media (pointer: coarse) {
  .task-row__complete {
    min-block-size: var(--touch-target);
    min-inline-size: var(--touch-target);
  }
}

.task-entry {
  min-inline-size: 0;
}

.task-row__description {
  @include body-text;
  margin: 0;
  color: var(--color-text-secondary);
  overflow-wrap: anywhere;
}

.task-row__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.task-row__tag-list {
  display: grid;
  gap: var(--space-1);
}

.task-row__meta-label {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.task-row__tag {
  padding: var(--space-1) var(--space-2);
  border: 1px solid color-mix(in srgb, var(--tag-color) 45%, var(--color-border));
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--tag-color) 12%, var(--color-surface-2));
  color: var(--color-text-primary);
  font-size: var(--text-xs);
}

.task-row__horizon {
  color: var(--color-text-secondary);
}

/* Просроченность — текст и иконка в error; селектор с весом выше
   :deep-правила меты карточки (.calendar-item-card__meta[data-v] .calendar-item-card__meta-item), чтобы цвет не перебивался. */
.task-entry .calendar-item-card__meta-item--overdue.calendar-item-card__meta-item {
  color: var(--color-error);

  svg {
    color: var(--color-error);
  }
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

@include narrow {
  .day-panel__stats {
    flex-wrap: wrap;
  }
}
</style>
