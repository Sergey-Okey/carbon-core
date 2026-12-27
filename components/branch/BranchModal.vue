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
            size="md"
            required
            placeholder="Название ветки"
            autocomplete="off"
            :invalid="nameTouched && !canSubmit"
            @blur="nameTouched = true"
          />
        </AppFormField>
      </div>

      <AppFormDetails :key="branch?.id" label="Описание" :initially-open="Boolean(form.description)">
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
      <BoardEditorAppearance v-model:icon="form.icon" v-model:color="form.markerColor" />
    </div>

    <template #footer>
      <div class="modal-actions">
        <AppButton
          v-if="branch"
          size="md"
          type="button"
          variant="ghost"
          class="modal-actions__danger"
          aria-label="Удалить ветку"
          @click="emit('delete')"
        >
          <Trash2 :size="18" aria-hidden="true" />
          Удалить
        </AppButton>
        <AppButton size="md" type="button" variant="secondary" data-tour="course-branch-cancel" @click="emit('close')">Отмена</AppButton>
        <AppButton
          size="md"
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

</style>
