<template>
  <div
    class="task-list"
    :data-task-type="taskType"
    :class="{
      'task-list--collapsible': isCollapsible,
      'task-list--habits': isHabits,
      'task-list--archive': isArchive,
      ['slot-tone--' + (slotTone || 'none')]: true,
      'is-drop-active': dropActive,
      'is-collapsed': isCollapsible && isCollapsed,
    }"
  >
    <div class="list-header" :class="{ 'list-header--collapsible': isCollapsible }">
      <button
        v-if="isCollapsible"
        type="button"
        class="collapse-toggle"
        :aria-expanded="!isCollapsed"
        @click="toggleCollapsed"
      >
        <span class="collapse-toggle__copy">
          <strong>{{ title }}</strong>
          <span class="collapse-toggle__summary">{{ listHint }}</span>
        </span>
        <span class="collapse-toggle__icon">
          <ChevronDown
            :size="18"
            class="collapse-toggle__chevron"
            :class="{ 'is-open': !isCollapsed }"
          />
        </span>
      </button>
      <div v-else class="title-group">
        <div class="title-wrapper">
          <h3>{{ title }}</h3>
          <button
            v-if="!hideRuleHint"
            type="button"
            class="info-badge"
            :aria-label="ruleHint"
            :aria-expanded="isRuleTooltipVisible"
            @mouseenter="showRuleTooltip"
            @mouseleave="hideRuleTooltip"
            @focus="showRuleTooltip"
            @blur="hideRuleTooltip"
            @click.stop="showRuleTooltip"
          >
            <Info :size="14" />
          </button>
          <Teleport to="body">
            <span
              v-if="isRuleTooltipVisible"
              class="task-rule-tooltip"
              :class="`is-${ruleTooltipPlacement}`"
              :style="ruleTooltipStyle"
              role="tooltip"
            >
              <span class="tooltip-title">Лимит задач</span>
              <span>{{ ruleHint }}</span>
            </span>
          </Teleport>
        </div>
        <span class="list-hint">{{ listHint }}</span>
      </div>
      <button
        v-if="!hideAdd"
        type="button"
        class="add-btn"
        :class="{ limited: isAddLimited }"
        :aria-label="addButtonTitle"
        :data-tour="tourTarget"
        @click="handleAddClick"
      >
        <Plus :size="20" />
      </button>
    </div>

    <div
      v-show="!isCollapsible || !isCollapsed"
      class="tasks-slot"
      :aria-busy="isLoading ? 'true' : undefined"
    >
      <div
        v-if="isInitialLoading"
        class="tasks-skeleton"
        role="status"
        aria-label="Загрузка списка задач"
      >
        <div v-for="row in SKELETON_ROWS" :key="row" class="tasks-skeleton__row">
          <Skeleton variant="circle" size="sm" />
          <div class="tasks-skeleton__lines">
            <Skeleton variant="text" width="64%" />
            <Skeleton variant="text" size="sm" width="42%" />
          </div>
        </div>
      </div>

      <TransitionGroup name="task-list" class="tasks" tag="div">
        <div
          v-for="task in tasks"
          :key="task.id"
          :class="showSlots ? 'task-slot task-slot--outlined' : 'task-slot task-slot--plain'"
        >
          <TaskCard
            :task="task"
            compact
            :disable-toggle="disableToggle"
            :restore-mode="restoreMode"
            @toggle="handleToggle"
            @move-habit-completion="handleMoveHabitCompletion"
            @delete="handleDelete"
            @edit="handleEdit"
            @restore="handleRestore"
            @archive="handleArchive"
            @move="handleMove"
          />
        </div>
        <EmptyState
          v-if="!isLoading && tasks.length === 0 && !showGhostSlot"
          key="empty-state"
          size="sm"
          :title="emptyTitle"
          :description="emptyDescription"
          :icon="emptyIcon"
        >
          <template v-if="!hideAdd" #action>
            <AppButton type="button" variant="secondary" size="sm" @click="handleAddClick">
              {{ emptyActionLabel }}
            </AppButton>
          </template>
        </EmptyState>
        <button
          v-if="showGhostSlot"
          key="ghost-slot"
          type="button"
          class="tasks-ghost cof-slot"
          :aria-label="addButtonTitle"
          :data-tour="tourTarget"
          @click="handleAddClick"
        >
          <Plus :size="16" aria-hidden="true" />
        </button>
      </TransitionGroup>
    </div>

    <Teleport to="body">
      <TaskForm
        v-if="showForm && !externalForm"
        :task="editingTask"
        :default-type="defaultType"
        @close="closeForm"
        @save="handleSave"
      />
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import Archive from 'lucide-vue-next/dist/esm/icons/archive.js'
import CheckCircle2 from 'lucide-vue-next/dist/esm/icons/circle-check.js'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import Info from 'lucide-vue-next/dist/esm/icons/info.js'
import ListChecks from 'lucide-vue-next/dist/esm/icons/list-checks.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import Repeat2 from 'lucide-vue-next/dist/esm/icons/repeat-2.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import type { Task, TaskFormData, TaskType } from '~/types/task.types'

