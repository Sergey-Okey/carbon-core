<template>
  <section class="live" :aria-label="meta.title">
    <header>
      <span class="icon"><component :is="meta.icon" :size="16" aria-hidden="true" /></span>
      <h3>{{ meta.title }}</h3>
      <button type="button" class="icon" aria-label="Закрыть виджет" @click="emit('close')">
        <X :size="17" aria-hidden="true" />
      </button>
    </header>

    <div v-if="kind === 'tasks'" class="chips">
      <button v-for="item in filters" :key="item.id" type="button" :aria-pressed="filter === item.id"
        @click="filter = item.id; limit = pageSize">{{ item.label }}</button>
    </div>

    <template v-if="kind === 'calendar'">
      <div class="week-heading">
        <button type="button" class="icon" aria-label="Предыдущая неделя" @click="chooseDay(shiftDateKey(day, -7))">
          <ChevronLeft :size="17" aria-hidden="true" />
        </button>
        <span>{{ shortDate(day) }}{{ day === today ? ' · сегодня' : '' }}</span>
        <button type="button" class="icon" aria-label="Следующая неделя" @click="chooseDay(shiftDateKey(day, 7))">
          <ChevronRight :size="17" aria-hidden="true" />
        </button>
      </div>
      <div class="week">
        <button v-for="(key, index) in week" :key="key" type="button" :aria-label="shortDate(key)"
          :aria-pressed="key === day" @click="chooseDay(key)">
          <small>{{ WEEKDAYS_RU[index] }}</small>
          {{ dateFromKey(key).getDate() }}
          <span class="dot" :class="{ marked: markedDays.has(key) }" />
        </button>
      </div>
      <div v-for="event in events.slice(0, limit)" :key="event.id" class="row">
        <CalendarDays :size="16" aria-hidden="true" />
        <span class="copy">{{ event.title }}</span>
        <small v-if="event.time">{{ event.time }}</small>
      </div>
    </template>

    <template v-if="kind === 'stats'">
      <div class="chips">
        <button v-for="days in ranges" :key="days" type="button" :aria-pressed="days === range"
          @click="range = days; inspected = null">{{ days }} дней</button>
      </div>
      <div class="stats">
        <div class="metric"><strong>{{ total }}</strong><small>Выполнено</small></div>
        <div class="metric"><strong>{{ activeDays }}</strong><small>Активных дней</small></div>
        <div class="metric"><strong>{{ openCount }}</strong><small>Открытых задач</small></div>
      </div>
      <div class="chart">
        <button v-for="point in points" :key="point.key" type="button" :aria-pressed="inspected === point.key"
          :aria-label="shortDate(point.key) + ': ' + point.count" @click="inspected = point.key">
          <span :class="{ empty: !point.count, faded: inspected && inspected !== point.key }"
            :style="{ height: (point.count / max) * 100 + '%' }" />
        </button>
      </div>
      <small aria-live="polite">
        {{ picked ? shortDate(picked.key) + ' · ' + picked.count + ' ' + pluralRu(picked.count, 'выполнение', 'выполнения', 'выполнений') : 'Нажми на столбик, чтобы увидеть день' }}
      </small>
    </template>

    <template v-else-if="kind === 'boards'">
      <template v-if="selectedBoard">
        <div class="chips">
          <button v-for="board in branches.boards" :key="board.id" type="button"
            :aria-pressed="selectedBoard.id === board.id" @click="boardId = board.id">{{ board.name }}</button>
        </div>
        <div class="metric">
          {{ doneCount }} из {{ boardTasks.length }} выполнено
          <span class="track"><span :style="{ width: (100 * doneCount / (boardTasks.length || 1)) + '%' }" /></span>
        </div>
      </template>
      <small v-else>Пока нет досок.</small>
    </template>

    <template v-else>
      <small v-if="!rows.length && !events.length">{{ emptyLabel }}</small>
      <button v-for="{ task, done, note } in visible" :key="task.id" type="button" class="row"
        role="checkbox" :aria-checked="done" :aria-label="task.title" :disabled="locked(task)" @click="toggle(task, done)">
        <span class="check" :class="{ checked: done }"><Check v-if="done" :size="14" aria-hidden="true" /></span>
        <span class="copy">
          <span :class="{ done }">{{ task.title }}</span>
          <small v-if="note">{{ note }}</small>
        </span>
      </button>
      <small v-if="error" role="alert">Не удалось сохранить отметку. Попробуй ещё раз.</small>
      <button v-if="rows.length > limit || events.length > limit" class="more" type="button" @click="limit += pageSize">Показать ещё</button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { isTimiTaskOverdue, timiLocalMinute } from '~/utils/timiTaskDue'
