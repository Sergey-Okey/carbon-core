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
      <div class="board-form__pair">
        <AppFormField
          label="Название"
          for-id="branch-name"
          :required="true"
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

        <AppFormField label="Описание" for-id="branch-description">
          <AppNoteEditor
            id="branch-description"
            ref="noteEditorRef"
            v-model="form.description"
            label="Описание ветки"
            placeholder="Например: работа, здоровье, учёба"
          />
        </AppFormField>
      </div>

      <div class="visual-row">
        <AppFormField label="Иконка">
          <AppIconPicker v-model="form.icon" role="group" aria-label="Иконка" />
        </AppFormField>

        <AppFormField label="Цвет маркера">
          <AppCustomColorPicker
            v-model="form.markerColor"
            label="Выбрать цвет"
            size="lg"
            role="group"
            aria-label="Цвет маркера"
          />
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
  gap: var(--space-6);
  min-width: 0;
  width: 100%;
}

.board-form__pair {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.visual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  align-items: start;
  gap: var(--space-2);
  min-width: 0;
  width: 100%;

  > :last-child {
    min-width: 0;
    width: max-content;
    max-width: 100%;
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
  .visual-row {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);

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
