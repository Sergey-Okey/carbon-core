<template>
  <div
    class="app-search-root"
    :class="[`variant-${variant}`, `size-${size}`, { open: isPanelOpen }]"
    :data-invalid="invalid ? '' : undefined"
  >
    <div
      class="app-search"
      :class="[{ focused: isFocused, filled: hasValue, invalid }]"
      @mousedown="focusFieldFromShell"
    >
      <span class="icon leading" aria-hidden="true">
        <SearchIcon :size="iconSize" :stroke-width="2.2" />
      </span>

      <input
        ref="inputRef"
        class="field"
        type="search"
        role="combobox"
        :value="modelValue"
        :placeholder="placeholder"
        :disabled="disabled"
        :aria-label="ariaLabel"
        :aria-expanded="isPanelOpen"
        :aria-controls="listboxId"
        :aria-activedescendant="activeOptionId"
        :aria-invalid="invalid || undefined"
        :data-disabled="disabled ? '' : undefined"
        autocomplete="off"
        spellcheck="false"
        @input="onInput"
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      />

      <span v-if="hasValue && results" class="counter" aria-live="polite">
        {{ counterLabel }}
      </span>

      <button
        v-if="hasValue && clearable && !disabled"
        type="button"
        class="clear"
        aria-label="Очистить поиск"
        @mousedown.prevent
        @click="clear"
      >
        <X :size="iconSize - 2" :stroke-width="2.4" />
      </button>
    </div>

    <div
      v-if="isPanelOpen"
      :id="listboxId"
      class="app-search-panel"
      role="listbox"
      :aria-label="ariaLabel"
    >
      <button
        v-for="result in results"
        :id="optionId(result.id)"
        :key="result.id"
        type="button"
        class="result"
        role="option"
        :aria-selected="result.id === activeId"
        :class="{ active: result.id === activeId }"
        @mousedown.prevent
        @click="selectResult(result.id)"
      >
        <span class="result-label">
          <template v-for="(part, index) in highlightParts(result.label)" :key="`${result.id}-${index}`">
            <mark v-if="part.match">{{ part.text }}</mark>
            <span v-else>{{ part.text }}</span>
          </template>
        </span>
        <span v-if="result.kind" class="result-kind">{{ result.kind }}</span>
      </button>

      <EmptyState
        v-if="!results.length"
        class="app-search-empty"
        size="sm"
        title="Ничего не найдено"
        description="Попробуйте другое слово или проверьте раскладку."
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import SearchIcon from 'lucide-vue-next/dist/esm/icons/search.js'
import X from 'lucide-vue-next/dist/esm/icons/x.js'

export type AppSearchResult = {
  id: string
  label: string
  kind?: string
}

type HighlightPart = {
  text: string
  match: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    ariaLabel?: string
    disabled?: boolean
    invalid?: boolean
    clearable?: boolean
    size?: 'sm' | 'md'
    
    variant?: 'default' | 'compact'
    results?: AppSearchResult[]
    activeId?: string | null
  }>(),
  {
    modelValue: '',
    placeholder: 'Поиск',
    ariaLabel: 'Поиск',
    disabled: false,
    invalid: false,
    clearable: true,
    size: 'md',
    variant: 'default',
    results: undefined,
    activeId: null,
  }
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'update:activeId', value: string | null): void
  (e: 'enter'): void
  (e: 'clear'): void
  (e: 'select', id: string): void
}>()

const inputRef = ref<HTMLInputElement | null>(null)
const isFocused = ref(false)
const listboxId = `app-search-${Math.random().toString(36).slice(2, 9)}`

const hasValue = computed(() => props.modelValue.trim().length > 0)
const hasResultsProp = computed(() => Array.isArray(props.results))
const results = computed(() => props.results ?? [])
const iconSize = computed(() => (props.size === 'sm' || props.variant === 'compact' ? 16 : 18))
const isPanelOpen = computed(
  () => hasResultsProp.value && isFocused.value && hasValue.value && !props.disabled
)

const activeId = computed(() => props.activeId ?? null)
const activeOptionId = computed(() =>
  activeId.value ? optionId(activeId.value) : undefined
)

const activeIndex = computed(() =>
  activeId.value ? results.value.findIndex((item) => item.id === activeId.value) : -1
)