import { useNow } from '@vueuse/core'
import BarChart2 from 'lucide-vue-next/dist/esm/icons/chart-no-axes-column.js'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import ClipboardList from 'lucide-vue-next/dist/esm/icons/clipboard-list.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import Repeat from 'lucide-vue-next/dist/esm/icons/repeat.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import type { TimiLiveWidgetKind } from '~/composables/useTimi'
import type { Task } from '~/types/task.types'
import { useTaskActions } from '~/composables/useTaskActions'
import { useTasksStore } from '~/stores/tasks.store'
import { useBranchesStore, collectBoardLinkedTaskIds } from '~/stores/branches.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { mergeActivityCounts } from '~/utils/analyticsMath'
import { dateFromKey, getDateKey, shiftDateKey, WEEKDAYS_RU } from '~/utils/calendarMath'
import { computeHabitStat } from '~/utils/habitStats'
import { reminderCompletionDateKey } from '~/utils/reminderSchedule'
import { pluralRu } from '~/utils/pluralRu'
import { isHorizonTask } from '~/utils/taskArchive'

const props = defineProps<{ kind: TimiLiveWidgetKind }>()
const emit = defineEmits<{ close: [] }>()
const widgets = {
  tasks: { title: 'Задачи', icon: ClipboardList },
  habits: { title: 'Привычки', icon: Repeat },
  calendar: { title: 'Календарь', icon: CalendarDays },
  stats: { title: 'Статистика', icon: BarChart2 },
  boards: { title: 'Доски', icon: LayoutGrid },
}
const meta = computed(() => widgets[props.kind])
const filters = [
  { id: 'today', label: 'Сегодня' }, { id: 'open', label: 'Открытые' },
  { id: 'overdue', label: 'Просрочены' }, { id: 'done', label: 'Готовые' },
] as const
const ranges = [7, 14, 30]
const pageSize = 6
const limit = ref(pageSize)
const error = ref(false)
const tasks = useTasksStore()
const branches = useBranchesStore()
const calendar = useCalendarEventsStore()
const { toggleTask } = useTaskActions()
const now = useNow({ scheduler: callback => useIntervalFn(callback, 60_000) })
const today = computed(() => getDateKey(now.value))
const nowLocal = computed(() => timiLocalMinute(now.value))
const selected = ref<string | null>(null)
const day = computed(() => selected.value ?? today.value)
const filter = ref<typeof filters[number]['id']>('today')
const boardId = ref<string | null>(null)
const range = ref(7)
const inspected = ref<string | null>(null)
const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

function shortDate(key: string) {
  const date = dateFromKey(key)
  const year = date.getFullYear()
  return date.getDate() + ' ' + months[date.getMonth()] + (year === now.value.getFullYear() ? '' : ' ' + year)
}

function chooseDay(key: string) {
  selected.value = key
  limit.value = pageSize
}

const week = computed(() => {
  const offset = (dateFromKey(day.value).getDay() + 6) % 7
  return WEEKDAYS_RU.map((_, i) => shiftDateKey(day.value, i - offset))
})
const events = computed(() => props.kind === 'calendar'
  ? calendar.events.filter(event => event.dateKey === day.value)
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
  : [])
