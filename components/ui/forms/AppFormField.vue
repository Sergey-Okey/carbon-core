<template>
  <div class="app-form-field" :data-invalid="error ? '' : undefined">
    <label v-if="label" class="field-label" :class="{ 'is-hidden': hideLabel }" :for="forId">
      {{ label }}
      <span v-if="required" class="field-required" aria-hidden="true">*</span>
    </label>
    <div class="field-control">
      <slot />
    </div>
    <p
      v-if="error"
      class="field-message is-error"
      role="alert"
    >
      {{ error }}
    </p>
    <p v-else-if="hint" class="field-message">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  label?: string
  forId?: string
  hint?: string
  error?: string
  required?: boolean
  hideLabel?: boolean
}>()
</script>

<style scoped lang="scss">
.app-form-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.field-label {
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: var(--text-md);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);

  &.is-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }
}

.field-required {
  color: var(--color-error);
}

.field-control {
  width: 100%;
  min-width: 0;
}

.field-message {
  @include meta-text;
  color: var(--color-text-muted);

  &.is-error {
    // gap колонки --space-3 держим для label/hint,
    // ошибку прижимаем к полю до --space-1
    margin-top: calc(var(--space-1) - var(--space-3));
    color: var(--color-error);
    font-size: var(--text-sm);
  }
}

.app-form-field[data-invalid] .field-label {
  color: var(--color-error);
}
</style>
