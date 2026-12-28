<template>
  <div class="task-sections">
  <EmptyState v-if="showNoFilterResults" size="sm" title="Ничего не найдено"
    description="Измените запрос или выберите другой тег." />
  <template v-else>
  <template v-if="showActiveSections">
    <TaskList
      task-type="HABITS"
      title="Привычки"
      default-type="HABIT"
      external-form
      :filter-active="filterActive"
      :tasks-override="habits"
      :loading="loading"
      @add="onAdd"
      @edit="emit('edit', $event)"
    />

    <div
      ref="gridEl"
      class="task-section-grid"
      @dragover.prevent="onDragOver"
      @dragleave="onDragLeave"
      @drop.prevent="onDrop"
    >
      <TaskList
        task-type="TASK_DAY"
        title="Сегодня"
        default-type="TASK_DAY"
        slot-tone="day"
        external-form
        :drop-active="dropType === 'TASK_DAY'"
        :filter-active="filterActive"
        :tasks-override="dayTasks"
        :loading="loading"
        @add="onAdd"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_WEEK"
        title="Неделя"
        default-type="TASK_WEEK"
        slot-tone="week"
        external-form
        :drop-active="dropType === 'TASK_WEEK'"
        :filter-active="filterActive"
        :tasks-override="weekTasks"
        :loading="loading"
        @add="onAdd"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_MONTH"
        title="Месяц"
        default-type="TASK_MONTH"
        slot-tone="month"
        external-form
        :drop-active="dropType === 'TASK_MONTH'"
        :filter-active="filterActive"
        :tasks-override="monthTasks"
        :loading="loading"
        @add="onAdd"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_YEAR"
        title="Год"
        default-type="TASK_YEAR"
        slot-tone="year"
        external-form
        :drop-active="dropType === 'TASK_YEAR'"
        :filter-active="filterActive"
        :tasks-override="yearTasks"
        :loading="loading"
        @add="onAdd"
        @edit="emit('edit', $event)"
      />
    </div>
  </template>

  <TaskList
    v-if="showArchiveSection"
    task-type="TASK_DAY"
    title="Архив"
    default-type="TASK_DAY"
    external-form
    hide-rule-hint
    disable-toggle
    restore-mode="archived"
    :filter-active="filterActive"
    :tasks-override="archivedTasks"
    :loading="loading"
    @add="(type) => emit('add', type, true)"
    @edit="emit('edit', $event)"
  />
  <TaskList
    v-if="showCompletedSection"
    task-type="TASK_DAY"
    title="Завершённые"
    default-type="TASK_DAY"
    external-form
    hide-add
    hide-rule-hint
    disable-toggle
    restore-mode="completed"
    :filter-active="filterActive"
    :tasks-override="completedTasks"
    :loading="loading"
    @edit="emit('edit', $event)"
  />
  <TaskList
    v-if="showDeletedSection"
    title="Удалённые"
    task-type="TASK_DAY"
    default-type="TASK_DAY"
    external-form
    hide-add
    hide-rule-hint
    disable-toggle
    restore-mode="deleted"
    :filter-active="filterActive"
    :tasks-override="deletedTasks"
    :loading="loading"
    @edit="emit('edit', $event)"
  />
  </template>
  </div>
</template>

<script setup lang="ts">
import type { Task, TaskType } from '~/types/task.types'
import { isArchivedTask } from '~/utils/taskArchive'

const props = defineProps<{
  showActiveSections: boolean
  showCompletedSection: boolean
  showArchiveSection: boolean
  showDeletedSection: boolean
  loading?: boolean
  filterActive?: boolean
  habits: Task[]
  dayTasks: Task[]
  weekTasks: Task[]
  monthTasks: Task[]
  yearTasks: Task[]
  completedTasks: Task[]
  archivedTasks: Task[]
  deletedTasks: Task[]
}>()

const showNoFilterResults = computed(() => Boolean(props.filterActive && !props.loading && !(
  (props.showActiveSections && [props.habits, props.dayTasks, props.weekTasks, props.monthTasks, props.yearTasks].some(list => list.length > 0))
  || (props.showCompletedSection && props.completedTasks.length > 0)
  || (props.showArchiveSection && props.archivedTasks.length > 0)
  || (props.showDeletedSection && props.deletedTasks.length > 0)
)))

const emit = defineEmits<{
  (e: 'add', type: TaskType, archived?: boolean): void
  (e: 'edit', task: Task): void
}>()

const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const dropType = ref('')
const gridEl = ref<HTMLElement | null>(null)
const { success, warning } = useNotification()
const { refreshReminder } = useTaskActions()

function onAdd(type: TaskType, archived?: boolean) {
  emit('add', type, archived)
}

function onDragOver(event: DragEvent) {
  const list = (event.target as HTMLElement | null)?.closest<HTMLElement>('.task-list')
  dropType.value = list?.dataset.taskType || ''
}

function onDragLeave(event: DragEvent) {
  if (!gridEl.value?.contains(event.relatedTarget as Node)) dropType.value = ''
}

function onDrop(event: DragEvent) {
  dropType.value = ''
  const id = event.dataTransfer?.getData('text/task-id')
  if (!id) return
  const list = (event.target as HTMLElement | null)?.closest<HTMLElement>('.task-list')
  const type = list?.dataset.taskType as TaskType | undefined
  if (!type || !type.startsWith('TASK_')) return
  const task = tasksStore.tasks.find((item) => item.id === id)
  if (!task || task.done || isArchivedTask(task) || !task.type.startsWith('TASK_') ||
      task.type === type || !tasksStore.canEditTask(task.id) || !branchesStore.getActiveBoardTaskIds().includes(task.id)) return

  function move(item: Task, nextType: TaskType) {
    tasksStore.updateTask(item.id, {
      type: nextType,
      ...(nextType !== 'TASK_DAY' ? { targetTime: '' } : {}),
    })
    refreshReminder(item.id)
  }

  if (!tasksStore.canChangeTaskType(task.id, type)) {
    const counterpart = tasksStore.getTasksByType(type).find(
      item => item.id !== task.id &&
        tasksStore.canChangeTaskType(task.id, type, item.id) &&
        tasksStore.canChangeTaskType(item.id, task.type, task.id),
    )
    if (!counterpart) {
      warning('В этом горизонте уже три активные задачи')
      return
    }
    const previousType = task.type
    move(counterpart, previousType)
    move(task, type)
    success('Задачи поменялись местами')
    return
  }

  move(task, type)
  success('Задача перенесена')
}
</script>

<style scoped lang="scss">
.task-sections {
  display: grid;
  gap: var(--panel-gap);
  padding-bottom: var(--panel-gap);

  @include mobile {
    padding-bottom: 0;
  }
}

.task-section-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-5);

  @include tablet {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  @include mobile {
    grid-template-columns: 1fr;
  }
}
</style>
