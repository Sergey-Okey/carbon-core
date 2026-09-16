<template>
  <AppModal
    :title="branch ? 'Редактировать ветку' : 'Новая ветка'"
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
        for-id="branch-name"
        :error="nameTouched && !canSubmit ? 'Укажите название ветки' : undefined"
      >
        <AppInput
          id="branch-name"
          v-model="form.name"
          placeholder="Название ветки"
          :invalid="nameTouched && !canSubmit"
          @blur="nameTouched = true"
        />
      </AppFormField>

      <AppFormField label="Описание" for-id="branch-description">
        <AppNoteEditor
          id="branch-description"
          ref="noteEditorRef"
          v-model="form.description"
          label="Описание ветки"
          placeholder="Опишите направление..."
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

      <AppFormField v-if="branch" label="Задачи ветки">
        <BoardTaskPicker
          v-model="form.taskIds"
          :tasks="availableTasks"
          :elsewhere-ids="[...linkedTaskIds]"
          show-type
          @create="openQuickTask"
        />
      </AppFormField>

    </div>

    <template #footer>
      <AppButton v-if="branch" type="button" variant="danger" @click="emit('delete')">
        Удалить
      </AppButton>
      <div class="footer-actions">
        <AppButton type="button" variant="secondary" @click="emit('close')">
          Отмена
        </AppButton>
        <AppButton type="submit" variant="primary" :disabled="!canSubmit" data-tour="branch-save">
          {{ branch ? 'Сохранить' : 'Создать' }}
        </AppButton>
      </div>
    </template>
  </AppModal>
  <TaskForm v-if="showQuickTask" default-type="TASK_DAY" @close="showQuickTask = false" @save="handleQuickTask" />
</template>

<script setup lang="ts">
import type { Branch } from '~/types/branch.types'
import type { TaskFormData } from '~/types/task.types'
import { isBoardLinkableTask } from '~/utils/taskArchive'

const props = defineProps<{ branch?: Branch | null }>()
const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'save',
    data: { name: string; icon: string; description: string; taskIds: string[]; markerColor: string }
  ): void
  (e: 'delete'): void
}>()

const nameTouched = ref(false)
const showQuickTask = ref(false)
const noteEditorRef = ref<{ flush?: () => void } | null>(null)
let createFormHydrated = false
const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const linkedTaskIds = computed(() => {
  const ids = new Set<string>()
  for (const branch of branchesStore.branches) {
    const currentBranch = props.branch?.id === branch.id
    if (!currentBranch) {
      for (const id of branch.directTaskIds || branch.taskIds || []) ids.add(id)
    }
    for (const milestone of branch.milestones) {
      for (const id of milestone.taskIds || []) ids.add(id)
    }
  }
  return ids
})
const availableTasks = computed(() =>
  tasksStore.tasks.filter((task) => isBoardLinkableTask(task))
)

const canSubmit = computed(() => form.name.trim().length > 0)

const form = reactive({
  name: '',
  icon: 'target',
  description: '',
  markerColor: '#d6d6d6',
  taskIds: [] as string[],
})

watch(
  () => props.branch?.id,
  () => {
    if (!props.branch && createFormHydrated) return
    createFormHydrated = !props.branch
    nameTouched.value = false

    if (props.branch) {
      form.name = props.branch.displayName
      form.icon = props.branch.icon
      form.description = props.branch.description || ''
      form.markerColor = props.branch.markerColor || props.branch.backgroundColor || '#d6d6d6'
      form.taskIds = [...(props.branch.directTaskIds || props.branch.taskIds || [])]
      return
    }

    form.name = ''
    form.icon = 'target'
    form.description = ''
    form.markerColor = '#d6d6d6'
    form.taskIds = []
  },
  { immediate: true }
)

function openQuickTask() {
  noteEditorRef.value?.flush?.()
  showQuickTask.value = true
}

function handleSubmit() {
  nameTouched.value = true
  if (!canSubmit.value) return
  emit('save', { ...form, name: form.name.trim() })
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
  form.taskIds.push(task.id)
  showQuickTask.value = false
}
</script>

<style scoped lang="scss">
.board-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.visual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 1px max-content;
  align-items: start;
  column-gap: var(--space-4);

  > :last-child {
    grid-column: 3;
    width: max-content;
    max-width: 100%;
  }

  &::after {
    content: '';
    grid-column: 2;
    grid-row: 1;
    align-self: stretch;
    width: 1px;
    background: var(--ui-border-color);
  }
}

.footer-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-left: auto;
}

@media (max-width: 640px) {
  .board-form {
    gap: var(--space-3);
  }

  .visual-row {
    grid-template-columns: 1fr;
    grid-template-rows: auto 1px auto;
    row-gap: var(--space-4);

    > :last-child {
      grid-column: 1;
      grid-row: 3;
      width: auto;
      max-width: 100%;
    }

    &::after {
      grid-column: 1;
      grid-row: 2;
      width: auto;
      height: 1px;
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
