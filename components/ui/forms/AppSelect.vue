<template>
  <div
    ref="rootRef"
    class="app-select"
    :class="[`size-${size}`, { open: isOpen, invalid }]"
    :data-disabled="disabled ? '' : undefined"
    :data-invalid="invalid ? '' : undefined"
    @keydown.down.prevent="moveHighlight(1)"
    @keydown.up.prevent="moveHighlight(-1)"
    @keydown.enter.prevent="selectHighlighted"
    @keydown.esc="handleRootEsc"
  >
    <button
      :id="id"
      type="button"
      class="select-trigger"
      :disabled="disabled"
      :aria-label="ariaLabel"
      :aria-expanded="isOpen"
      :aria-invalid="invalid || undefined"
      :data-invalid="invalid ? '' : undefined"
      aria-haspopup="listbox"
      @click="toggle"
    >
      <slot name="icon" />
      <span
        v-if="selectedOption?.color"
        class="option-dot"
        :style="{ '--option-color': selectedOption.color }"
      />
      <span class="select-value" :class="{ muted: !selectedOption }">
        {{ selectedOption?.label || placeholder }}
      </span>
      <ChevronDown :size="16" class="select-arrow" />
    </button>

    <Teleport to="body">
      <Transition name="select-pop">
        <div
          v-if="isOpen"
          ref="menuRef"
          class="select-menu"
          :class="menuPlacement"
          :style="menuStyle"
          role="listbox"
          tabindex="-1"
          @keydown.esc.stop="close"
        >
          <button
            v-for="(option, index) in options"
            :key="String(option.value)"
            type="button"
            class="select-option"
            :class="{
              selected: option.value === modelValue,
              highlighted: index === highlightedIndex,
            }"
            :style="{ '--option-color': option.color || 'var(--color-accent)' }"
            :disabled="option.disabled"
            role="option"
            :aria-selected="option.value === modelValue"
            @mouseenter="highlightedIndex = index"
            @click="selectOption(option)"
          >
            <span class="option-check" aria-hidden="true" />
            <span class="option-copy">
              <span v-if="option.color" class="option-dot" />
              <span class="option-label">{{ option.label }}</span>
            </span>
          </button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ChevronDown } from 'lucide-vue-next'
