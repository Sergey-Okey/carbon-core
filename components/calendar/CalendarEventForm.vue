<template>
  <AppModal
    :title="event ? 'Изменить событие' : 'Новое событие'"
    :editor-icon="CalendarDays"
    size="md"
    as-form
    editor
    :close-on-backdrop="false"
    @close="emit('close')"
    @submit="submit"
  >
    <div class="event-form">
      <div class="event-form__fields">
        <AppFormField
          hide-label
          label="Название"
          :for-id="`${formId}-title`"
          :required="true"
          :error="titleError"
        >
          <AppInput
            :id="`${formId}-title`"
            v-model="title"
            size="md"
            :invalid="Boolean(titleError)"
            :maxlength="160"
            placeholder="Название события"
            autocomplete="off"
            required
          />
        </AppFormField>

        <EditorSchedule
          :id="formId"
          v-model:date="dateKey"
          v-model:time="time"
          :error="dateError"
          show-time
          @update:date="dateError = ''"
        />
      </div>

      <p v-if="time" class="event-form__hint">
        При включённых уведомлениях напомним за 15 минут и в момент начала.
      </p>
    </div>

    <template #footer>
      <div class="modal-actions">
        <AppButton size="md" type="button" variant="secondary" @click="emit('close')">
          Отмена
        </AppButton>
        <AppButton size="md" type="submit" variant="primary" :disabled="!title.trim() || !dateKey">Сохранить</AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue'
import EditorSchedule from '~/components/ui/forms/EditorSchedule.vue'
import CalendarDays from 'lucide-vue-next/dist/esm/icons/calendar-days.js'
import type { CalendarEvent, NewCalendarEvent } from '~/types/calendarEvent.types'

const props = defineProps<{
  event?: CalendarEvent
  dateKey: string
}>()
const formId = useId()

const emit = defineEmits<{
  close: []
  save: [event: NewCalendarEvent]
}>()

const title = ref(props.event?.title ?? '')
const dateKey = ref(props.dateKey)
const time = ref(props.event?.time ?? '')
const titleError = ref('')
const dateError = ref('')

watch(title, (value) => {
  if (value.trim()) titleError.value = ''
})

function submit() {
  const cleanTitle = title.value.trim()
  if (!cleanTitle) {
    titleError.value = 'Укажите название события'
    document.getElementById(formId + '-title')?.focus()
    return
  }
  titleError.value = ''
  if (!dateKey.value) {
    dateError.value = 'Выберите дату.'
    return
  }
  dateError.value = ''
  emit('save', {
    title: cleanTitle,
    dateKey: dateKey.value,
    ...(time.value ? { time: time.value } : {}),
  })
}
</script>

<style scoped lang="scss">
.event-form {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap);
}

.event-form__fields {
  display: flex;
  flex-direction: column;
  gap: var(--form-field-gap);
}

.event-form__hint {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}
</style>
