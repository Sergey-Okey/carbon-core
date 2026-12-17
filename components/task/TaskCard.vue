<template>
  <GlassCard
    class="task-card"
    variant="surface"
    no-padding
    draggable="true"
    @dragstart="onDragStart"
    @dragend="isDragging = false"
    :class="[task.type, { completed: isVisuallyCompleted, 'habit-checked': isHabitDoneToday, overdue: isOverdue, 'is-task': task.type !== 'HABIT', 'is-archived': archived, 'task-card--compact': compact, 'is-dragging': isDragging }]"
  >
    <div class="task-card__body">
      <div class="task-header">
        <div class="title-row">
          <h4>{{ task.title }}</h4>
        </div>
        <div v-if="task.type !== 'HABIT'" class="task-status">
          <TimiAskButton v-if="restoreMode !== 'deleted'" :card="task" />
          <span
            class="task-type"
            role="note"
            :class="[task.type, { 'is-archive': archived }]"
            :aria-label="archived ? `Архив · ${typeTitle}` : typeTitle"
          >{{ typeLabel }}</span>
        </div>
      </div>

      <div
        class="task-desc"
        :class="{
          'task-desc--placeholder': !hasDescription,
          'is-expanded': descExpanded,
        }"
      >
        <div ref="descShellRef" class="task-desc__shell">
          <p v-if="compact && hasDescription" class="task-desc__plain">
            {{ descriptionText }}
          </p>
          <AppNoteContent
            v-else-if="hasDescription"
            class="task-desc__content"
            :source="task.description"
          />
          <p v-else class="task-desc__empty">Нет описания</p>
        </div>
        <button
          v-if="descNeedsHint && task.type !== 'HABIT'"
          type="button"
          class="task-info-trigger"
          aria-label="Информация о задаче"
          :aria-expanded="taskInfoOpen"
          :aria-controls="taskInfoPanelId"
          @click.stop="taskInfoOpen = !taskInfoOpen"
        >
          <Info :size="14" aria-hidden="true" />
        </button>
      </div>

      <section
        v-if="taskInfoOpen"
        :id="taskInfoPanelId"
        class="task-info-panel"
        :aria-label="`Информация о задаче «${task.title}»`"
      >
        <header class="task-info-panel__header">
          <h5>Информация о задаче</h5>
          <button
            type="button"
            class="task-info-panel__close"
            aria-label="Закрыть информацию о задаче"
            @click.stop="taskInfoOpen = false"
          >
            <X :size="16" aria-hidden="true" />
          </button>
        </header>
        <AppNoteContent
          v-if="hasDescription"
          class="task-info-panel__description"
          :source="task.description"
        />
        <p v-else class="task-info-panel__empty">Нет описания</p>

        <dl class="task-info-panel__details">
          <div class="task-info-panel__detail">
            <dt>Статус</dt>
            <dd>
              {{
                archived
                  ? 'В архиве'
                  : task.type === 'HABIT'
                    ? (isHabitDoneToday ? 'Выполнена сегодня' : 'Активна')
                    : (isVisuallyCompleted ? 'Выполнена' : 'Активна')
              }}
            </dd>
          </div>
          <div v-if="taskDateLabel" class="task-info-panel__detail">
            <dt>Дата</dt>
            <dd>{{ taskDateLabel }}</dd>
          </div>
          <div v-if="task.targetTime" class="task-info-panel__detail">
            <dt>Время</dt>
            <dd>{{ task.targetTime }}</dd>
          </div>
          <div v-if="taskTags.length" class="task-info-panel__detail">
            <dt>Метки</dt>
            <dd class="task-info-panel__tags">
              <span
                v-for="tag in taskTags"
                :key="tag.id"
                class="task-info-panel__tag"
                :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
              >
                {{ tag.name }}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <div
        class="task-bottom"
        :class="{ 'is-archive': archived }"
      >
        <div
          v-if="
            archived ||
            task.type === 'HABIT' ||
            taskTags.length ||
            !!(task.targetTime || task.targetDate)
          "
          class="task-info"
        >
          <div v-if="task.type !== 'HABIT' && (task.targetTime || task.targetDate)" class="due-date">
            <Calendar :size="14" />
            {{ scheduleValue }}
          </div>

          <div class="tags-wrapper" v-if="taskTags.length">
            <button
              v-if="hasTagOverflow"
              type="button"
              class="scroll-btn scroll-left"
              aria-label="Прокрутить теги назад"
              :disabled="!canScrollBack"
              @click="scrollTags(-1)"
            >
              <ChevronLeft :size="14" />
            </button>

            <div
              ref="tagsElement"
              class="tags"
              :class="{
                'is-overflowing': hasTagOverflow,
                'can-scroll-back': canScrollBack,
                'can-scroll-forward': canScrollForward,
              }"
              @scroll="updateTagShadows"
            >
              <span
                v-for="tag in taskTags"
                :key="tag.id"
                class="tag"
                :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
              >
                <span class="tag-dot" />
                <span class="tag-name">{{ tag.name }}</span>
              </span>
            </div>

            <button
              v-if="hasTagOverflow"
              type="button"
              class="scroll-btn scroll-right"
              aria-label="Прокрутить теги вперёд"
              :disabled="!canScrollForward"
              @click="scrollTags(1)"
            >
              <ChevronRight :size="14" />
            </button>
          </div>
          <div
            v-if="task.type === 'HABIT'"
            class="habit-stat"
            role="group"
            :aria-label="`Привычка: ${habitStat.completions} выполнений, серия ${habitStat.streak}`"
          >
            <span class="habit-stat__metric">{{ habitStat.completions }}</span>
            <span
              class="habit-stat__metric habit-stat__streak"
              :title="`Серия ${habitStat.streak}`"
            >
              <Flame :size="14" aria-hidden="true" />
              {{ habitStat.streak }}
            </span>
          </div>
          <p v-else-if="archived || !taskTags.length" class="meta-placeholder">Нет тегов</p>
        </div>

        <div class="actions" @pointerdown.stop @dragstart.stop.prevent>
          <button
            v-if="restoreMode === 'deleted' || restoreMode === 'completed'"
            type="button"
            class="restore-btn"
            :aria-label="restoreButtonTitle"
            @click.stop="emit('restore', task.id)"
          >
            <RotateCcw :size="16" />
          </button>
          <template v-else-if="archived">
            <div
              class="archive-move"
              role="group"
              aria-label="Переместить в горизонт"
              @click.stop
            >
              <button
                v-for="horizon in horizonButtons"
                :key="horizon.type"
                type="button"
                class="archive-move__dot"
                :class="{ 'is-current': horizon.type === task.type }"
                :disabled="horizon.disabled"
                :aria-label="horizon.aria"
                :data-tooltip="horizon.tooltip"
                @click.stop="emit('move', task.id, horizon.type)"
              >{{ horizon.letter }}</button>
            </div>
            <button
              type="button"
              class="restore-btn"
              aria-label="Вернуть в горизонт"
              :data-tooltip="'Вернуть в ' + typeTitle.toLowerCase()"
              @click.stop="emit('restore', task.id)"
            >
              <RotateCcw :size="16" />
            </button>
            <button type="button" class="edit-btn" aria-label="Редактировать" @click.stop="emit('edit', task)">
              <Edit :size="16" />
            </button>
            <button type="button" class="delete-btn" aria-label="Удалить" @click.stop="handleDelete">
              <Trash2 :size="16" />
            </button>
          </template>
          <template v-else>
            <div
              v-if="task.type === 'HABIT'"
              class="habit-complete"
              @click.stop
            >
              <button
                type="button"
                class="complete-btn"
                :class="{ done: isHabitDoneToday }"
                :disabled="disableToggle"
                :aria-label="completeButtonTitle"
                aria-haspopup="dialog"
                :aria-expanded="habitDateOpen"
                @click.stop="handleHabitComplete"
              >
                <Transition name="habit-mark" mode="out-in">
                  <CircleCheck v-if="isHabitDoneToday" key="done" :size="18" aria-hidden="true" />
                  <Circle v-else key="todo" :size="16" aria-hidden="true" />
                </Transition>
              </button>
              <AppModal
                v-if="habitDateOpen"
                title="Дата выполнения"
                editor
                :editor-icon="Calendar"
                size="sm"
                as-form
                @close="closeHabitDate"
              >
                <div class="habit-date-options">
                  <p class="habit-date-description">{{ habitDateDescription }}</p>
                  <div class="habit-date-quick">
                    <button
                      type="button"
                      class="habit-date-option"
                      :class="{ 'is-current': selectedHabitDate === dayKey }"
                      @click="selectHabitDate(dayKey)"
                    >
                      Сегодня
                    </button>
                    <button
                      type="button"
                      class="habit-date-option"
                      :class="{ 'is-current': selectedHabitDate === yesterdayKey }"
                      :aria-label="isDateAlreadyCompleted(yesterdayKey) ? 'Вчера уже отмечена' : 'Отметить за вчера'"
                      @click="selectHabitDate(yesterdayKey)"
                    >
                      Вчера
                    </button>
                    <button
                      type="button"
                      class="habit-date-option habit-date-option--calendar"
                      :aria-expanded="habitCalendarOpen"
                      @click="habitCalendarOpen = !habitCalendarOpen"
                    >
                      <Calendar :size="16" aria-hidden="true" />
                      Календарь
                    </button>
                  </div>
                  <Transition name="habit-calendar">
                    <div v-if="habitCalendarOpen" class="habit-calendar">
                      <AppDatePicker
                        v-model="habitDateValue"
                        :max-date="dayKey"
                        label="Дата выполнения"
                        inline
                        @update:model-value="selectHabitDate"
                      />
                    </div>
                  </Transition>
                </div>
              </AppModal>
            </div>
            <button
              v-else
              type="button"
              class="complete-btn"
              :class="{ done: isCompleted }"
              @click="handleToggle"
              :disabled="disableToggle || isCompleted"
              :aria-label="completeButtonTitle"
              :data-tour="completeTourTarget"
            >
              <CircleCheck v-if="isCompleted" :size="18" />
              <Circle v-else :size="18" />
            </button>
            <button
              v-if="canArchive"
              type="button"
              class="archive-btn"
              aria-label="Перенести в архив"
              @click.stop="emit('archive', task.id)"
            >
              <Archive :size="16" />
            </button>
            <button type="button" class="edit-btn" aria-label="Редактировать" @click.stop="emit('edit', task)">
              <Edit :size="16" />
            </button>
            <button type="button" class="delete-btn" aria-label="Удалить" @click.stop="handleDelete">
              <Trash2 :size="16" />
            </button>
          </template>
        </div>
      </div>
    </div>
  </GlassCard>