import type { AppSelectOption } from '~/types/ui.types'

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: AppSelectOption[]
    placeholder?: string
    disabled?: boolean
    invalid?: boolean
    id?: string
    ariaLabel?: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  {
    placeholder: 'Выберите',
    disabled: false,
    invalid: false,
    id: undefined,
    ariaLabel: undefined,
    size: 'md',
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const rootRef = ref<HTMLElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const highlightedIndex = ref(-1)
const menuPlacement = ref<'top' | 'bottom'>('bottom')
const menuStyle = ref<Record<string, string>>({})

const selectedOption = computed(() =>
  props.options.find((option) => option.value === props.modelValue)
)

function open() {
  if (props.disabled) return
  const selectedIndex = props.options.findIndex((option) => option.value === props.modelValue)
  highlightedIndex.value = selectedIndex === -1 ? firstEnabledIndex() : selectedIndex
  isOpen.value = true
  nextTick(updateMenuPosition)
}

function close() {
  isOpen.value = false
}

function handleRootEsc(event: KeyboardEvent) {
  if (!isOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

function toggle() {
  if (isOpen.value) close()
  else open()
}

function updateMenuPosition() {
  const root = rootRef.value
  if (!root || !isOpen.value) return

  const rect = root.getBoundingClientRect()
  const rootStyles = getComputedStyle(document.documentElement)
  const gap = Number.parseFloat(rootStyles.getPropertyValue('--space-2')) || 8
  const gapToken = 'var(--space-2)'
  const maxHeight = 320
  const modalBody = root.closest('.app-modal-body') as HTMLElement | null
  const modalOverlay = root.closest('.app-modal-overlay') as HTMLElement | null
  const bounds = modalBody?.getBoundingClientRect()
  const topBound = Math.max(0, bounds?.top ?? 0)
  const bottomBound = Math.min(window.innerHeight, bounds?.bottom ?? window.innerHeight)
  const availableBelow = Math.max(0, bottomBound - rect.bottom - gap)
  const availableAbove = Math.max(0, rect.top - topBound - gap)
  const openUp = availableBelow < 280 && availableAbove > availableBelow
  const menuHeight = Math.min(maxHeight, openUp ? availableAbove : availableBelow)
  const gutter = 8
  const leftBound = Math.max(gutter, bounds?.left ?? 0)
  const rightBound = Math.min(window.innerWidth - gutter, bounds?.right ?? window.innerWidth)
  const width = Math.min(Math.max(rect.width, 280), Math.max(0, rightBound - leftBound))
  const left = Math.min(Math.max(rect.left, leftBound), Math.max(leftBound, rightBound - width))
  const modalLayer = Number.parseInt(
    modalOverlay ? getComputedStyle(modalOverlay).zIndex : '',
    10
  )

  menuPlacement.value = openUp ? 'top' : 'bottom'
  menuStyle.value = {
    left: `${left}px`,
    top: openUp
      ? `calc(${rect.top}px - ${gapToken})`
      : `calc(${rect.bottom}px + ${gapToken})`,
    width: `${width}px`,
    maxHeight: `${menuHeight}px`,
    zIndex: modalOverlay
      ? String((Number.isFinite(modalLayer) ? modalLayer : 5000) + 1)
      : 'calc(var(--z-modal) - 1)',
  }
}

function firstEnabledIndex() {
  return props.options.findIndex((option) => !option.disabled)
}

function moveHighlight(direction: 1 | -1) {
  if (!isOpen.value) {
    open()
    return
  }

  if (!props.options.length) return

  let nextIndex = highlightedIndex.value
  for (let index = 0; index < props.options.length; index += 1) {
    nextIndex = (nextIndex + direction + props.options.length) % props.options.length
    if (!props.options[nextIndex].disabled) {
      highlightedIndex.value = nextIndex
      return
    }
  }
}

function selectHighlighted() {
  if (!isOpen.value) {
    open()
    return
  }

  const option = props.options[highlightedIndex.value]
  if (option) selectOption(option)
}

function selectOption(option: AppSelectOption) {
  if (option.disabled) return
  emit('update:modelValue', option.value)
  close()
}

function handleDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (rootRef.value?.contains(target) || menuRef.value?.contains(target)) return
  close()
}

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  window.addEventListener('resize', updateMenuPosition)
  window.addEventListener('scroll', updateMenuPosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  window.removeEventListener('resize', updateMenuPosition)
  window.removeEventListener('scroll', updateMenuPosition, true)
})
</script>

<style scoped lang="scss">
.app-select {
  position: relative;
  inline-size: 100%;

  &[data-disabled] {
    opacity: 0.6;
    pointer-events: none;
  }
}

.select-trigger {
  appearance: none;
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  overflow: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-xs);
  color: var(--color-text-primary);
  font: inherit;
  @include form-control(md);
  height: var(--control-height-md);
  padding-inline: var(--control-inset-md) calc(var(--space-8) + var(--space-1));
  text-align: start;
  cursor: pointer;
  transition:
    border-color var(--transition-standard),
    background var(--transition-standard),
    box-shadow var(--transition-standard);

  .app-select.size-sm & {
    @include form-control(sm);
    height: var(--control-height-sm);
    padding-inline: var(--control-inset-sm) var(--space-8);
  }

  .app-select.size-lg & {
    @include form-control(lg);
    height: var(--control-height-lg);
    padding-inline: var(--control-inset-lg) calc(var(--space-8) + var(--space-2));
  }

  .app-select.open & {
    border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    box-shadow: var(--shadow-sm);
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:disabled) {
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
    }
  }

  &:focus-visible {
    border-color: var(--color-accent);
    @include focus-ring;
  }

  // Ошибка держит приоритет над hover и раскрытым списком
  &[data-invalid] {
    border-color: var(--color-error);

    &:focus-visible {
      border-color: var(--color-error);
      @include focus-ring(var(--focus-ring-shadow-error));
    }
  }

  :deep(svg:not(.select-arrow)) {
    flex-shrink: 0;
    color: var(--color-text-secondary);
  }
}

.select-value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  &.muted {
    color: var(--color-text-muted);
  }
}

.option-dot {
  flex: 0 0 auto;
  width: 9px;
  height: 9px;
  border-radius: var(--radius-full);
  background: var(--option-color);
}

.select-arrow {
  position: absolute;
  inset-inline-end: var(--space-3);
  inset-block-start: 50%;
  color: var(--color-text-secondary);
  pointer-events: none;
  transform: translateY(-50%);
  transition: transform var(--transition-standard);

  .app-select.open & {
    transform: translateY(-50%) rotate(180deg);
  }
}

.select-menu {
  @include glass;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  overflow-y: auto;
  border: var(--ui-border);
  box-shadow: var(--shadow-md);

  &.top {
    transform: translateY(-100%);
  }
}

.select-option {
  @include nest-item;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  inline-size: 100%;
  min-width: 0;
  min-height: var(--touch-target);
  padding: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font: inherit;
  font-size: var(--text-sm);
  text-align: start;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  .option-copy {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }

  .option-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }

  &.highlighted,
  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &.selected {
    background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  }
}

.option-check {
  width: var(--control-glyph);
  height: var(--control-glyph);
  flex: 0 0 var(--control-glyph);
  border: var(--ui-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-1);

  .selected & {
    border-color: var(--color-accent);
    background: var(--color-accent);
    box-shadow: inset 0 0 0 2px var(--color-surface-1);
  }
}

@media (pointer: coarse) {
  .app-select.size-md .select-trigger {
    height: var(--touch-target);
    min-height: var(--touch-target);
  }
}

.select-pop-enter-active,
.select-pop-leave-active {
  transition: opacity var(--transition-standard);
}

.select-pop-enter-from,
.select-pop-leave-to {
  opacity: 0;
}
</style>