const SKELETON_ROWS = 3
const HABITS_COLLAPSE_KEY = 'cof-habits-collapsed'
const ARCHIVE_COLLAPSE_KEY = 'cof-archive-collapsed'
const COMPLETED_COLLAPSE_KEY = 'cof-completed-collapsed'
const DELETED_COLLAPSE_KEY = 'cof-deleted-collapsed'

const props = defineProps<{
  taskType: TaskType | 'HABITS'
  title: string
  defaultType?: TaskType
  tasksOverride?: Task[]
  hideAdd?: boolean
  hideRuleHint?: boolean
  externalForm?: boolean
  loading?: boolean
  disableToggle?: boolean
  restoreMode?: 'completed' | 'deleted' | 'archived'
  slotTone?: 'day' | 'week' | 'month' | 'year'
  dropActive?: boolean
}>()

const emit = defineEmits<{
  (e: 'add', type: TaskType, archived?: boolean): void
  (e: 'edit', task: Task): void
}>()

const tasksStore = useTasksStore()
const { warning, success } = useNotification()
const { saveTask, toggleTask, moveHabitCompletion, removeTask, archiveTask } = useTaskActions()
const showForm = ref(false)
const editingTask = ref<Task | undefined>(undefined)
const isRuleTooltipVisible = ref(false)
const ruleTooltipPosition = ref({ x: 0, y: 0 })
const ruleTooltipPlacement = ref<'top' | 'bottom'>('top')
const isCollapsed = ref(false)

const isHabits = computed(() => props.taskType === 'HABITS')
const isArchive = computed(() => props.restoreMode === 'archived')
const isCompleted = computed(() => props.restoreMode === 'completed')
const isDeleted = computed(() => props.restoreMode === 'deleted')
const isCollapsible = computed(
  () => isHabits.value || isArchive.value || isCompleted.value || isDeleted.value
)
const collapseStorageKey = computed(() => {
  if (isCompleted.value) return COMPLETED_COLLAPSE_KEY
  if (isDeleted.value) return DELETED_COLLAPSE_KEY
  if (isArchive.value) return ARCHIVE_COLLAPSE_KEY
  return HABITS_COLLAPSE_KEY
})

const tasks = computed(() => {
  if (props.tasksOverride) return props.tasksOverride
  if (props.taskType === 'HABITS') {
    return tasksStore.getHabits()
  }
  return tasksStore.getTasksByType(props.taskType)
})

onMounted(() => {
  if (!import.meta.client || !isCollapsible.value) return
  const saved = localStorage.getItem(collapseStorageKey.value)
  if (saved !== null) {
    isCollapsed.value = saved === 'true' || saved === '1'
  }
})

watch(isCollapsed, (value) => {
  if (!import.meta.client || !isCollapsible.value) return
  localStorage.setItem(collapseStorageKey.value, String(value))
})

function toggleCollapsed() {
  if (!isCollapsible.value) return
  isCollapsed.value = !isCollapsed.value
}

const ruleHint = computed(() => {
  const map: Record<string, string> = {
    TASK_DAY: 'До 3 активных задач на день. Завершите одну, чтобы добавить новую.',
    TASK_WEEK: 'До 3 активных задач на неделю. Держите фокус на главном.',
    TASK_MONTH: 'До 3 активных задач на месяц. Планируйте только ключевые цели.',
    TASK_YEAR: 'До 3 активных задач на год. Оставьте стратегические приоритеты.',
  }
  return map[props.taskType as string] || ''
})

const isLoading = computed(() => Boolean(props.loading))
const isInitialLoading = computed(() => isLoading.value && tasks.value.length === 0)

const emptyTitle = computed(() => {
  if (props.restoreMode === 'archived') return 'Архив пуст'
  if (props.restoreMode === 'completed') return 'Завершённых задач нет'
  if (props.restoreMode === 'deleted') return 'Удалённых задач нет'
  if (props.taskType === 'HABITS') return 'Привычек пока нет'
  return 'Задач пока нет'
})