</template>

<script setup lang="ts">
import type { Task, TaskType } from '~/types/task.types'
  import Circle from 'lucide-vue-next/dist/esm/icons/circle.js'
  import CircleCheck from 'lucide-vue-next/dist/esm/icons/circle-check.js'
  import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
  import Edit from 'lucide-vue-next/dist/esm/icons/square-pen.js'
  import Calendar from 'lucide-vue-next/dist/esm/icons/calendar.js'
  import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
  import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
  import RotateCcw from 'lucide-vue-next/dist/esm/icons/rotate-ccw.js'
  import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
  import Flame from 'lucide-vue-next/dist/esm/icons/flame.js'
  import Info from 'lucide-vue-next/dist/esm/icons/info.js'
  import X from 'lucide-vue-next/dist/esm/icons/x.js'
import { canArchiveTask, HORIZON_OPTIONS, isArchivedTask } from '~/utils/taskArchive'
import { noteIsEmpty } from '~/utils/noteMarkup'
import { computeHabitStat, habitDayCounts } from '~/utils/habitStats'
import { getLocalDateKey } from '~/utils/analyticsMath'

const props = defineProps<{ task: Task; disableToggle?: boolean; compact?: boolean; restoreMode?: 'completed' | 'deleted' | 'archived' }>()
const emit = defineEmits<{
  (e: 'toggle', id: string, completionDate?: Date): void
  (e: 'move-habit-completion', id: string, fromDateKey: string, toDateKey: string): void
  (e: 'delete', id: string): void
  (e: 'edit', task: Task): void
  (e: 'restore', id: string): void
  (e: 'archive', id: string): void
  (e: 'move', id: string, type: TaskType): void
}>()

