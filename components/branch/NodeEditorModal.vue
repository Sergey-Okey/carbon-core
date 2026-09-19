<template>
  <AppModal
    :title="props.isCreateMode ? 'Новый этап' : 'Редактировать этап'"
    as-form
    size="lg"
    allow-overflow
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="handleSubmit"
  >
    <div class="board-form">
      <AppFormField
        label="Название"
        for-id="milestone-name"
        :error="nameTouched && !canSubmit ? 'Укажите название этапа' : undefined"
      >
        <AppInput
          id="milestone-name"
          v-model="form.name"
          placeholder="Название этапа"
          :invalid="nameTouched && !canSubmit"
          @blur="nameTouched = true"
        />
      </AppFormField>

      <AppFormField label="Описание" for-id="milestone-description">
        <AppNoteEditor
          id="milestone-description"
          ref="noteEditorRef"
          v-model="form.description"
          placeholder="Краткое описание этапа"
        />
      </AppFormField>

      <div class="visual-row">
        <AppFormField label="Иконка">
          <AppIconPicker v-model="form.icon" />
        </AppFormField>

        <AppFormField label="Цвет маркера">
          <AppCustomColorPicker v-model="form.markerColor" label="Выбрать цвет" />
        </AppFormField>
      </div>

      <AppFormField
        v-if="!props.isCreateMode && branchOptions.length > 1"
        label="Ветка"
        for-id="milestone-branch"
      >
        <AppSelect
          id="milestone-branch"
          v-model="form.branchId"
          :options="branchOptions"
          placeholder="Выберите ветку"
        />
      </AppFormField>

      <div class="bind-stack">
        <AppFormField label="Привязанные привычки">
          <BoardTaskPicker
            :model-value="habitIds"
            :tasks="habitTasks"
            :elsewhere-ids="elsewhereIds"
            label="Выбрать привычки"
            @update:model-value="setHabitIds"
            @create="openQuickHabit"
          />
        </AppFormField>

        <AppFormField label="Привязанные задачи">
          <BoardTaskPicker
            :model-value="linkedTaskIds"
            :tasks="nonHabitTasks"
            :elsewhere-ids="elsewhereIds"
            show-type
            @update:model-value="setLinkedTaskIds"
            @create="openQuickTask"
          />
        </AppFormField>
      </div>
    </div>

    <template #footer>
      <AppButton
        v-if="!props.isCreateMode"
        type="button"
        variant="danger"
        @click="handleDelete"
      >
        Удалить
      </AppButton>
      <div class="footer-actions">
        <AppButton type="button" variant="secondary" @click="emit('close')">
          Отмена
        </AppButton>
        <AppButton type="submit" variant="primary" :disabled="!canSubmit" data-tour="milestone-save">
          {{ props.isCreateMode ? 'Создать' : 'Сохранить' }}
        </AppButton>
      </div>
    </template>
  </AppModal>
  <TaskForm
    v-if="showQuickTask"
    :default-type="quickCreateType"
    allow-archive
    @close="showQuickTask = false"
    @save="handleQuickTask"
  />
</template>

<script setup lang="ts">
import type { Milestone } from '~/types/branch.types'
import type { TaskFormData } from '~/types/task.types'
import { isBoardLinkableTask } from '~/utils/taskArchive'

const props = defineProps<{ milestone: Milestone; isCreateMode?: boolean }>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', updates: Partial<Milestone>): void
  (e: 'delete'): void
}>()

const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const nameTouched = ref(false)
const showQuickTask = ref(false)
const quickCreateType = ref<'HABIT' | 'TASK_DAY'>('TASK_DAY')
const noteEditorRef = ref<{ flush?: () => void } | null>(null)
let createFormHydrated = false

const taskIdsLinkedToOtherMilestones = computed(
  () =>
    new Set(
      branchesStore.branches.flatMap((branch) =>
        [
          ...(branch.directTaskIds || branch.taskIds || []),
          ...branch.milestones
            .filter((milestone) => milestone.id !== props.milestone.id)
            .flatMap((milestone) => milestone.taskIds),
        ]
      )
    )
)

const activeTasks = computed(() =>
  tasksStore.tasks.filter((task) => isBoardLinkableTask(task))
)
const habitTasks = computed(() =>
  activeTasks.value.filter((task) => task.type === 'HABIT')
)
const nonHabitTasks = computed(() =>
  activeTasks.value.filter((task) => task.type !== 'HABIT')
)
const elsewhereIds = computed(() => [...taskIdsLinkedToOtherMilestones.value])
const canSubmit = computed(() => form.name.trim().length > 0)

