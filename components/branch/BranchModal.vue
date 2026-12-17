<template>
  <AppModal
    :title="branch ? 'Редактировать ветку' : 'Новая ветка'"
    as-form
    editor
    :editor-icon="GitBranch"
    size="md"
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="handleSubmit"
  >
    <div class="board-form">
      <div class="board-form__pair">
        <AppFormField
          hide-label
          label="Название"
          for-id="branch-name"
          :required="true"
          :error="nameTouched && !canSubmit ? 'Укажите название ветки' : undefined"
        >
          <AppInput
            id="branch-name"
            v-model="form.name"
            size="lg"
            required
            placeholder="Название ветки"
            autocomplete="off"
            :invalid="nameTouched && !canSubmit"
            @blur="nameTouched = true"
          />
        </AppFormField>
      </div>

      <AppFormDetails :key="branch?.id" label="Описание и оформление" :initially-open="Boolean(form.description)">
        <div class="visual-row">
          <AppFormField hide-label label="Иконка">
            <AppIconPicker v-model="form.icon" :preview-limit="3" role="group" aria-label="Иконка" />
          </AppFormField>

          <AppFormField hide-label label="Цвет">
            <AppCustomColorPicker
              v-model="form.markerColor"
              compact
              label="Выбрать цвет"
              size="lg"
              role="group"
              aria-label="Цвет маркера"
            />
          </AppFormField>
        </div>
        <AppFormField hide-label label="Описание" for-id="branch-description">
          <AppNoteEditor
            id="branch-description"
            ref="noteEditorRef"
            v-model="form.description"
            min-height="var(--space-16)"
            label="Описание ветки"
            placeholder="Какая цель у этой ветки?"
          />
        </AppFormField>
      </AppFormDetails>
    </div>

    <template #footer>
      <div class="modal-actions">
        <AppButton
          v-if="branch"
          size="lg"
          type="button"
          variant="ghost"
          class="modal-actions__danger"
          aria-label="Удалить ветку"
          title="Удалить ветку"
          @click="emit('delete')"
        >
          <Trash2 :size="18" aria-hidden="true" />
          Удалить
        </AppButton>
        <AppButton size="lg" type="button" variant="secondary" @click="emit('close')">Отмена</AppButton>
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
import GitBranch from 'lucide-vue-next/dist/esm/icons/git-branch.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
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
  gap: var(--form-field-gap);
  min-width: 0;
  width: 100%;
}

.board-form__pair {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap);
  min-width: 0;
}

.visual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: var(--form-field-gap);
  min-width: 0;
  width: 100%;

  > :last-child {
    min-width: 0;
    width: max-content;
    max-width: 100%;
  }
}
</style>
