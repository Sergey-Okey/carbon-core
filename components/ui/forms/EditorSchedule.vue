<template>
  <div class="editor-schedule">
    <div class="schedule-fields" data-picker-width-anchor role="group" aria-label="Дата и время">
      <AppFormField
        hide-label
        label="Дата"
        :for-id="id + '-date'"
        :required="error !== undefined"
        :error="error"
      >
        <AppDatePicker
          :id="id + '-date'"
          v-model="date"
          label="Дата"
          placeholder="Дата"
          compact
          match-field-width
          size="md"
          :invalid="!!error"
        />
      </AppFormField>
      <AppFormField v-if="showTime" hide-label label="Время" :for-id="id + '-time'">
        <AppTimePicker
          :id="id + '-time'"
          v-model="time"
          label="Время"
          placeholder="Время"
          compact
          match-field-width
          clearable
          size="md"
        />
      </AppFormField>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ id: string; showTime: boolean; error?: string }>()
const date = defineModel<string>('date', { required: true })
const time = defineModel<string>('time', { required: true })
</script>

<style scoped lang="scss">
.editor-schedule {
  min-inline-size: 0;
}

.schedule-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--form-field-gap);

  &:has(> :nth-child(2)) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 359px) {
  .schedule-fields:has(> :nth-child(2)) { grid-template-columns: minmax(0, 1fr); }
}

.schedule-fields :deep(:is(.date-trigger, .time-trigger)) {
  justify-content: flex-start;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
</style>