const tagsStore = useTagsStore()
const tasksStore = useTasksStore()
const { success, warning, info } = useNotification()
const { confirm } = useConfirm()

const isDragging = ref(false)

function onDragStart(event: DragEvent) {
  if (!event.dataTransfer) return
  event.dataTransfer.setData('text/task-id', props.task.id)
  event.dataTransfer.effectAllowed = 'move'
  isDragging.value = true
}

const taskTags = computed(() => {
  if (props.task.tags?.length) return props.task.tags
  return tagsStore.getTagsByIds(props.task.tagIds)
})

const tagsElement = ref<HTMLElement | null>(null)
const hasTagOverflow = ref(false)
const canScrollBack = ref(false)
const canScrollForward = ref(false)

function updateTagShadows() {
  const el = tagsElement.value
  if (!el) return

  const overflow = el.scrollWidth > el.clientWidth + 1
  hasTagOverflow.value = overflow
  if (!overflow) {
    canScrollBack.value = false
    canScrollForward.value = false
    return
  }

  canScrollBack.value = el.scrollLeft > 1
  canScrollForward.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
}

function scrollTags(direction: number) {
  const el = tagsElement.value
  if (!el) return

  const amount = el.clientWidth * 0.6
  el.scrollBy({ left: direction * amount, behavior: 'smooth' })
}

