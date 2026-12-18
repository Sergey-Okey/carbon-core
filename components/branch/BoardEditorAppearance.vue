<template>
  <div class="board-editor-appearance">
    <AppSettingsRow label="Иконка" layout="stack">
      <AppIconPicker v-model="icon" always-open />
    </AppSettingsRow>
    <AppSettingsRow label="Цвет" layout="stack">
      <div class="board-editor-appearance__colors">
        <AppColorPicker v-model="color" :options="colors" label="Готовые цвета" />
        <AppCustomColorPicker
          v-model="color"
          label="Свой цвет"
          :active="!colors.some(option => option.value === color)"
          compact
          inline
        />
      </div>
    </AppSettingsRow>
  </div>
</template>

<script setup lang="ts">
const icon = defineModel<string>('icon', { required: true })
const color = defineModel<string>('color', { required: true })

const colors = [
  { label: 'Серый', value: '#d6d6d6' },
  { label: 'Зелёный', value: '#57c785' },
  { label: 'Синий', value: '#3fa9f5' },
  { label: 'Золотой', value: '#e0b64f' },
  { label: 'Сиреневый', value: '#a78bfa' },
]
</script>

<style scoped lang="scss">
.board-editor-appearance {
  min-inline-size: 0;
  border-block-start: var(--ui-border);
}

.board-editor-appearance__colors {
  --color-swatch-radius: var(--radius-full);

  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);

  @media (pointer: coarse), (max-width: 767px) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
  }
}
</style>
