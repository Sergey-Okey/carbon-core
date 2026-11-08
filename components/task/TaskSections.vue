<template>
  <div class="task-sections">
  <template v-if="showActiveSections">
    <TaskList
      task-type="HABITS"
      title="Привычки"
      default-type="HABIT"
      external-form
      :tasks-override="habits"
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
        :tasks-override="dayTasks"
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
        :tasks-override="weekTasks"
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
        :tasks-override="monthTasks"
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
        :tasks-override="yearTasks"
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
    :tasks-override="archivedTasks"
    empty-text="В архиве пока нет задач."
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
    :tasks-override="completedTasks"
    empty-text="Завершённых задач пока нет."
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
    :tasks-override="deletedTasks"
    empty-text="Удалённых задач пока нет."
    @edit="emit('edit', $event)"
  />
  </div>
</template>

<script setup lang="ts">
import type { Task, TaskType } from '~/types/task.types'
import { isArchivedTask } from '~/utils/taskArchive'

defineProps<{
  showActiveSections: boolean
  showCompletedSection: boolean
  showArchiveSection: boolean
  showDeletedSection: boolean
  habits: Task[]
  dayTasks: Task[]
  weekTasks: Task[]
  monthTasks: Task[]
  yearTasks: Task[]
  completedTasks: Task[]
  archivedTasks: Task[]
  deletedTasks: Task[]
}>()

const emit = defineEmits<{
  (e: 'add', type: TaskType, archived?: boolean): void
  (e: 'edit', task: Task): void
}>()

const tasksStore = useTasksStore()
const dropType = ref('')
const gridEl = ref<HTMLElement | null>(null)
const { success, warning } = useNotification()

/** Карточку бросили в другой горизонт: меняем тип задачи, а не копируем её. */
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
  if (!task || task.done || task.type === type) return

  if (!tasksStore.canAddTask(type)) {
    // Целевой горизонт полон: не копим четвёртую, а меняем задачи местами.
    const counterpart = tasksStore.tasks.find(
      (item) =>
        item.type === type &&
        !item.done &&
        !isArchivedTask(item) &&
        item.id !== task.id,
    )
    if (!counterpart) {
      warning('В этом горизонте уже три активные задачи')
      return
    }
    tasksStore.updateTask(counterpart.id, { type: task.type })
    tasksStore.updateTask(id, { type })
    success('Задачи поменялись местами')
    return
  }

  tasksStore.updateTask(id, { type })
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

// Расстановка как в секции «Три слота и архив» на онбординге: четыре равные
// колонки по горизонтам, на планшете — две, на телефоне — одна.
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