const emptyDescription = computed(() => {
  if (props.restoreMode === 'archived') return 'Перенесённые задачи вернутся сюда, их можно восстановить.'
  if (props.restoreMode === 'completed') return 'Закрытые задачи остаются здесь 30 дней.'
  if (props.restoreMode === 'deleted') return 'Удалённые задачи хранятся три дня, потом исчезают.'
  if (props.taskType === 'HABITS') return 'Привычка — повторяющееся действие. Начните с одной.'
  return 'На этот горизонт ещё ничего не запланировано.'
})

const emptyIcon = computed(() => {
  if (props.restoreMode === 'archived') return Archive
  if (props.restoreMode === 'completed') return CheckCircle2
  if (props.restoreMode === 'deleted') return Trash2
  if (props.taskType === 'HABITS') return Repeat2
  return ListChecks
})

const emptyActionLabel = computed(() => {
  if (isArchive.value) return 'Создать задачу'
  if (isHabits.value) return 'Создать привычку'
  return 'Добавить задачу'
})

const listHint = computed(() => {
  if (props.restoreMode === 'deleted') {
    return `${tasks.value.length} в корзине`
  }

  if (props.restoreMode === 'completed') {
    return `${tasks.value.length} завершено`
  }

  if (props.restoreMode === 'archived') {
    return `${tasks.value.length} в архиве`
  }

  if (props.hideAdd && props.hideRuleHint) {
    return `${tasks.value.length} завершено`
  }

  if (props.taskType === 'HABITS') {
    return tasks.value.length === 1 ? '1 привычка' : `${tasks.value.length} привычек`
  }

  return `${tasks.value.length} из 3 активных`
})

const isAddLimited = computed(() => {
  if (isArchive.value || isHabits.value) return false
  const type = props.defaultType || (props.taskType as TaskType)
  return !tasksStore.canAddTask(type)
})

const addButtonTitle = computed(() => {
  if (isArchive.value) return 'Создать задачу'
  if (isHabits.value) return 'Создать привычку'
  return isAddLimited.value ? 'Завершите одну задачу, чтобы добавить новую' : 'Добавить'
})

const tourTarget = computed(() => {
  const type = props.defaultType || props.taskType
  if (type === 'HABIT') return 'habit-add'
  return type === 'TASK_DAY' ? 'task-add-day' : undefined
})

const ruleTooltipStyle = computed(() => ({
  left: `${ruleTooltipPosition.value.x}px`,
  top: `${ruleTooltipPosition.value.y}px`,
}))

const showSlots = computed(
  () => !isHabits.value && !isArchive.value && props.taskType.startsWith('TASK_'),
)

const showGhostSlot = computed(
  () => {
    if (props.hideAdd || isArchive.value) return false
    if (isLoading.value && tasks.value.length === 0) return false
    return (
      (showSlots.value && tasks.value.length < 3) ||
      (isHabits.value && tasks.value.length === 0)
    )
  },
)

function showRuleTooltip(event: MouseEvent | FocusEvent) {
  const target = event.currentTarget as HTMLElement | null
  if (!target) return

  const rect = target.getBoundingClientRect()
  const tooltipWidth = Math.min(280, window.innerWidth - 24)
  const centeredLeft = rect.left + rect.width / 2 - tooltipWidth / 2
  const left = Math.min(window.innerWidth - tooltipWidth - 12, Math.max(12, centeredLeft))
  const showBelow = rect.top < 110
  ruleTooltipPlacement.value = showBelow ? 'bottom' : 'top'
  ruleTooltipPosition.value = {
    x: left,
    y: showBelow ? rect.bottom + 8 : rect.top - 8,
  }
  isRuleTooltipVisible.value = true
}

function hideRuleTooltip() {
  isRuleTooltipVisible.value = false
}

function handleAddClick() {
  const type = props.defaultType || (props.taskType as TaskType)

  if (props.taskType === 'HABITS' || isArchive.value) {
    if (props.externalForm) emit('add', type, isArchive.value)
    else showForm.value = true
    return
  }

  if (!tasksStore.canAddTask(type)) {
    warning(
      `Лимит: 3 активные задачи на ${props.title.toLowerCase()}. Новая уйдёт в архив.`,
      { duration: 5000 }
    )
    if (props.externalForm) {
      emit('add', type, true)
      return
    }
    showForm.value = true
    return
  }

  if (props.externalForm) {
    emit('add', type)
    return
  }

  showForm.value = true
}

function handleEdit(task: Task) {
  if (props.externalForm) {
    emit('edit', task)
    return
  }

  editingTask.value = task
  showForm.value = true
}

