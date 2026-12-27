<template>
  <component
    :is="multiline ? 'textarea' : 'input'"
    :id="id"
    class="app-input"
    :class="[`size-${size}`, { invalid: isInvalid }]"
    :type="multiline ? undefined : type"
    :value="modelValue"
    :placeholder="placeholder"
    :required="required"
    :disabled="disabled"
    :aria-invalid="isInvalid || undefined"
    :aria-describedby="describedBy"
    :data-disabled="disabled ? '' : undefined"
    :data-invalid="isInvalid ? '' : undefined"
    :min="min"
    :maxlength="maxlength"
    :autocomplete="autocomplete"
    :inputmode="inputmode"
    :rows="multiline ? rows : undefined"
    @input="handleInput"
  />
</template>

<script setup lang="ts">
import { computed, inject } from 'vue'
import { formFieldContext } from '../forms/formFieldContext'
const props = withDefaults(
  defineProps<{
    modelValue?: string | number
    id?: string
    type?: string
    placeholder?: string
    required?: boolean
    disabled?: boolean
    invalid?: boolean
    ariaDescribedby?: string
    size?: 'sm' | 'md' | 'lg'
    min?: string | number
    maxlength?: string | number
    autocomplete?: string
    inputmode?: string
    multiline?: boolean
    rows?: number
  }>(),
  {
    modelValue: '',
    id: undefined,
    type: 'text',
    placeholder: '',
    required: false,
    disabled: false,
    invalid: false,
    ariaDescribedby: undefined,
    size: 'md',
    min: undefined,
    maxlength: undefined,
    autocomplete: undefined,
    inputmode: undefined,
    multiline: false,
    rows: 3,
  }
)

const fieldContext = inject(formFieldContext, undefined)
const matchingField = computed(() => props.id && fieldContext?.value.controlId === props.id ? fieldContext.value : undefined)
const isInvalid = computed(() => props.invalid || Boolean(matchingField.value?.invalid))
const describedBy = computed(() => {
  const ids = [props.ariaDescribedby, matchingField.value?.describedBy].filter(Boolean).join(' ').split(/\s+/).filter(Boolean)
  return [...new Set(ids)].join(' ') || undefined
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | number | undefined): void
}>()

function handleInput(event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement
  if (props.type === 'number') {
    emit('update:modelValue', target.value === '' ? undefined : Number(target.value))
    return
  }
  emit('update:modelValue', target.value)
}
</script>

<style scoped lang="scss">
.app-input {
  appearance: none;
  -webkit-appearance: none;
  inline-size: 100%;
  @include input-shell;
  color: var(--color-text-primary);
  font: inherit;
  font-family: var(--font-sans);
  font-weight: var(--weight-normal);
  @include form-control(md);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    box-shadow var(--transition-standard);

  &::placeholder {
    color: var(--color-text-muted);
    opacity: 1;
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled):not([data-disabled]) {
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    }
  }

  &:focus {
    outline: none;
  }

  &:focus-visible {
    background: var(--color-surface-2);
    @include input-focus;
  }

  &:-webkit-autofill,
  &:-webkit-autofill:hover,
  &:-webkit-autofill:focus {
    -webkit-text-fill-color: var(--color-text-primary);
    caret-color: var(--color-text-primary);
    box-shadow: 0 0 0 1000px var(--color-surface-1) inset;
    transition: background-color 9999s ease-out;
  }

  &:disabled,
  &[data-disabled] {
    opacity: 0.6;
    cursor: not-allowed;
    box-shadow: none;
  }

  &[data-invalid],
  &.invalid {
    border-color: var(--color-error);
    outline: none;

    &:focus-visible {
      @include input-focus(var(--focus-ring-color-error));
    }
  }
}

.size-md:not(textarea) {
  height: var(--control-height-md);
  min-height: var(--control-height-md);
}

.size-lg:not(textarea) {
  @include form-control(lg);
  height: var(--control-height-lg);
  border-radius: var(--radius-md);
}

.size-sm:not(textarea) {
  @include form-control(sm);
  height: var(--control-height-sm);
}

textarea.app-input {
  height: auto;
  min-height: calc(var(--space-11) * 2);
  padding-block: var(--space-3);
  line-height: var(--leading-normal);
  resize: vertical;
}

textarea.app-input.size-lg {
  @include form-control(lg);
  min-height: calc(var(--space-14) * 2);
  padding-block: var(--space-4);
}

input[type='search'].app-input {
  appearance: none;

  &::-webkit-search-decoration,
  &::-webkit-search-cancel-button,
  &::-webkit-search-results-button,
  &::-webkit-search-results-decoration {
    appearance: none;
    display: none;
  }
}

</style>
