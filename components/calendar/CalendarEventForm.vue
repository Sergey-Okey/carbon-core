<template>
  <AppModal
    title="Новое событие"
    size="lg"
    as-form
    @close="emit('close')"
    @submit="submit"
  >
    <div class="event-form">
      <div class="event-form__fields">
        <AppFormField label="Название" :for-id="`${formId}-title`" :required="true">
          <AppInput
            :id="`${formId}-title`"
            v-model="title"
            size="lg"
            :maxlength="160"
            autocomplete="off"
            required
          />
        </AppFormField>

        <div class="event-form__row">
          <AppFormField
            label="Дата"
            :for-id="`${formId}-date`"
            :error="dateError"
            :required="true"
          >
            <AppDatePicker
              :id="`${formId}-date`"
              v-model="dateKey"
              label="Дата"
              size="lg"
              :invalid="Boolean(dateError)"
              @update:model-value="dateError = ''"
            />
          </AppFormField>
          <AppFormField label="Время" :for-id="`${formId}-time`">
            <AppTimePicker
              :id="`${formId}-time`"
              v-model="time"
              label="Время"
              size="lg"
            />
          </AppFormField>
        </div>
      </div>

      <p class="event-form__hint">
        При включённых уведомлениях напомним за 15 минут и в момент начала.
      </p>
    </div>

    <template #footer>
      <div class="event-form__actions">
        <AppButton size="lg" type="button" variant="secondary" @click="emit('close')">
          Отмена
        </AppButton>
        <AppButton size="lg" type="submit" variant="primary">Сохранить</AppButton>
      </div>
    </template>
  </AppModal>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue'
import type { NewCalendarEvent } from '~/types/calendarEvent.types'

const props = defineProps<{
  dateKey: string
}>()
const formId = useId()

const emit = defineEmits<{
  close: []
  save: [event: NewCalendarEvent]
}>()

const title = ref('')
const dateKey = ref(props.dateKey)
const time = ref('')
const dateError = ref('')

function submit() {
  const cleanTitle = title.value.trim()
  if (!cleanTitle) return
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
  gap: var(--space-8);
}

.event-form__fields {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.event-form__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);

  @include mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}

.event-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  inline-size: 100%;
  min-inline-size: 0;

  @include mobile {
    flex-direction: column-reverse;

    :deep(.app-button) {
      inline-size: 100%;
    }
  }
}

.event-form__hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  line-height: var(--leading-normal);
}
</style>
