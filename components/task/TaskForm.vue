<template>
  <AppModal
    :title="modalTitle"
    as-form
    size="md"
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="handleSubmit"
  >
    <div class="sheet-form">
      <section class="sheet-form__section">
        <div class="sheet-form__stack">
          <AppFormField label="Название" for-id="task-title" :required="true" :error="titleError">
            <AppInput
              id="task-title"
              v-model="form.title"
              size="lg"
              :invalid="Boolean(titleError)"
              :placeholder="titlePlaceholder"
              autocomplete="off"
              required
            />
          </AppFormField>

          <AppFormField label="Описание" for-id="task-description">
            <AppNoteEditor
              id="task-description"
              v-model="form.description"
              :placeholder="descriptionPlaceholder"
            />
          </AppFormField>
        </div>
      </section>

      <section v-if="form.type !== 'HABIT'" class="sheet-form__section">
        <div class="sheet-form__stack">
          <AppFormField v-if="showTypeField" label="Тип" for-id="task-type">
            <AppSelect id="task-type" v-model="form.type" size="lg" :options="taskTypeOptions" />
          </AppFormField>

          <AppFormField
            :label="scheduleLabel"
            :for-id="isTodayTask ? 'task-time' : 'task-date'"
          >
            <AppTimePicker
              v-if="isTodayTask"
              id="task-time"
              v-model="form.targetTime"
              :label="scheduleLabel"
            />
            <AppDatePicker v-else id="task-date" v-model="form.targetDate" :label="scheduleLabel" />
          </AppFormField>
        </div>
      </section>

      <section class="sheet-form__section">
        <div class="sheet-form__stack sheet-form__stack--tight">
          <div class="tags-cloud">
            <template v-for="tag in form.tags" :key="tag.id">
              <div
                class="tag-wrapper"
                :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
              >
                <button
                  type="button"
                  class="tag-btn active"
                  aria-pressed="true"
                >
                  <span class="tag-dot" />
                  <span class="tag-name">{{ tag.name }}</span>
                </button>
                <button
                  type="button"
                  class="tag-delete"
                  aria-label="Отвязать тег"
                  @click.stop="deleteTag(tag.id)"
                >
                  <X :size="14" />
                </button>
              </div>
            </template>
            <button
              type="button"
              class="tag-btn add-tag-btn"
              aria-label="Добавить тег"
              @click="openAddTagModal"
            >
              <Plus :size="16" />
              <span class="tag-name">Добавить</span>
            </button>
          </div>

          <div v-if="allTags.length" class="available-tags">
            <p class="available-tags__label">Из существующих</p>
            <div class="tags-cloud">
              <template v-if="availableTags.length">
                <button
                  v-for="tag in availableTags"
                  :key="tag.id"
                  type="button"
                  class="tag-btn"
                  :style="{ '--tag-color': tag.color || 'var(--color-accent)' }"
                  @click="selectExistingTag(tag)"
                >
                  <span class="tag-dot" />
                  <span class="tag-name">{{ tag.name }}</span>
                </button>
              </template>
              <p v-else class="helper-text">Все теги выбраны</p>
            </div>
          </div>
        </div>
      </section>

      <section v-if="showExtras" class="sheet-form__section">
        <div class="sheet-form__toggles">
          <div class="sheet-form__toggle">
            <span>Создать ветку по задаче</span>
            <AppSwitch
              v-model="createBranch"
              :disabled="placeInArchive"
              aria-label="Создать ветку по задаче"
            />
          </div>
          <div v-if="allowArchive" class="sheet-form__toggle">
            <span>Поместить в архив</span>
            <AppSwitch v-model="placeInArchive" aria-label="Поместить в архив" />
          </div>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="sheet-form__actions">
        <AppButton size="lg" variant="secondary" @click="emit('close')">Отмена</AppButton>
        <AppButton size="lg" type="submit" variant="primary" data-tour="task-save">
          {{ editing ? 'Сохранить' : submitButtonText }}
        </AppButton>
      </div>
    </template>
  </AppModal>

  <AppModal
    v-if="showAddTagModal"
    title="Новый тег"
    size="sm"
    as-form
    :close-on-backdrop="false"
    @close="closeAddTagModal"
    @submit="createTag"
  >
    <div class="sheet-form">
      <section class="sheet-form__section">
        <div class="sheet-form__stack">
          <AppFormField label="Название" for-id="tag-name" :required="true">
            <AppInput id="tag-name" v-model="newTagName" size="lg" placeholder="Тег" required />
          </AppFormField>

          <AppFormField label="Цвет">
            <div class="tag-color-row" role="group" aria-label="Цвет тега">
              <AppColorPicker v-model="newTagColor" />
              <AppCustomColorPicker v-model="newTagColor" size="lg" />
            </div>
          </AppFormField>

          <AppFormField v-if="showTagBranch" label="Ветка" for-id="tag-branch">
            <AppSelect
              id="tag-branch"
              v-model="newTagBranchId"
              size="lg"
              :options="branchOptions"
              placeholder="Для задачи"
            />
          </AppFormField>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="sheet-form__actions">
        <AppButton size="lg" variant="secondary" @click="closeAddTagModal">Отмена</AppButton>
        <AppButton size="lg" type="submit" variant="primary">Создать</AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