const hasDescription = computed(() => !noteIsEmpty(props.task.description || ''))

const descriptionText = computed(() =>
  (props.task.description || '').replace(/\s+/g, ' ').trim(),
)
const descExpanded = ref(false)
const descOverflow = ref(false)
const descShellRef = ref<HTMLElement | null>(null)
const taskInfoOpen = ref(false)
const taskInfoPanelId = `task-info-panel-${useId().replace(/\W/g, '')}`

const descNeedsHint = computed(() => {
  if (!hasDescription.value) return false
  const text = props.task.description || ''
  return descOverflow.value || text.length > 28 || text.includes('\n')
})

function measureDescOverflow() {
  const el = descShellRef.value
  if (!el || !hasDescription.value) {
    descOverflow.value = false
    return
  }
  if (descExpanded.value) {
    
    return
  }
  descOverflow.value = el.scrollHeight > el.clientHeight + 1
}

watch(taskTags, () => {
  nextTick(updateTagShadows)
})

watch(
  () => props.task.description,
  () => {
    descExpanded.value = false
    nextTick(measureDescOverflow)
  }
)

watch(
  () => descExpanded.value,
  () => nextTick(measureDescOverflow)
)

onMounted(() => {
  nextTick(() => {
    updateTagShadows()
    measureDescOverflow()
  })
  window.addEventListener('resize', updateTagShadows)
  window.addEventListener('resize', measureDescOverflow)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateTagShadows)
  window.removeEventListener('resize', measureDescOverflow)
})

const typeLabel = computed(() => {
  const map: Record<string, string> = {
    HABIT: 'П',
    TASK_DAY: 'Д',
    TASK_WEEK: 'Н',
    TASK_MONTH: 'М',
    TASK_YEAR: 'Г',
    PURCHASE: 'К',
  }

  return map[props.task.type] || props.task.type.charAt(0).toUpperCase()
})
const completeTourTarget = computed(() =>
  props.task.type !== 'HABIT' && !props.task.done ? 'task-complete' : undefined
)

const typeTitle = computed(() => {
  const map: Record<string, string> = {
    HABIT: 'Привычка',
    TASK_DAY: 'День',
    TASK_WEEK: 'Неделя',
    TASK_MONTH: 'Месяц',
    TASK_YEAR: 'Год',
    PURCHASE: 'Покупка',
  }

  return map[props.task.type] || props.task.type
})

const scheduleValue = computed(() => {
  if (props.task.type === 'TASK_DAY' && props.task.targetTime) return props.task.targetTime
  if (!props.task.targetDate) return ''
  const d = new Date(props.task.targetDate)
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'short' })
})

