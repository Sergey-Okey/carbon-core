<template>
  <AppModal
    :title="props.isCreateMode ? 'Новый этап' : 'Редактировать этап'"
    as-form
    size="lg"
    fill-body
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="handleSubmit"
  >
    <div class="sheet-form">
      <section class="sheet-form__section" aria-labelledby="milestone-main-title">
        <h4 id="milestone-main-title" class="sheet-form__title">Основное</h4>
        <div class="sheet-form__stack">
          <AppFormField
            label="Название"
            for-id="milestone-name"
            :required="true"
            :error="nameTouched && !canSubmit ? 'Укажите название этапа' : undefined"
          >
            <AppInput
              id="milestone-name"
              v-model="form.name"
              size="lg"
              placeholder="Название этапа"
              autocomplete="off"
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
        </div>
      </section>

      <section class="sheet-form__section" aria-labelledby="milestone-look-title">
        <h4 id="milestone-look-title" class="sheet-form__title">Вид</h4>
        <div class="sheet-form__grid">
          <AppFormField label="Иконка">
            <AppIconPicker v-model="form.icon" />
          </AppFormField>

          <AppFormField label="Цвет маркера">
            <AppCustomColorPicker v-model="form.markerColor" label="Выбрать цвет" />
          </AppFormField>
        </div>
      </section>

      <section class="sheet-form__section" aria-labelledby="milestone-bind-title">
        <h4 id="milestone-bind-title" class="sheet-form__title">Привязки</h4>
        <div class="sheet-form__stack sheet-form__stack--bind">
          <AppFormField label="Привычки">
            <BoardTaskPicker
              :model-value="habitIds"
              :tasks="habitTasks"
              :elsewhere-ids="elsewhereIds"
              label="Выбрать привычки"
              @update:model-value="setHabitIds"
              @create="openQuickHabit"
            />
          </AppFormField>

          <AppFormField label="Задачи">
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
      </section>
    </div>

    <template #footer>
      <div class="sheet-form__footer">
        <AppButton
          v-if="!props.isCreateMode"
          size="lg"
          type="button"
          variant="danger"
          class="sheet-form__danger"
          @click="handleDelete"
        >
          Удалить
        </AppButton>
        <div class="sheet-form__actions">
          <AppButton size="lg" type="button" variant="secondary" @click="emit('close')">
            Отмена
          </AppButton>
          <AppButton
            size="lg"
            type="submit"
            variant="primary"
            :disabled="!canSubmit"
            data-tour="milestone-save"
          >
            {{ props.isCreateMode ? 'Создать' : 'Сохранить' }}
          </AppButton>
        </div>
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
})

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
  if (board?.shared) {
    branchesStore.touchActiveBoard()
    useSharedBoardSync().flushPush(board.id)
  }
  showQuickTask.value = false
}
</script>

<style scoped lang="scss">
.sheet-form {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: var(--space-8);
  min-width: 0;
  width: 100%;
  min-height: 0;
  padding: var(--panel-padding);
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.sheet-form__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.sheet-form__title {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.sheet-form__stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;

  &--bind {
    gap: var(--space-3);

    :deep(.task-picker),
    :deep(.task-picker__trigger) {
      width: 100%;
      max-width: 100%;
    }

    :deep(.task-picker__value) {
      min-width: 0;
    }
  }
}

.sheet-form__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: var(--space-4);
  min-width: 0;

  > * {
    min-width: 0;
  }

  @include tablet {
    grid-template-columns: minmax(0, 1fr);
  }

  @include mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}

.sheet-form__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  min-width: 0;

  @include mobile {
    flex-direction: column;
    align-items: stretch;
  }
}

.sheet-form__danger {
  flex: 0 0 auto;

  @include mobile {
    order: 1;
    width: 100%;
  }
}

.sheet-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-left: auto;
  min-width: 0;

  @include mobile {
    order: 0;
    margin-left: 0;
    flex-direction: column-reverse;
    width: 100%;

    :deep(.app-button) {
      width: 100%;
    }
  }
}

@include mobile {
  .sheet-form {
    gap: var(--space-4);
  }

  .sheet-form__stack {
    gap: var(--space-3);
  }
}
</style>