import { X, Plus } from 'lucide-vue-next'
import type { AppSelectOption } from '~/types/ui.types'
import type { BranchId } from '~/types/branch.types'
import type { Task, TaskFormData, TaskTag, TaskType } from '~/types/task.types'
import type { Tag } from '~/types/tag.types'

const props = defineProps<{
  task?: Task
  defaultDate?: string
  defaultType?: TaskType
  hideType?: boolean
  allowArchive?: boolean
  defaultArchived?: boolean
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'save', data: TaskFormData): void
}>()

const tagsStore = useTagsStore()
const branchesStore = useBranchesStore()
const { success, warning } = useNotification()
const editing = computed(() => !!props.task)
const createBranch = ref(false)
const placeInArchive = ref(Boolean(props.defaultArchived))
watch(placeInArchive, (value) => {
  if (value) createBranch.value = false
})
watch(
  () => props.defaultArchived,
  (value) => {
    if (!editing.value) placeInArchive.value = Boolean(value)
  }
)
const taskTypeOptions: AppSelectOption[] = [
  { label: 'На день', value: 'TASK_DAY' },
  { label: 'На неделю', value: 'TASK_WEEK' },
  { label: 'На месяц', value: 'TASK_MONTH' },
  { label: 'На год', value: 'TASK_YEAR' },
]
const branchOptions = computed<AppSelectOption[]>(() =>
  [
    { label: 'Без ветки', value: '' },
    ...branchesStore.branches.map((branch) => ({
      label: branch.displayName,
      value: branch.id,
    })),
  ]
)
const titleError = ref('')

const form = reactive({
  title: '',
  description: '',
  type: props.defaultType || 'HABIT',
  targetDate: '',
  targetTime: '09:00',
  tagIds: [] as string[],
  tags: [] as TaskTag[],
})

const showTypeField = computed(
  () =>
    form.type !== 'HABIT' &&
    !props.hideType &&
    (editing.value || props.allowArchive)
)

const showExtras = computed(
  () => !editing.value && form.type !== 'HABIT'
)

const showTagBranch = computed(
  () => form.type !== 'HABIT' && branchesStore.branches.length > 0
)

const allTags = computed<Tag[]>(() => tagsStore.tags)
const availableTags = computed<Tag[]>(() =>
  allTags.value.filter((tag) => !form.tagIds.includes(tag.id))
)
const isTodayTask = computed(() => form.type === 'TASK_DAY')
const scheduleLabel = computed(() => (isTodayTask.value ? 'Время' : 'Дата'))

const modalTitle = computed(() => {
  if (editing.value) {
    return form.type === 'HABIT' ? 'Редактирование привычки' : 'Редактирование задачи'
  }
  return form.type === 'HABIT' ? 'Новая привычка' : 'Новая задача'
})

const submitButtonText = computed(() => {
  return form.type === 'HABIT' ? 'Добавить привычку' : 'Создать задачу'
})

const titlePlaceholder = computed(() => {
  return form.type === 'HABIT'
    ? 'Пример: бег по утрам'
    : 'Пример: подготовить отчёт'
})

const descriptionPlaceholder = computed(() => {
  return form.type === 'HABIT'
    ? 'Что входит в привычку'
    : 'Краткое описание задачи'
})

watch(
  () => form.title,
  (value) => {
    if (value.trim()) titleError.value = ''
  }
)

watch(
  () => props.task,
  (newTask) => {
    if (newTask) {
      form.title = newTask.title
      form.description = newTask.description || ''
      form.type = newTask.type
      form.targetDate = newTask.targetDate || ''
      form.targetTime = newTask.targetTime || '09:00'
      form.tagIds = [...newTask.tagIds]
      form.tags = getTaskTags(newTask)
      createBranch.value = false
      placeInArchive.value = false
    } else {
      form.title = ''
      form.description = ''
      form.type = props.defaultType || 'HABIT'
      form.targetDate = props.defaultDate || ''
      form.targetTime = '09:00'
      form.tagIds = []
      form.tags = []
      createBranch.value = false
      placeInArchive.value = Boolean(props.defaultArchived)
    }
  },
  { immediate: true }
)

watch(
  () => props.defaultDate,
  (value) => {
    if (!editing.value) form.targetDate = value || ''
  }
)

watch(
  () => props.defaultType,
  (newType) => {
    if (!editing.value && newType) {
      form.type = newType
    }
  },
  { immediate: true }
)

watch(
  () => form.type,
  (newType) => {
    if (newType === 'TASK_DAY') {
      if (!form.targetTime) form.targetTime = '09:00'
      return
    }

    form.targetTime = ''
  },
  { immediate: true }
)