const taskDateLabel = computed(() => {
  if (!props.task.targetDate) return ''
  const date = new Date(`${props.task.targetDate}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? props.task.targetDate
    : date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
})

const isCompleted = computed(() => !!props.task.done)
const archived = computed(() => isArchivedTask(props.task))
const canArchive = computed(() => canArchiveTask(props.task))
function canMoveTo(type: TaskType) {
  return tasksStore.canAddTask(type)
}

const HORIZON_LETTERS: Partial<Record<TaskType, string>> = {
  TASK_DAY: 'Д',
  TASK_WEEK: 'Н',
  TASK_MONTH: 'М',
  TASK_YEAR: 'Г',
}

const HORIZON_PREP: Partial<Record<TaskType, string>> = {
  TASK_DAY: 'день',
  TASK_WEEK: 'неделю',
  TASK_MONTH: 'месяц',
  TASK_YEAR: 'год',
}

const horizonButtons = computed(() =>
  HORIZON_OPTIONS.map((horizon) => {
    const name = HORIZON_PREP[horizon.type] || horizon.label.toLowerCase()
    const disabled = !canMoveTo(horizon.type)
    return {
      type: horizon.type,
      letter: HORIZON_LETTERS[horizon.type] || horizon.label.charAt(0),
      disabled,
      aria: `Переместить на ${name}`,
      tooltip: disabled
        ? `На ${name} уже есть 3 задачи`
        : `Переместить на ${name}`,
    }
  })
)

const dayKey = useDayKey()

const isHabitDoneToday = computed(() => {
  if (props.task.type !== 'HABIT' || !props.task.lastCompletedAt) return false
  return getLocalDateKey(new Date(props.task.lastCompletedAt)) === dayKey.value
})

const habitStat = computed(() =>
  computeHabitStat(tasksStore.completionLog, props.task.id, dayKey.value)
)

const isVisuallyCompleted = computed(() => props.task.type !== 'HABIT' && props.task.done)

const isOverdue = computed(() => {
  if (isVisuallyCompleted.value) return false
  if (props.task.type === 'HABIT' && isHabitDoneToday.value) return false
  if (!props.task.targetDate) return false
  return props.task.targetDate < new Date().toISOString().split('T')[0]
})

const completeButtonTitle = computed(() => {
  if (props.task.type === 'HABIT') {
    return isHabitDoneToday.value
      ? 'Сегодня уже выполнена, изменить дату выполнения'
      : 'Выполнить привычку'
  }
  return 'Выполнить'
})
const restoreButtonTitle = computed(() => {
  if (props.restoreMode === 'deleted') return 'Восстановить задачу'
  if (props.restoreMode === 'archived' || archived.value) return 'Вернуть в горизонт'
  return 'Вернуть в активные'
})

const habitDateOpen = ref(false)
const habitDateValue = ref('')
const habitCalendarOpen = ref(false)
const selectedHabitDate = ref('')
const yesterdayKey = computed(() => {
  const date = new Date(`${dayKey.value}T12:00:00`)
  date.setDate(date.getDate() - 1)
  return getLocalDateKey(date)
})

function openHabitDate() {
  selectedHabitDate.value = dayKey.value
  habitDateValue.value = dayKey.value
  habitCalendarOpen.value = false
  habitDateOpen.value = true
}

function handleHabitComplete() {
  if (props.disableToggle || archived.value) return
  openHabitDate()
}

function closeHabitDate() {
  habitDateOpen.value = false
  habitCalendarOpen.value = false
}

function isDateAlreadyCompleted(value: string) {
  return value !== dayKey.value &&
    habitDayCounts(tasksStore.completionLog, props.task.id).has(value)
}

const habitDateDescription = computed(() =>
  isHabitDoneToday.value ? 'Сегодня уже отмечена — можно перенести дату.' : 'Выберите дату выполнения.'
)

function selectHabitDate(value: string) {
  if (!value || isDateAlreadyCompleted(value)) {
    warning('На эту дату привычка уже отмечена')
    return
  }

  if (isHabitDoneToday.value && value !== dayKey.value) {
    emit('move-habit-completion', props.task.id, dayKey.value, value)
    closeHabitDate()
    return
  }

  if (value !== dayKey.value) {
    const [year, month, day] = value.split('-').map(Number)
    success(`Привычка «${props.task.title}» выполнена`)
    emit('toggle', props.task.id, new Date(year, month - 1, day, 12))
  } else if (!isHabitDoneToday.value) {
    success(`Привычка «${props.task.title}» выполнена`)
    emit('toggle', props.task.id)
  }
  selectedHabitDate.value = value
  closeHabitDate()
}

function handleToggle() {
  if (props.disableToggle || archived.value || isCompleted.value) return

  success(`Задача «${props.task.title}» выполнена`)
  emit('toggle', props.task.id)
}

async function handleDelete() {
  const ok = await confirm(`Удалить задачу «${props.task.title}»?`)
  if (!ok) return

  info(`«${props.task.title}» удалено`)

  emit('delete', props.task.id)
}
</script>

<style scoped lang="scss">
.task-card {

  --card-pad: var(--space-5);
  --card-gap: var(--space-3);
  --task-card-border-color: var(--ui-border-color);

  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  min-height: 0;
  height: 100%;
  border-radius: var(--radius-lg);
  border-color: var(--task-card-border-color);
  outline: none;
  color: var(--color-text-primary);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    outline-color var(--transition-standard);

  &.is-task:not(.is-archived) {
    outline: 2px dashed var(--task-card-border-color);
    outline-offset: var(--space-1);
  }

  &:hover {
    --task-card-border-color: color-mix(in srgb, var(--color-accent) 28%, var(--ui-border-color));
  }

  &.habit-checked {
    --task-card-border-color: color-mix(in srgb, var(--color-success) 28%, var(--ui-border-color));
  }

  &.overdue {
    --task-card-border-color: color-mix(in srgb, var(--color-error) 28%, var(--ui-border-color));
    background: color-mix(in srgb, var(--color-error) 5%, var(--color-surface-1));
  }

  &.is-archived {
    --task-card-border-color: color-mix(in srgb, var(--color-text-muted) 45%, var(--ui-border-color));
  }

  &.is-dragging {
    opacity: 0.45;
    transform: scale(0.98);
    cursor: grabbing;
  }
}

.task-card--compact {
  --card-pad: var(--space-4);
  --card-gap: var(--space-2);
  border-radius: var(--radius-lg);
  min-height: var(--space-14);

  .task-card__body {
    gap: var(--space-2);
  }

  .title-row h4 {
    @include text-ellipsis;
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
  }

  .task-desc,
  .task-desc__content,
  .task-desc__empty {
    font-size: var(--text-2xs);
  }

  .task-desc:not(.is-expanded) .task-desc__shell {
    -webkit-line-clamp: 1;
  }

  .task-type {
    inline-size: var(--space-5);
    block-size: var(--space-5);
    font-size: var(--text-2xs);
  }
}

.task-card__body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--card-gap);
  box-sizing: border-box;
  min-width: 0;
  min-height: 0;
  height: 100%;
  padding: var(--card-pad);
}

.task-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-3);
  flex: 0 0 auto;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  min-width: 0;
  flex: 1 1 auto;
  flex-wrap: nowrap;
}

.task-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

h4 {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: -0.01em;
  @include text-clamp(2);
}

.task-desc {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.task-desc__shell {
  min-width: 0;
  overflow: hidden;
  overflow-wrap: break-word;
}

.task-desc:not(.is-expanded) .task-desc__shell {
  max-height: calc(1em * var(--leading-normal) * 2.35);
}

.task-desc.is-expanded .task-desc__shell {
  max-height: 12rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: var(--space-1);
}

.task-desc__content {
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}

.task-desc__empty {
  margin: 0;
  color: var(--color-text-muted);
  font-style: italic;
}

.task-card--compact .task-desc__plain {
  margin: 0;
  overflow: hidden;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-tight);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-desc {
  flex-direction: row;
  display: flex;
  align-items: center;
  gap: var(--space-1);

  .task-desc__shell {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
}

.task-info-trigger {
  position: relative;
  inset: auto;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--space-5);
  block-size: var(--space-5);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-surface-3) 80%, transparent);
  color: var(--color-text-muted);
  cursor: pointer;

  &::after {
    content: '';
    position: absolute;
    inset: -12px;
  }

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
  }
}

.task-card--compact .task-info-trigger {
  position: static;
  inset: auto;
  margin-block-start: 1px;
}

.task-info-panel {
  display: grid;
  gap: var(--space-4);
  min-inline-size: 0;
  margin-block-start: var(--space-2);
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
}

.task-info-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);

  h5 {
    margin: 0;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }
}

.task-info-panel__close {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  inline-size: var(--control-icon-size);
  block-size: var(--control-icon-size);
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }
}

.task-info-panel__description {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.task-info-panel__empty {
  margin: 0;
  color: var(--color-text-muted);
  font-style: italic;
}

.task-info-panel__details {
  display: grid;
  gap: var(--space-3);
  margin: 0;
}

.task-info-panel__detail {
  display: grid;
  grid-template-columns: minmax(0, 0.35fr) minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
}

.task-info-panel__detail dt {
  color: var(--color-text-muted);
  font-size: var(--text-xs);
}

.task-info-panel__detail dd {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-inline-size: 0;
  margin: 0;
  color: var(--color-text-primary);
}

.task-info-panel__tag {
  padding: var(--space-1) var(--space-2);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--tag-color) 12%, var(--color-surface-1));
  color: var(--tag-color);
}

.habit-complete {
  display: inline-flex;
}

.habit-date-description {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.habit-date-options {
  display: grid;
  gap: var(--space-3);
}

.habit-date-quick {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}

.habit-date-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--touch-target);
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  font: inherit;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    color var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover:not(:disabled) {
    border-color: var(--color-accent);
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 2px;
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  &.is-current {
    border-color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 10%, var(--color-surface-1));
  }
}

.habit-date-option--calendar {
  grid-column: 1 / -1;
}

.habit-mark-enter-active,
.habit-mark-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.habit-mark-enter-from,
.habit-mark-leave-to {
  opacity: 0;
  transform: scale(0.7);
}

.habit-calendar-enter-active,
.habit-calendar-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.habit-calendar-enter-from,
.habit-calendar-leave-to {
  opacity: 0;
  transform: translateY(calc(-1 * var(--space-2)));
}

@media (prefers-reduced-motion: reduce) {
  .habit-mark-enter-active,
  .habit-mark-leave-active,
  .habit-calendar-enter-active,
  .habit-calendar-leave-active,
  .habit-date-option {
    transition: none;
  }
}

.task-desc__toggle {
  align-self: flex-start;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: 0.02em;
  cursor: pointer;

  &:hover {
    color: var(--color-text-primary);
  }
}

.meta-placeholder {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-style: italic;
}

.task-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: auto;
  flex: 0 0 auto;
  min-width: 0;
  flex-wrap: nowrap;

  &.is-archive {
    align-items: center;
    gap: var(--space-3);
  }
}

.archive-move {
  @include nest-shell(var(--radius-full), var(--space-1));
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  border: var(--ui-border);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
}

.archive-move__dot {
  @include nest-item;
  box-sizing: border-box;
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: var(--space-7);
  height: var(--space-7);
  margin: 0;
  padding: 0;
  aspect-ratio: 1;
  border: none;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-text-muted) 14%, transparent);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--color-accent) 18%, transparent);
      color: var(--color-text-primary);
    }
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 1px;
  }

  &:disabled {
    color: var(--color-text-muted);
    cursor: not-allowed;
    opacity: 0.45;
  }

  &.is-current:not(:disabled) {
    background: color-mix(in srgb, var(--color-accent) 22%, transparent);
    color: var(--color-text-primary);
  }
}

.task-info {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  min-width: 0;
  flex: 1 1 auto;
}

.due-date {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  background: color-mix(in srgb, var(--color-accent) 6%, transparent);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  white-space: nowrap;
}

.habit-stat {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  font-variant-numeric: tabular-nums;
}

.habit-stat__metric {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
}

.habit-stat__streak {
  color: var(--accent);

  svg {
    flex-shrink: 0;
  }
}

.branch-link {
  display: inline-block;
  max-width: 104px;
  padding: var(--space-1) var(--space-2);
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-full);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tags-wrapper {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.scroll-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  border-radius: var(--radius-full);
  border: none;
  background: var(--color-surface-2);
  color: var(--color-text-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard);
  z-index: 2;

  &:hover:not(:disabled) {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  &:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
}

.scroll-left {
  left: 0;
}

.scroll-right {
  right: 0;
}

.tags {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-1);
  flex: 1;
  overflow-x: auto;
  overflow-y: hidden;
  padding: var(--space-1) 0;
  scroll-behavior: smooth;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.tag {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  font-size: var(--text-xs);
  color: var(--color-text-primary);
  white-space: nowrap;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--tag-color, var(--color-accent)) 8%, transparent);
  }
}

.tag-dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--tag-color, var(--color-accent));
}

.tag-name {
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.task-type {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: var(--space-5);
  height: var(--space-5);
  margin: 0;
  padding: 0;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 14%, transparent);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: 1;
  letter-spacing: 0;
  text-transform: uppercase;
  cursor: default;
  white-space: nowrap;

  &.is-archive {
    background: color-mix(in srgb, var(--color-text-muted) 22%, transparent);
  }
}

.actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
  margin: 0;
  margin-inline-end: calc((var(--control-icon-size) - var(--space-4)) / -2);
  padding: 0;
}

.actions button {
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  margin: 0;
  padding: 0;
  border-radius: var(--radius-full);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  color: var(--color-text-muted);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover:not(:disabled) {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  &:active:not(:disabled) {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }
}

.complete-btn.done {
  color: var(--color-success);

  &:hover {
    background: color-mix(in srgb, var(--color-success) 15%, transparent);
    color: var(--color-success);
  }
}

.edit-btn:hover {
  color: var(--color-text-primary);
}

.archive-btn:hover {
  color: var(--color-text-primary);
}

.delete-btn:hover {
  color: var(--color-error);
}

.restore-btn:hover {
  color: var(--color-success);
}

.complete-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@include mobile {
  .task-card {
    --card-pad: var(--space-4);
    --card-gap: var(--space-3);
    min-height: 0;
  }

  .task-header {
    align-items: flex-start;
    gap: var(--space-2);
  }

  .title-row {
    gap: var(--space-1);
  }

  h4 {
    font-size: var(--text-sm);
  }

  .task-bottom {
    flex-direction: row;
    flex-wrap: nowrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    width: 100%;

    &.is-archive {
      flex-wrap: wrap;
      align-items: center;
    }
  }

  .archive-move {
    margin-inline-start: auto;
  }

  .archive-move__dot {
    width: var(--space-8);
    height: var(--space-8);
  }

  .task-info {
    flex: 1 1 auto;
    min-width: 0;
  }

  .tags-wrapper {
    flex: 1 1 auto;
    min-width: 0;
    max-width: 100%;
  }

  .actions {
    flex-direction: row;
    align-items: center;
    justify-content: flex-end;
    flex-shrink: 0;
    gap: var(--space-1);
    margin-inline-end: calc((var(--space-10) - var(--space-4)) / -2);
  }

  .actions button {
    width: var(--space-10);
    height: var(--space-10);
  }

  .scroll-btn {
    width: var(--space-6);
    height: var(--space-6);
  }

  .branch-link {
    max-width: calc(var(--space-12) + var(--space-10));
  }

  .task-card.HABIT {
    --habit-rule: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    height: auto;
    align-self: start;

    .task-card__body {
      flex: 0 0 auto;
      height: auto;
      align-items: stretch;
      text-align: start;
      gap: 0;
    }

    .task-header {
      flex-direction: row;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-2);
      width: 100%;
      padding-bottom: var(--space-3);
      margin-bottom: var(--space-3);
      border-bottom: var(--habit-rule);
    }

    .title-row {
      flex-direction: row;
      align-items: flex-start;
      justify-content: flex-start;
      width: auto;
      min-width: 0;
    }

    h4 {
      flex: 1 1 auto;
      width: auto;
      text-align: start;
    }

    .task-status {
      align-self: flex-start;
    }

    .task-desc {
      width: 100%;
      text-align: start;
      padding-bottom: var(--space-3);
      margin-bottom: var(--space-3);
      border-bottom: var(--habit-rule);
      -webkit-line-clamp: 3;
    }

    .task-desc--placeholder {
      display: -webkit-box;
    }

    .task-bottom {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      width: 100%;
      margin-top: 0;
    }

    .task-info {
      flex: 1 1 auto;
      justify-content: flex-start;
      width: auto;
      min-width: 0;
      padding-bottom: 0;
      margin-bottom: 0;
      border-bottom: none;
    }

    .tags-wrapper {
      flex: 0 1 auto;
      justify-content: flex-start;
      max-width: 100%;
    }

    .tags {
      justify-content: flex-start;
    }

    .meta-placeholder {
      @include text-ellipsis;
    }

    .actions {
      flex-direction: row;
      align-items: center;
      justify-content: flex-end;
      width: auto;
      margin-inline-end: calc((var(--space-10) - var(--space-4)) / -2);
      padding-top: 0;
    }
  }
}


@media (pointer: coarse), (max-width: 767px) {
  .actions button {
    width: var(--touch-target);
    height: var(--touch-target);
    margin: calc((var(--touch-target) - var(--space-10)) / -2);
  }

  .archive-move__dot {
    position: relative;

    &::after {
      position: absolute;
      
      inset: calc((var(--touch-target) - 100%) / -2);
      content: '';
    }
  }

  .scroll-btn {
    &::after {
      position: absolute;
      inset: calc((var(--touch-target) - 100%) / -2);
      content: '';
    }
  }

  
  .task-desc__toggle {
    padding-block: var(--space-4);
    margin-block: calc(var(--space-4) / -1);
  }
}


@media (pointer: coarse) and (min-width: 768px) {
  .actions button {
    margin: calc((var(--touch-target) - var(--control-icon-size)) / -2);
  }
}

@include narrow {
  .task-card {
    --card-pad: var(--space-3);
    --card-gap: var(--space-2);
  }

  .task-header {
    gap: var(--space-2);
  }

  .tag-name {
    max-width: 72px;
  }
}
</style>
