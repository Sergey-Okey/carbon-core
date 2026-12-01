<template>
  <AppModal
    :title="branch ? 'Редактировать ветку' : 'Новая ветка'"
    as-form
    size="lg"
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="handleSubmit"
  >
    <div class="board-form">
      <AppFormField
        label="Название"
        for-id="branch-name"
        :required="true"
        hide-label
        :error="nameTouched && !canSubmit ? 'Укажите название ветки' : undefined"
      >
        <AppInput
          id="branch-name"
          v-model="form.name"
          size="lg"
          placeholder="Название ветки"
          autocomplete="off"
          :invalid="nameTouched && !canSubmit"
          @blur="nameTouched = true"
        />
      </AppFormField>

      <AppFormField label="Описание" for-id="branch-description" hide-label>
        <AppNoteEditor
          id="branch-description"
          ref="noteEditorRef"
          v-model="form.description"
          label="Описание ветки"
          placeholder="Опишите направление..."
        />
      </AppFormField>

      <div class="visual-row">
        <AppFormField label="Иконка" hide-label>
          <AppIconPicker v-model="form.icon" />
        </AppFormField>

        <AppFormField label="Цвет маркера" hide-label>
          <AppCustomColorPicker v-model="form.markerColor" label="Выбрать цвет" size="lg" />
        </AppFormField>
      </div>
    </div>

    <template #footer>
      <AppButton v-if="branch" size="lg" type="button" variant="danger" @click="emit('delete')">
        Удалить
      </AppButton>
      <div class="footer-actions">
        <AppButton size="lg" type="button" variant="secondary" @click="emit('close')">
          Отмена
        </AppButton>
        <AppButton
          size="lg"
          type="submit"
          variant="primary"
          :disabled="!canSubmit"
          data-tour="branch-save"
        >
          {{ branch ? 'Сохранить' : 'Создать' }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
import type { Branch } from '~/types/branch.types'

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
const noteEditorRef = ref<{ flush?: () => void } | null>(null)
let createFormHydrated = false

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

function handleSubmit() {
  nameTouched.value = true
  if (!canSubmit.value) return
  noteEditorRef.value?.flush?.()
  emit('save', {
    ...form,
    name: form.name.trim(),
    taskIds: props.branch
      ? [...(props.branch.directTaskIds || props.branch.taskIds || [])]
      : [],
  })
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
  grid-template-columns: minmax(0, 1fr) 1px max-content;
  align-items: start;
  column-gap: var(--space-4);
  min-width: 0;
  width: 100%;

  > :first-child {
    min-width: 0;
  }

  > :last-child {
    grid-column: 3;
    min-width: 0;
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
  min-width: 0;
}

@include mobile {
  .board-form {
    gap: var(--space-3);
  }

  .visual-row {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1px auto;
    row-gap: var(--space-4);

    > :last-child {
      grid-column: 1;
      grid-row: 3;
      width: 100%;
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
