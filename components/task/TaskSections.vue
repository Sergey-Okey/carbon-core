<template>
  <div class="task-sections">
  <template v-if="showActiveSections">
    <TaskList
      task-type="HABITS"
      title="Привычки"
      default-type="HABIT"
      external-form
      :tasks-override="habits"
      @add="emit('add', $event)"
      @edit="emit('edit', $event)"
    />

    <div class="task-section-grid">
      <TaskList
        task-type="TASK_DAY"
        title="Сегодня"
        default-type="TASK_DAY"
        external-form
        :tasks-override="dayTasks"
        @add="emit('add', $event)"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_WEEK"
        title="Неделя"
        default-type="TASK_WEEK"
        external-form
        :tasks-override="weekTasks"
        @add="emit('add', $event)"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_MONTH"
        title="Месяц"
        default-type="TASK_MONTH"
        external-form
        :tasks-override="monthTasks"
        @add="emit('add', $event)"
        @edit="emit('edit', $event)"
      />
      <TaskList
        task-type="TASK_YEAR"
        title="Год"
        default-type="TASK_YEAR"
        external-form
        :tasks-override="yearTasks"
        @add="emit('add', $event)"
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
