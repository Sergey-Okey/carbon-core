<template>
  <div
    ref="root"
    class="color-picker"
    :style="columnsStyle"
    role="radiogroup"
    :aria-label="label"
    :aria-invalid="invalid || undefined"
    :aria-disabled="disabled || undefined"
    :data-invalid="invalid ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
  >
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
      :disabled="disabled"
      @click="emit('update:modelValue', option.value)"
    >
      <Check v-if="option.value === modelValue" class="swatch-check" :size="14" :stroke-width="2.6" />
    </button>
  </div>
</template>

<script setup lang="ts">
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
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
    disabled?: boolean
    invalid?: boolean
  }>(),
  {
    label: 'Цвет',
    disabled: false,
    invalid: false,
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


const inkPalette = ref<Record<string, string>>({})
const themeTick = ref(0)
let themeObserver: MutationObserver | null = null

const root = ref<HTMLElement | null>(null)
const columns = ref(0)
let layoutObserver: ResizeObserver | null = null

const columnsStyle = computed(() =>
  columns.value > 1 ? { '--picker-columns': String(columns.value) } : undefined
)

function measureColumns() {
  const el = root.value
  const count = props.options.length
  if (!el || !count) return
  const first = el.firstElementChild as HTMLElement | null
  const styles = getComputedStyle(el)
  const gap = Number.parseFloat(styles.columnGap || styles.gap || '0') || 0
  const size = first?.getBoundingClientRect().width ?? 0
  if (!size) return
  const perRow = Math.max(1, Math.floor((el.clientWidth + gap) / (size + gap)))
  const rows = Math.ceil(count / perRow)
  columns.value = Math.min(count, Math.ceil(count / rows))
}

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
  if (typeof MutationObserver !== 'undefined') {
    themeObserver = new MutationObserver(() => {
      themeTick.value += 1
    })
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })
  }

  measureColumns()
  if (typeof ResizeObserver !== 'undefined' && root.value) {
    layoutObserver = new ResizeObserver(measureColumns)
    layoutObserver.observe(root.value)
  }
})

watch(() => props.options.length, measureColumns, { flush: 'post' })

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  themeObserver = null
  layoutObserver?.disconnect()
  layoutObserver = null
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
  width: var(--space-9);
  height: var(--space-9);
  margin: 0;
  padding: 0;
  border: none;
  border-radius: var(--color-swatch-radius, var(--radius-md));
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent);
  color: var(--swatch-ink, var(--color-text-inverse));
  cursor: pointer;
  transition:
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--transition-standard),
    opacity var(--transition-standard);

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      transform: scale(1.06);
    }
  }

  &:active:not(:disabled) {
    transform: scale(0.98);
  }

  &:focus-visible {
    @include focus-ring(
      var(--focus-ring-shadow),
      inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent)
    );
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  &.active {
    box-shadow:
      0 0 0 var(--focus-ring-width) var(--color-surface-1),
      0 0 0 calc(var(--focus-ring-width) * 2) var(--swatch);
  }
}

.swatch.active:focus-visible {
  box-shadow:
    0 0 0 var(--focus-ring-width) var(--color-surface-1),
    0 0 0 calc(var(--focus-ring-width) * 2) var(--swatch),
    0 0 0 calc(var(--focus-ring-width) * 3) var(--focus-ring-color);
}

.color-picker[data-invalid] .swatch:focus-visible {
  @include focus-ring(
    var(--focus-ring-shadow-error),
    inset 0 0 0 1px color-mix(in srgb, var(--color-text-primary) 10%, transparent)
  );
}

.swatch-check {
  filter: none;
}

@media (prefers-reduced-motion: reduce) {
  .swatch {
    transition: box-shadow var(--transition-standard);

    &:hover:not(:disabled),
    &:active:not(:disabled) {
      transform: none;
    }
  }
}

@media (pointer: coarse), (max-width: 767px) {
  .color-picker {
    display: grid;
    grid-template-columns: repeat(var(--picker-columns, 1), minmax(0, 1fr));
    justify-items: center;
    width: 100%;
    gap: var(--space-2);
  }

  .swatch {
    width: var(--touch-target);
    height: var(--touch-target);
    border-radius: var(--color-swatch-radius, var(--radius-md));
  }
}
</style>
