<template>
  <div class="color-picker" role="radiogroup" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="swatch"
      :class="{ active: option.value === modelValue }"
      :style="swatchStyle(option)"
      role="radio"
      :aria-label="option.label"
      :aria-checked="option.value === modelValue"
      @click="emit('update:modelValue', option.value)"
    >
      <Check v-if="option.value === modelValue" class="swatch-check" :size="14" :stroke-width="2.6" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { Check } from 'lucide-vue-next'
import { contrastInk } from '~/utils/contrastColor'

export type ColorPickerOption = {
  label: string
  value: string
  color?: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options?: ColorPickerOption[]
    label?: string
  }>(),
  {
    label: 'Цвет',
    options: () => [
      { label: 'Акцент', value: 'var(--accent)' },
      { label: 'Успех', value: 'var(--success)' },
      { label: 'Внимание', value: 'var(--warning)' },
      { label: 'Ошибка', value: 'var(--error)' },
      { label: 'Золото', value: 'var(--gold)' },
    ],
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

function optionColor(option: ColorPickerOption): string {
  return option.color || option.value
}

/**
 * Инк галочки зависит от CSS-переменных темы и акцента, а не от пропсов,
 * поэтому палитра пересчитывается по тику наблюдателя за <html>.
 */
const inkPalette = ref<Record<string, string>>({})
const themeTick = ref(0)
let themeObserver: MutationObserver | null = null

function refreshInkPalette() {
  inkPalette.value = Object.fromEntries(
    props.options.map((option) => {
      const color = optionColor(option)
      return [color, contrastInk(color)]
    })
  )
}

function swatchStyle(option: ColorPickerOption): Record<string, string> {
  const color = optionColor(option)
  return {
    '--swatch': color,
    '--swatch-ink': inkPalette.value[color] ?? contrastInk(color),
  }
}

watch([() => props.options, themeTick], refreshInkPalette, { immediate: true, deep: true })

onMounted(() => {
  if (typeof MutationObserver === 'undefined') return

  themeObserver = new MutationObserver(() => {
    themeTick.value += 1
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style'],
  })
})

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  themeObserver = null
})
</script>

<style scoped lang="scss">
.color-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  width: fit-content;
  max-width: 100%;
}

.swatch {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin: 0;
  padding: 0;
  border: none;
   border-radius: var(--radius-md);
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  color: var(--swatch-ink, var(--color-text-inverse));
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 3px;
  }

  &.active {
    box-shadow:
      0 0 0 2px var(--color-surface-1),
      0 0 0 4px var(--swatch);
  }
}

.swatch-check {
  filter: none;
}

@include mobile {
  .color-picker {
    width: 100%;
    gap: var(--space-2);
  }

  .swatch {
    width: var(--space-10);
    height: var(--space-10);
     border-radius: var(--radius-md);
  }
}
</style>
