<template>
  <div class="app-form-field" :data-invalid="error ? '' : undefined">
    <label v-if="label" class="field-label" :class="{ 'is-hidden': hideLabel }" :for="forId">
      {{ label }}
      <span v-if="required" class="field-required" aria-hidden="true">*</span>
    </label>
    <div class="field-body">
      <div class="field-control">
        <slot :described-by="fieldAccessibility.describedBy" :invalid="fieldAccessibility.invalid" />
      </div>
      <p v-if="error" :id="messageId" class="field-message is-error" role="alert">
        {{ error }}
      </p>
      <p v-else-if="hint" :id="messageId" class="field-message">{{ hint }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, provide, useId } from 'vue'
import { formFieldContext } from './formFieldContext'

const props = defineProps<{
  label?: string
  forId?: string
  hint?: string
  error?: string
  required?: boolean
  hideLabel?: boolean
}>()

const messageId = `cof-field-message-${useId()}`
const fieldAccessibility = computed(() => ({
  controlId: props.forId,
  describedBy: props.error || props.hint ? messageId : undefined,
  invalid: Boolean(props.error),
}))
provide(formFieldContext, fieldAccessibility)
</script>

<style scoped lang="scss">
.app-form-field {
  display: flex;
  flex-direction: column;
  gap: var(--form-label-gap);
  min-width: 0;
}

.field-label {
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  font-size: var(--form-label-size);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);

  &.is-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }
}

.field-required {
  color: var(--color-error);
}

.field-body {
  display: flex;
  flex-direction: column;
  gap: var(--form-hint-gap);
  min-width: 0;
}

.field-control {
  width: 100%;
  min-width: 0;
}

.field-message {
  @include meta-text;
  color: var(--color-text-muted);

  &.is-error {
    color: var(--color-error);
    font-size: var(--text-sm);
  }
}

.app-form-field[data-invalid] .field-body {
  gap: var(--form-error-gap);
}

.app-form-field[data-invalid] .field-label {
  color: var(--color-error);
}
</style>