function handleToggle(taskId: string, completionDate?: Date) {
  toggleTask(taskId, completionDate)
}

function handleMoveHabitCompletion(taskId: string, fromDateKey: string, toDateKey: string) {
  if (!moveHabitCompletion(taskId, fromDateKey, toDateKey)) {
    warning('Не удалось изменить дату выполнения')
    return
  }
  success('Дата выполнения привычки изменена')
}

function handleDelete(taskId: string) {
  removeTask(taskId)
}

function handleRestore(taskId: string) {
  const restored =
    props.restoreMode === 'deleted'
      ? tasksStore.restoreTask(taskId)
      : props.restoreMode === 'archived'
        ? tasksStore.unarchiveTask(taskId)
        : tasksStore.reopenTask(taskId)

  if (restored) {
    success(
      props.restoreMode === 'archived'
        ? 'Задача возвращена в горизонт'
        : 'Задача восстановлена'
    )
  } else {
    warning('Сначала освободите место: на этот горизонт уже есть 3 задачи.')
  }
}

function handleMove(taskId: string, type: TaskType) {
  const moved = tasksStore.unarchiveTask(taskId, type)
  if (moved) {
    const labels: Record<string, string> = {
      TASK_DAY: 'день',
      TASK_WEEK: 'неделю',
      TASK_MONTH: 'месяц',
      TASK_YEAR: 'год',
    }
    success(`Задача перенесена на ${labels[type] || 'горизонт'}`)
    return
  }
  const full: Record<string, string> = {
    TASK_DAY: 'На день уже есть 3 задачи',
    TASK_WEEK: 'На неделю уже есть 3 задачи',
    TASK_MONTH: 'На месяц уже есть 3 задачи',
    TASK_YEAR: 'На год уже есть 3 задачи',
  }
  warning(full[type] || 'На этот горизонт уже есть 3 задачи.')
}

function handleArchive(taskId: string) {
  archiveTask(taskId)
  success('Задача перенесена в архив')
}

function closeForm() {
  showForm.value = false
  editingTask.value = undefined
}

function handleSave(taskData: TaskFormData) {
  const saved = saveTask(taskData, {
    editingTask: editingTask.value,
    fallbackType: props.defaultType || (props.taskType as TaskType),
  })
  if (saved) closeForm()
}
</script>