function handleSubmit() {
  if (!form.title.trim()) {
    titleError.value = 'Укажите название'
    document.getElementById('task-title')?.focus()
    return
  }
  titleError.value = ''

  emit('save', {
    ...form,
    title: form.title.trim(),
    description: form.description.trim(),
    targetDate: form.targetDate,
    targetTime: form.type === 'TASK_DAY' ? form.targetTime : '',
    tagIds: [...form.tagIds],
    tags: form.tags.map((tag, index) => ({ ...tag, order: index })),
    createBranch: !editing.value && createBranch.value && !placeInArchive.value,
    archivedAt:
      !editing.value && placeInArchive.value ? Date.now() : props.task?.archivedAt,
  })
}
const showAddTagModal = ref(false)
const newTagName = ref('')
const newTagBranchId = ref<BranchId | ''>('')
const newTagColor = ref('var(--color-success)')

function openAddTagModal() {
  newTagName.value = ''
  newTagBranchId.value = ''
  newTagColor.value = 'var(--color-success)'
  showAddTagModal.value = true
}

function closeAddTagModal() {
  showAddTagModal.value = false
}

function createTag() {
  if (!newTagName.value.trim()) return
  if (newTagBranchId.value && !branchesStore.branches.some((branch) => branch.id === newTagBranchId.value)) return

  const name = newTagName.value.trim()
  const existingGlobal = tagsStore.findTagByName(name, newTagBranchId.value)
  if (existingGlobal) {
    if (!form.tagIds.includes(existingGlobal.id)) {
      selectExistingTag(existingGlobal)
      success(`Тег «${name}» добавлен`)
    } else {
      warning('Этот тег уже выбран')
    }
    closeAddTagModal()
    return
  }

  const tag = tagsStore.addTag({
    name,
    branchId: newTagBranchId.value,
    color: newTagColor.value,
    order: tagsStore.tags.length,
  })

  form.tags.push({ ...tag, order: form.tags.length })
  form.tagIds.push(tag.id)

  success(`Тег «${name}» создан`)
  closeAddTagModal()
}

function selectExistingTag(tag: Tag) {
  if (form.tagIds.includes(tag.id)) return
  form.tags.push({
    id: tag.id,
    name: tag.name,
    branchId: tag.branchId,
    color: tag.color,
    order: form.tags.length,
  })
  form.tagIds.push(tag.id)
}

function deleteTag(tagId: string) {
  const index = form.tags.findIndex((tag) => tag.id === tagId)
  if (index === -1) return
  form.tags.splice(index, 1)
  form.tagIds = form.tagIds.filter((id) => id !== tagId)
  success('Тег отвязан')
}

function getTaskTags(task: Task): TaskTag[] {
  if (task.tags?.length) {
    return task.tags.map((tag, index) => ({ ...tag, order: tag.order ?? index }))
  }

  return tagsStore.getTagsByIds(task.tagIds).map((tag, index) => ({
    id: tag.id,
    name: tag.name,
    branchId: tag.branchId,
    color: tag.color,
    order: index,
  }))
}
</script>

<style scoped lang="scss">
.sheet-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  min-width: 0;
  width: 100%;
}

.sheet-form__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  min-width: 0;
}

.sheet-form__stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;

  &--tight {
    gap: var(--space-2);
  }
}

.sheet-form__toggles {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.sheet-form__toggle {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--control-height-lg);
  min-width: 0;
  color: var(--color-text-primary);
  font-size: var(--body-size);
  line-height: var(--body-leading);

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.sheet-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;

  @include mobile {
    flex-direction: column-reverse;

    :deep(.app-button) {
      width: 100%;
    }
  }
}

.tag-color-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-2);
  width: 100%;
  min-width: 0;
}

.available-tags {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}

.available-tags__label,
.helper-text {
  @include meta-text;
  margin: 0;
}

.tags-cloud {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;

  .tag-wrapper {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    min-width: 0;
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--tag-color, var(--color-accent)) 10%, transparent);
  }

  .tag-btn {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
    min-height: var(--control-height-md);
    padding: var(--space-2) var(--space-3);
    border: none;
    border-radius: var(--radius-full);
    color: var(--color-text-primary);
    background: transparent;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--tag-color, var(--color-accent)) 8%, transparent);
    }

    &.active {
      padding-inline-end: var(--space-1);
    }
  }

  .tag-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .tag-dot {
    flex: 0 0 auto;
    width: var(--space-3);
    height: var(--space-3);
    border-radius: var(--radius-full);
    background: var(--tag-color, var(--color-accent));
  }

  .tag-delete {
    display: inline-grid;
    place-items: center;
    flex: 0 0 auto;
    width: var(--space-8);
    height: var(--space-8);
    margin-inline-end: var(--space-1);
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--color-error) 10%, transparent);
      color: var(--color-error);
    }
  }

  .add-tag-btn {
    border: var(--ui-border);
    border-style: dashed;
    color: var(--color-text-muted);

    &:hover {
      background: color-mix(in srgb, var(--color-accent) 7%, transparent);
      color: var(--color-text-primary);
    }
  }
}

@media (pointer: coarse), (max-width: 767px) {
  .tags-cloud {
    .tag-btn {
      min-height: var(--touch-target);
    }

    .tag-delete {
      width: var(--touch-target);
      height: var(--touch-target);
    }
  }
}
</style>