const plans = computed(() => tasks.tasks.filter(task => isHorizonTask(task.type) && !task.archivedAt))
const markedDays = computed(() => new Set([
  ...calendar.events.map(event => event.dateKey), ...plans.value.map(task => task.targetDate),
]))
const activeIds = computed(() => new Set(branches.getActiveBoardTaskIds()))
const rows = computed(() => {
  if (props.kind === 'habits') return tasks.tasks.filter(task => task.type === 'HABIT' && !task.archivedAt)
  return plans.value.filter(task => {
    if (props.kind === 'calendar') return task.targetDate === day.value
    if (!activeIds.value.has(task.id)) return false
    if (filter.value === 'today') return task.targetDate === today.value
    if (filter.value === 'done') return task.done
    return !task.done && (filter.value === 'open' || isTimiTaskOverdue(task.targetDate, task.targetTime, nowLocal.value))
  }).sort((a, b) => Number(a.done) - Number(b.done)
    || (a.targetDate || '9999').localeCompare(b.targetDate || '9999')
    || (a.targetTime || '99:99').localeCompare(b.targetTime || '99:99')
    || a.title.localeCompare(b.title, 'ru'))
})
const visible = computed(() => rows.value.slice(0, limit.value).map(task => {
  if (task.type !== 'HABIT') {
    const date = props.kind === 'tasks' && task.targetDate ? shortDate(task.targetDate) : ''
    return { task, done: task.done, note: task.targetTime || date }
  }
  const done = tasks.completionLog.some(item => item.taskId === task.id && reminderCompletionDateKey(item) === today.value)
  const { streak } = computeHabitStat(tasks.completionLog, task.id, today.value)
  return { task, done, note: streak ? 'Серия: ' + streak + ' ' + pluralRu(streak, 'день', 'дня', 'дней') : '' }
}))
const emptyLabel = computed(() => {
  if (props.kind === 'habits') return 'Пока нет привычек.'
  if (props.kind === 'calendar') return 'На этот день ничего не запланировано.'
  return filter.value === 'done' ? 'Нет выполненных задач.' : 'Нет задач в этом списке.'
})
const selectedBoard = computed(() =>
  branches.boards.find(board => board.id === (boardId.value ?? branches.activeBoardId)) ?? branches.boards[0])
const boardTasks = computed(() => {
  const board = selectedBoard.value
  if (!board) return []
  const ids = new Set(collectBoardLinkedTaskIds(board))
  return plans.value.filter(task => ids.has(task.id))
})
const doneCount = computed(() => boardTasks.value.filter(task => task.done).length)
const restrictedBoards = computed(() => branches.boards.filter(board => board.role === 'viewer' || board.role === 'copy'))
const restrictedIds = computed(() => new Set(restrictedBoards.value.flatMap(board =>
  [...collectBoardLinkedTaskIds(board), ...(board.tasks ?? []).map(task => task.id)])))
function locked(task: Task) {
  return restrictedIds.value.has(task.id) || restrictedBoards.value.some(board =>
    board.id === branches.activeBoardId || task.sharedBoardIds?.includes(board.id))
}

function toggle(task: Task, done: boolean) {
  if (locked(task)) return
  error.value = false
  try {
    if (!done) toggleTask(task.id)
    else if (task.type === 'HABIT') error.value = !tasks.undoTodayHabitCompletion(task.id)
    else error.value = !tasks.reopenTask(task.id)
  } catch {
    error.value = true
  }
}

const points = computed(() => {
  const counts = mergeActivityCounts({
    log: tasks.completionLog, history: tasks.completedTasksHistory, tasks: tasks.tasks,
  })
  return Array.from({ length: range.value }, (_, i) => {
    const key = shiftDateKey(today.value, i + 1 - range.value)
    return { key, count: counts.get(key) ?? 0 }
  })
})
const max = computed(() => Math.max(1, ...points.value.map(point => point.count)))
const total = computed(() => points.value.reduce((sum, point) => sum + point.count, 0))
const activeDays = computed(() => points.value.filter(point => point.count).length)
const openCount = computed(() => plans.value.filter(task => !task.done).length)
const picked = computed(() => points.value.find(point => point.key === inspected.value))
watch(() => [props.kind, filter.value, day.value, branches.activeBoardId], () => {
  error.value = false
  limit.value = pageSize
})
</script>