<style scoped lang="scss">
.task-list {
  padding: var(--space-1) 0 0;

  .list-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: var(--space-3);
    min-height: var(--space-11);
    margin-bottom: var(--space-4);
  }

  .title-group {
    min-width: 0;
  }

  .title-wrapper {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  h3 {
    @include heading-3;
  }

  .list-hint {
    @include meta-text;
    display: block;
    margin-top: var(--space-1);
  }

  .info-badge {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--space-6);
    height: var(--space-6);
    border-radius: var(--radius-full);
    color: var(--color-text-muted);
    cursor: help;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &::after {
      content: '';
      position: absolute;
      inset: -12px;
    }

    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }
  }

  .add-btn {
    width: var(--control-icon-size);
    height: var(--control-icon-size);
    min-height: var(--control-icon-size);
    border-radius: var(--radius-full);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-text-primary);
    cursor: pointer;
    border: var(--ui-border);
    border-style: dashed;
    background: transparent;
    flex-shrink: 0;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--color-accent) 8%, transparent);
      color: var(--color-text-primary);
    }

    &:active {
      background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    }

    &.limited {
      color: var(--color-text-muted);
      border: var(--ui-border);
      border-style: dashed;
    }
  }

  @media (pointer: coarse), (max-width: 767px) {
    .add-btn {
      width: var(--touch-target);
      min-height: var(--touch-target);
    }
  }

  .tasks-slot {
    min-width: 0;
  }

  .tasks {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .tasks-skeleton {
    display: grid;
    gap: var(--space-3);
    animation: skeleton-fade var(--duration-normal) var(--ease-standard) both;
  }

  .tasks-skeleton__row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3);
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-1);
  }

  .tasks-skeleton__lines {
    display: grid;
    gap: var(--space-2);
    min-width: 0;
  }

  .task-slot {
    position: relative;
    display: grid;
    align-content: stretch;
    min-block-size: auto;

    > .task-card {
      inline-size: 100%;
    }
  }

  .task-slot--outlined {
    padding: var(--space-1);
  }

  &.slot-tone--day .task-slot {
    color: color-mix(in srgb, var(--color-text-secondary) 82%, transparent);
  }

  &.slot-tone--week .task-slot {
    color: color-mix(in srgb, var(--color-text-secondary) 62%, transparent);
  }

  &.slot-tone--month .task-slot {
    color: color-mix(in srgb, var(--color-text-secondary) 44%, transparent);
  }

  &.slot-tone--year .task-slot {
    color: color-mix(in srgb, var(--color-text-secondary) 28%, transparent);
  }

  .tasks-ghost {
    place-items: center;
    padding: 0;
    color: var(--color-text-muted);
    line-height: 0;
    cursor: pointer;
    transition:
      border-color var(--transition-standard),
      color var(--transition-standard);

    &:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: 2px;
      color: var(--color-text-primary);
    }

    @media (hover: hover) and (pointer: fine) {
      &:hover {
        border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
        color: var(--color-text-primary);
      }
    }
  }

  .empty-state {
    grid-column: 1 / -1;
  }

  .task-list-enter-active,
  .task-list-leave-active {
    transition:
      opacity var(--duration-fast) var(--ease-standard),
      transform var(--duration-normal) var(--ease-emphasized);
  }

  .task-list-enter-from {
    opacity: 0;
    transform: translateY(10px) scale(0.96);
  }

  .task-list-leave-to {
    opacity: 0;
    transform: translateY(-6px) scale(0.98);
  }

  .task-list-move {
    transition: transform var(--transition-standard);
  }

  
  &.task-list--collapsible {
    padding-top: 0;

    .list-header--collapsible {
      @include nest-shell(var(--radius-lg), var(--space-2));
      align-items: center;
      gap: var(--space-2);
      min-height: var(--space-12);
      margin-bottom: var(--space-4);
      border: 1px solid transparent;
      background: transparent;
      box-shadow: none;
      box-sizing: border-box;
    }

    &.is-collapsed .list-header--collapsible {
      @include surface-panel;
      margin-bottom: 0;
    }

    .collapse-toggle {
      @include collapse-toggle;
      flex: 1;
    }

    .collapse-toggle__copy {
      @include collapse-toggle-copy;
    }

    .collapse-toggle__summary {
      @include collapse-toggle-summary;
    }

    .collapse-toggle__icon {
      @include collapse-toggle-icon;
    }

    .collapse-toggle__chevron {
      transition: transform var(--transition-standard);

      &.is-open {
        transform: rotate(180deg);
      }
    }

    .add-btn {
      align-self: center;
    }
  }


  &.task-list--habits :deep(.task-card) {
    border-radius: var(--radius-nested);
  }

  &.task-list--habits .tasks {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: var(--space-2);
  }

  &.task-list--archive .tasks {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-3);
    align-items: stretch;

    @include tablet {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @include mobile {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 1180px) {
    &.task-list--habits .tasks {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  @media (max-width: 980px) {
    &.task-list--habits .tasks {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @include mobile {
    .list-header {
      gap: var(--space-3);
      margin-bottom: var(--space-4);
    }

    .tasks {
      gap: var(--space-2);
    }

    &.task-list--collapsible {
      .list-header--collapsible {
        margin-bottom: var(--space-4);
      }

      &.is-collapsed .list-header--collapsible {
        margin-bottom: 0;
      }

      .collapse-toggle {
        min-height: var(--space-11);
      }
    }

    &.task-list--habits .tasks,
    &.task-list--archive .tasks {
      grid-template-columns: 1fr;
      align-content: start;
      align-items: start;
    }
  }

  @include narrow {
    .list-header {
      gap: var(--space-2);
      margin-bottom: var(--space-3);
    }

    &.task-list--collapsible {
      .list-header--collapsible {
        margin-bottom: var(--space-3);
      }

      &.is-collapsed .list-header--collapsible {
        margin-bottom: 0;
      }
    }

    &.task-list--habits .tasks,
    &.task-list--archive .tasks {
      grid-template-columns: 1fr;
    }
  }
}

@keyframes skeleton-fade {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tasks-skeleton {
    animation: none;
  }

  .tasks-skeleton :deep(.skeleton) {
    animation: none;
  }
}

.task-rule-tooltip {
  @include glass;
  position: fixed;
  display: grid;
  gap: var(--space-1);
  width: min(280px, calc(100vw - 24px));
  padding: var(--space-2) var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  text-align: left;
  white-space: normal;
  pointer-events: none;
  z-index: var(--z-tooltip);
  transform: translateY(-100%);

  &.is-bottom {
    transform: none;
  }

  .tooltip-title {
    color: var(--color-text-primary);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: var(--leading-tight);
  }
}
</style>