const counterLabel = computed(() => {
  if (!results.value.length) return '0'
  const index = activeIndex.value >= 0 ? activeIndex.value + 1 : 1
  return `${index}/${results.value.length}`
})

watch(
  () => [props.modelValue, results.value.map((item) => item.id).join('|')] as const,
  () => {
    if (!hasResultsProp.value || !hasValue.value) {
      if (activeId.value) emit('update:activeId', null)
      return
    }
    if (!results.value.length) {
      emit('update:activeId', null)
      return
    }
    const stillActive = results.value.some((item) => item.id === activeId.value)
    if (!stillActive) emit('update:activeId', results.value[0].id)
  }
)

function optionId(id: string) {
  return `${listboxId}-option-${id}`
}

function highlightParts(label: string): HighlightPart[] {
  const query = props.modelValue.trim()
  if (!query) return [{ text: label, match: false }]

  const lowerLabel = label.toLowerCase()
  const lowerQuery = query.toLowerCase()
  const parts: HighlightPart[] = []
  let cursor = 0

  while (cursor < label.length) {
    const index = lowerLabel.indexOf(lowerQuery, cursor)
    if (index === -1) {
      parts.push({ text: label.slice(cursor), match: false })
      break
    }
    if (index > cursor) {
      parts.push({ text: label.slice(cursor, index), match: false })
    }
    parts.push({ text: label.slice(index, index + query.length), match: true })
    cursor = index + query.length
  }

  return parts.length ? parts : [{ text: label, match: false }]
}

function onInput(event: Event) {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

function onFocus() {
  isFocused.value = true
}

function onBlur() {
  window.setTimeout(() => {
    isFocused.value = false
  }, 120)
}

function clear() {
  emit('update:modelValue', '')
  emit('update:activeId', null)
  emit('clear')
  inputRef.value?.focus()
}


function focusFieldFromShell(event: MouseEvent) {
  if (props.disabled) return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, input')) return
  event.preventDefault()
  inputRef.value?.focus()
}

function selectResult(id: string) {
  emit('update:activeId', id)
  emit('select', id)
  inputRef.value?.focus()
}

function moveActive(delta: number) {
  if (!results.value.length) return
  const current = activeIndex.value >= 0 ? activeIndex.value : 0
  const next = (current + delta + results.value.length) % results.value.length
  emit('update:activeId', results.value[next].id)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    if (!isPanelOpen.value) return
    event.preventDefault()
    moveActive(1)
    return
  }
  if (event.key === 'ArrowUp') {
    if (!isPanelOpen.value) return
    event.preventDefault()
    moveActive(-1)
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    if (isPanelOpen.value && activeId.value) {
      emit('select', activeId.value)
      return
    }
    emit('enter')
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    if (hasValue.value) {
      clear()
      return
    }
    inputRef.value?.blur()
  }
}

defineExpose({
  focus: () => inputRef.value?.focus(),
  blur: () => inputRef.value?.blur(),
})
</script>

<style scoped lang="scss">
.app-search-root {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: stretch;
  min-width: 0;
  inline-size: 100%;

  &.variant-compact {
    inline-size: auto;
  }
}