const habitIdSet = computed(
  () => new Set(habitTasks.value.map((task) => task.id))
)
const habitIds = computed(() =>
  form.taskIds.filter((id) => habitIdSet.value.has(id))
)
const linkedTaskIds = computed(() =>
  form.taskIds.filter((id) => !habitIdSet.value.has(id))
)

function setHabitIds(ids: string[]) {
  form.taskIds = [...ids, ...linkedTaskIds.value]
}

function setLinkedTaskIds(ids: string[]) {
  form.taskIds = [...habitIds.value, ...ids]
}

const form = reactive({
  name: '',
  description: '',
  icon: 'target',
  markerColor: '#d6d6d6',
  taskIds: [] as string[],
  branchId: '',
})

const parentBranchId = computed(
  () =>
    branchesStore.branches.find((branch) =>
      branch.milestones.some((milestone) => milestone.id === props.milestone.id)
    )?.id || ''
)

const branchOptions = computed(() =>
  branchesStore.branches.map((branch) => ({
    label: branch.displayName,
    value: branch.id,
    color: branch.markerColor || branch.backgroundColor,
  }))
)

watch(
  () => props.milestone.id,
  () => {
    if (props.isCreateMode && createFormHydrated) return
    createFormHydrated = true
    nameTouched.value = false
    form.name = props.milestone.name
    form.description = props.milestone.description || ''
    form.icon = props.milestone.icon || 'target'
    form.markerColor =
      props.milestone.markerColor || props.milestone.backgroundColor || '#d6d6d6'
    form.taskIds = [...(props.milestone.taskIds || [])]
    form.branchId = parentBranchId.value
  },
  { immediate: true }
)

function openQuickHabit() {
  noteEditorRef.value?.flush?.()
  quickCreateType.value = 'HABIT'
  showQuickTask.value = true
}

function openQuickTask() {
  noteEditorRef.value?.flush?.()
  quickCreateType.value = 'TASK_DAY'
  showQuickTask.value = true
}

function handleSubmit() {
  nameTouched.value = true
  if (!canSubmit.value) return
  if (
    !props.isCreateMode &&
    form.branchId &&
    form.branchId !== parentBranchId.value
  ) {
    branchesStore.moveMilestoneToBranch(props.milestone.id, form.branchId)
  }
  emit('save', {
    name: form.name.trim(),
    description: form.description,
    icon: form.icon,
    markerColor: form.markerColor,
    taskIds: form.taskIds,
  })
}

async function handleDelete() {
  const ok = await confirm('Удалить этот этап?')
  if (!ok) return
  emit('delete')
  emit('close')
}

function handleQuickTask(data: TaskFormData) {
  const task = tasksStore.addTask({
    title: data.title || 'Новая задача',
    description: data.description,
    type: data.type || 'TASK_DAY',
    targetDate: data.targetDate,
    targetTime: data.targetTime,
    tagIds: data.tagIds || [],
    tags: data.tags || [],
    archivedAt: data.archivedAt,
  })
  if (!task) return
  if (!form.taskIds.includes(task.id)) form.taskIds.push(task.id)
  branchesStore.linkTaskToActiveBoard(task.id)
  const board = branchesStore.getActiveBoard()
  if (board?.shared) useSharedBoardSync().flushPush(board.id)
  showQuickTask.value = false
}
</script>

<style scoped lang="scss">
.board-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
  width: 100%;
}

.visual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: start;
  column-gap: var(--space-4);
  min-width: 0;
  width: 100%;

  > :first-child {
    min-width: 0;
    padding-inline-end: var(--space-4);
    border-inline-end: 1px solid var(--ui-border-color);
  }

  > :last-child {
    min-width: 0;
    width: max-content;
    max-width: 100%;
  }
}

.bind-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
  width: 100%;

  :deep(.app-form-field) {
    gap: var(--space-2);
    min-width: 0;
  }

  :deep(.task-picker),
  :deep(.task-picker__trigger) {
    width: 100%;
    max-width: 100%;
  }

  :deep(.task-picker__value) {
    min-width: 0;
  }
}

.footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-left: auto;
  min-width: 0;
}

@media (max-width: 640px) {
  .board-form {
    gap: var(--space-3);
  }

  .bind-stack {
    gap: var(--space-2);
  }

  .visual-row {
    grid-template-columns: minmax(0, 1fr);
    row-gap: var(--space-4);

    > :first-child {
      padding-inline-end: 0;
      padding-bottom: var(--space-4);
      border-inline-end: 0;
      border-bottom: 1px solid var(--ui-border-color);
    }

    > :last-child {
      width: 100%;
      max-width: 100%;
    }
  }

  .footer-actions {
    width: 100%;
    flex-direction: column;
    margin-left: 0;

    :deep(.app-button) {
      width: 100%;
    }
  }
}
</style>