<style scoped lang="scss">
.live {
  @include card-surface-surface;
  display: grid;
  min-inline-size: 0;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-lg);
  color: var(--color-text-primary);

  header {
    display: grid;
    grid-template-columns: var(--touch-target) minmax(0, 1fr) var(--touch-target);
    gap: var(--space-1);
    align-items: center;
  }

  h3 {
    margin: 0;
    font-size: var(--text-md);
    line-height: var(--leading-tight);
    overflow-wrap: anywhere;
    text-align: center;
  }

  small {
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
  }

  button {
    min-block-size: var(--touch-target);
    padding: var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    color: inherit;
    background: color-mix(in srgb, var(--color-surface-2) 65%, transparent);
    font: inherit;
    cursor: pointer;
    touch-action: manipulation;

    &:focus-visible { @include input-focus; }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }

    &[aria-pressed='true'] {
      border-color: var(--timi-accent, var(--color-accent));
      background: color-mix(in srgb, var(--timi-accent, var(--color-accent)) 22%, var(--color-surface-2));
    }
  }

  .icon {
    display: grid;
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
    place-items: center;
    border-radius: var(--radius-full);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    gap: var(--space-1);

    button {
      flex: 1 1 auto;
      max-inline-size: 100%;
      padding-inline: var(--space-3);
      overflow-wrap: anywhere;
      font-size: var(--text-sm);
    }
  }

  .week-heading {
    display: grid;
    grid-template-columns: var(--touch-target) minmax(0, 1fr) var(--touch-target);
    gap: var(--space-1);
    align-items: center;
    text-align: center;
    font-size: var(--text-sm);
  }

  .week {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: var(--space-1);

    button {
      display: grid;
      gap: var(--space-1);
      place-items: center;
      min-inline-size: 0;
      padding: var(--space-1) 0;
      font-size: var(--text-sm);
    }

    .dot {
      inline-size: var(--space-1);
      block-size: var(--space-1);
      border-radius: var(--radius-full);
      background: transparent;

      &.marked { background: var(--timi-accent, var(--color-accent)); }
    }
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-inline-size: 0;
    min-block-size: var(--touch-target);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--color-surface-1);
    text-align: start;

    .copy {
      display: grid;
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      font-size: var(--text-sm);
    }

    .done {
      text-decoration: line-through;
      color: var(--color-text-muted);
    }
  }

  .check {
    display: grid;
    flex: 0 0 var(--space-6);
    block-size: var(--space-6);
    place-items: center;
    border: var(--ui-border);
    border-radius: var(--radius-full);

    &.checked {
      border-color: var(--color-success);
      color: var(--color-success);
    }
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-1);
  }

  .metric {
    display: grid;
    min-inline-size: 0;
    gap: var(--space-1);
    padding: var(--space-2);
    border: var(--ui-border);
    border-radius: var(--radius-sm);
    overflow-wrap: anywhere;

    strong { font-size: var(--text-xl); }
  }

  .chart {
    display: grid;
    grid-auto-columns: minmax(var(--space-6), 1fr);
    grid-auto-flow: column;
    gap: var(--space-1);
    align-items: end;
    block-size: calc(var(--space-16) + var(--space-4));
    overflow-x: auto;
    overscroll-behavior-inline: contain;

    button {
      display: flex;
      align-items: flex-end;
      justify-content: center;
      block-size: 100%;
      padding: var(--space-1);
    }

    span {
      inline-size: 100%;
      max-inline-size: var(--space-6);
      min-block-size: var(--space-1);
      border-radius: var(--radius-xs);
      background: var(--timi-accent, var(--color-accent));

      &.empty { background: var(--color-text-muted); }
      &.faded { opacity: 0.4; }
    }
  }

  .track {
    display: block;
    overflow: hidden;
    block-size: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--color-surface-3);

    span {
      display: block;
      block-size: 100%;
      border-radius: inherit;
      background: var(--color-success);
    }
  }

  .more {
    inline-size: 100%;
    font-size: var(--text-sm);
  }
}
</style>