.app-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  inline-size: 100%;
  padding-inline: var(--control-inset-md);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  color: var(--color-text-muted);
  box-shadow: var(--shadow-xs);
  transition:
    background var(--transition-standard),
    border-color var(--transition-standard),
    box-shadow var(--transition-standard),
    color var(--transition-standard);

  .app-search-root.size-md:not(.variant-compact) & {
    min-height: var(--control-height-md);
  }

  .app-search-root.size-sm:not(.variant-compact) & {
    min-height: var(--control-height-sm);
    padding-inline: var(--control-inset-sm);
    gap: var(--space-1);
  }

  .variant-compact & {
    box-sizing: border-box;
    inline-size: auto;
    min-height: var(--compact-search-control-size, var(--control-icon-size));
    height: var(--compact-search-control-size, var(--control-icon-size));
    padding-inline: var(--compact-search-inset, var(--space-2)) var(--space-1);
    gap: var(--compact-search-gap, var(--space-1));
    border-radius: var(--radius-full);
    background: color-mix(in srgb, var(--color-bg, var(--bg)) 35%, transparent);
    box-shadow: none;
    border-color: transparent;

    .field {
      width: var(--compact-search-field-size, 132px);
      block-size: auto;
      font-size: var(--text-sm);
      line-height: var(--leading-normal);

      &::placeholder {
        color: var(--color-text-secondary);
      }
    }
  }

  @media (hover: hover) and (pointer: fine) {
    &:hover:not(:has([data-disabled])) {
      border-color: color-mix(in srgb, var(--color-accent) 45%, var(--ui-border-color));
      color: var(--color-text-primary);
    }

    .variant-compact &:hover:not(:has([data-disabled])) {
      border-color: transparent;
      background: color-mix(in srgb, var(--accent) 8%, transparent);
    }
  }

  &.focused {
    color: var(--color-text-primary);
    border-color: var(--color-accent);
    background: var(--color-surface-2);
    @include focus-ring;
  }

  .variant-compact &.focused {
    border-color: transparent;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    box-shadow: none;
    outline: none;
  }

  &.invalid {
    border-color: var(--color-error);

    &.focused {
      border-color: var(--color-error);
      @include focus-ring(var(--focus-ring-shadow-error));
    }
  }

  .icon {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    color: inherit;
    pointer-events: none;
  }

  .variant-compact & .leading :deep(svg) {
    inline-size: var(--compact-search-glyph-size, var(--space-4));
    block-size: var(--compact-search-glyph-size, var(--space-4));
  }

  .field {
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--color-text-primary);
    font: inherit;
    font-family: var(--font-sans);
    font-size: var(--text-sm);
    line-height: var(--leading-tight);
    appearance: none;
    -webkit-appearance: none;

    @include mobile {
      font-size: var(--text-md);
    }

    &::placeholder {
      color: var(--color-text-muted);
      opacity: 1;
    }

    &::-webkit-search-decoration,
    &::-webkit-search-cancel-button,
    &::-webkit-search-results-button,
    &::-webkit-search-results-decoration {
      appearance: none;
      display: none;
    }

    &:disabled {
      cursor: not-allowed;
    }
  }

  .counter {
    flex: 0 0 auto;
    color: var(--color-text-muted);
    font-size: var(--text-2xs);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-none);
  }

  .clear {
    position: relative;
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border: none;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-muted);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);

    &::after {
      content: '';
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      width: var(--space-6);
      height: var(--space-6);
      transform: translate(-50%, -50%);
    }

    &:hover {
      color: var(--color-text-primary);
      background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    }

    &:focus-visible {
      outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
      outline-offset: 1px;
    }
  }

  &:has([data-disabled]) {
    opacity: 0.6;
    cursor: not-allowed;
    box-shadow: none;
  }
}

.app-search-panel {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 40;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  max-height: 220px;
  padding: var(--space-1);
  overflow-y: auto;
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-1);
  box-shadow: var(--shadow-md, var(--shadow-sm));

  .variant-default & {
    top: calc(100% + var(--popover-gap));
  }

  .variant-compact & {
    right: auto;
    bottom: calc(100% + var(--popover-gap));
    width: max(220px, 100%);
  }
}

.result {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-2);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  text-align: left;
  cursor: pointer;
  transition: background var(--transition-standard);

  &:hover,
  &.active {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }

  &:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 40%, transparent);
    outline-offset: 1px;
  }
}

.result-label {
  min-width: 0;
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
  overflow-wrap: break-word;

  mark {
    padding: 0;
     border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--color-accent) 28%, transparent);
    color: inherit;
    font-weight: var(--weight-bold);
  }
}

.result-kind {
  flex: 0 0 auto;
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-semibold);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.app-search-empty {
  margin: 0;
  border: none;
  background: transparent;
  box-shadow: none;
}

.app-search-empty :deep(.empty-state__description) {
  max-width: 100%;
  font-size: var(--text-xs);
}

@media (pointer: coarse), (max-width: 767px) {
  .app-search-root.size-md .app-search {
    min-height: var(--touch-target);
  }

  .clear::after {
    width: var(--touch-target);
    height: var(--touch-target);
  }

  .variant-compact .app-search {
    min-height: var(--space-11);
    height: var(--touch-target);

    .field {
      width: 96px;
      font-size: var(--text-md);
    }
  }
}
</style>
