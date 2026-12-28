<template>
  <div ref="rootEl" class="icon-picker" :class="{ 'is-in-flow': inFlow }" role="group" :aria-label="label"
    :aria-invalid="invalid || undefined" :aria-disabled="disabled || undefined"
    :data-invalid="invalid ? '' : undefined" :data-disabled="disabled ? '' : undefined"
    @keydown.esc="handleRootEsc">
    <div v-if="!alwaysOpen" class="icon-picker__quick">
      <div class="icons-grid">
        <button v-for="icon in previewIcons" :key="icon" type="button" class="icon-option"
        :class="{ active: modelValue === icon }" :aria-label="icon" :aria-pressed="modelValue === icon"
        :disabled="disabled" @click="emit('update:modelValue', icon)">
          <component :is="boardIconComponent(icon)" :size="20" :weight="boardIconWeight(modelValue === icon)" />
        </button>
      </div>
      <button ref="toggleEl" type="button" class="icons-toggle" :aria-expanded="open"
        :aria-label="inFlow ? (open ? 'Свернуть список иконок' : 'Все иконки') : undefined"
        :title="inFlow ? (open ? 'Свернуть список иконок' : 'Все иконки') : undefined"
        :aria-haspopup="inFlow ? undefined : 'dialog'" :aria-controls="open ? panelId : undefined"
        :disabled="disabled" @click="togglePanel">
        <LayoutGrid v-if="inFlow" :size="18" aria-hidden="true" />
        <template v-else>
          Ещё {{ hiddenCount }}
          <ChevronDown :size="15" :class="{ rotated: open }" aria-hidden="true" />
        </template>
      </button>
    </div>

    <Teleport to="body" :disabled="embedded">
      <Transition name="icon-pop" :css="!alwaysOpen">
        <div v-if="open || alwaysOpen" :id="panelId" ref="panelEl" class="icon-picker__popover"
          :class="{ 'is-in-flow': embedded }" :role="embedded ? 'region' : 'dialog'" aria-label="Все иконки"
          :style="embedded ? undefined : popoverStyle">
          <div ref="tabsEl" class="icon-picker__tabs" role="tablist" aria-label="Категории иконок" @keydown="handleTabKeydown" @wheel="onTabsWheel">
            <button v-for="group in BOARD_ICON_GROUPS" :key="group.id" type="button" class="icon-picker__tab" role="tab"
              :id="panelId + '-tab-' + group.id" :aria-controls="panelId + '-content'"
              :tabindex="activeGroupId === group.id ? 0 : -1"
              :aria-selected="activeGroupId === group.id" :class="{ active: activeGroupId === group.id }"
              @click="activeGroupId = group.id">
              {{ group.label }}
            </button>
          </div>
          <div :id="panelId + '-content'" class="icons-grid icons-grid--panel" role="tabpanel" :aria-labelledby="panelId + '-tab-' + activeGroup.id" @wheel.stop>
            <button v-for="icon in activeGroup.icons" :key="icon" type="button" class="icon-option"
              :class="{ active: modelValue === icon }" :aria-label="icon" :aria-pressed="modelValue === icon"
              :disabled="disabled" @click="selectIcon(icon)">
              <component :is="boardIconComponent(icon)" :size="20" :weight="boardIconWeight(modelValue === icon)" />
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js';
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import {
  BOARD_ICON_GROUPS,
  BOARD_ICON_NAMES,
  boardIconComponent,
  boardIconWeight,
} from '~/utils/boardIcons';

const props = withDefaults(defineProps<{
  modelValue: string
  label?: string
  disabled?: boolean
  invalid?: boolean
  previewLimit?: number
  inFlow?: boolean
  alwaysOpen?: boolean
}>(), {
  label: 'Иконка',
  disabled: false,
  invalid: false,
  previewLimit: 8,
  inFlow: false,
  alwaysOpen: false,
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const tabsEl = ref<HTMLElement | null>(null)
const toggleEl = ref<HTMLElement | null>(null)
const open = ref(false)
const embedded = computed(() => props.inFlow || props.alwaysOpen)
const panelId = useId()
const activeGroupId = ref(groupIdForIcon(props.modelValue))
const popoverStyle = ref<Record<string, string>>({
  top: '0px',
  left: '0px',
  width: '360px',
})

const activeGroup = computed(
  () => BOARD_ICON_GROUPS.find((group) => group.id === activeGroupId.value) ?? BOARD_ICON_GROUPS[0]
)

const previewIcons = computed(() => {
  const previewLimit = props.previewLimit
  const names = [...BOARD_ICON_NAMES]
  const selected = props.modelValue
  if (selected && !names.slice(0, previewLimit).includes(selected)) {
    return [selected, ...names.filter((name) => name !== selected)].slice(0, previewLimit)
  }
  return names.slice(0, previewLimit)
})

const hiddenCount = computed(() => Math.max(0, BOARD_ICON_NAMES.length - previewIcons.value.length))

watch(
  () => props.modelValue,
  (icon) => {
    const groupId = groupIdForIcon(icon)
    if (groupId) activeGroupId.value = groupId
  }
)

watch(open, (isOpen) => {
  if (!isOpen || embedded.value) return
  nextTick(() => {
    updatePopoverPosition()
    requestAnimationFrame(updatePopoverPosition)
  })
})

const MOBILE_MEDIA = '(pointer: coarse), (max-width: 767px)'

function updatePopoverPosition() {
  if (embedded.value || !rootEl.value || !open.value) return

  const viewportPadding = 12
  if (window.matchMedia(MOBILE_MEDIA).matches) {
    popoverStyle.value = {
      top: 'auto',
      left: `${viewportPadding}px`,
      right: `${viewportPadding}px`,
      bottom: `${Math.max(10, viewportPadding)}px`,
      width: 'auto',
      maxHeight: `${Math.min(420, window.innerHeight - viewportPadding * 2)}px`,
    }
    return
  }

  const rect = rootEl.value.getBoundingClientRect()
  const gap = 8
  const width = Math.min(392, window.innerWidth - viewportPadding * 2)
  const expectedHeight = panelEl.value?.offsetHeight || 320
  const availableBelow = window.innerHeight - rect.bottom - viewportPadding
  const availableAbove = rect.top - viewportPadding
  const openUp = availableBelow < expectedHeight && availableAbove > availableBelow
  const maxHeight = Math.max(
    240,
    Math.min(expectedHeight, openUp ? availableAbove - gap : availableBelow - gap)
  )

  let left = rect.left
  left = Math.min(left, window.innerWidth - width - viewportPadding)
  left = Math.max(viewportPadding, left)

  popoverStyle.value = {
    top: openUp
      ? `${Math.max(viewportPadding, rect.top - gap - maxHeight)}px`
      : `${Math.min(rect.bottom + gap, window.innerHeight - viewportPadding - maxHeight)}px`,
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${maxHeight}px`,
  }
}

function groupIdForIcon(icon: string) {
  return BOARD_ICON_GROUPS.find((group) => group.icons.some((groupIcon) => groupIcon === icon))?.id ?? BOARD_ICON_GROUPS[0].id
}

function togglePanel() {
  if (open.value) close()
  else openPanel()
}

function handleRootEsc(event: KeyboardEvent) {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}

function openPanel() {
  open.value = true
  nextTick(() => {
    updatePopoverPosition()
    requestAnimationFrame(updatePopoverPosition)
  })
}

function close() {
  open.value = false
  toggleEl.value?.focus()
}

function selectIcon(icon: string) {
  emit('update:modelValue', icon)
  if (!props.alwaysOpen) close()
}

function handleTabKeydown(event: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  const groups = BOARD_ICON_GROUPS
  const index = Math.max(0, groups.findIndex(group => group.id === activeGroupId.value))
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? groups.length - 1
    : (index + (event.key === 'ArrowRight' ? 1 : -1) + groups.length) % groups.length
  const group = groups[next]
  if (!group) return
  event.preventDefault()
  activeGroupId.value = group.id
  nextTick(() => {
    const tab = tabsEl.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]
    tab?.focus({ preventScroll: true })
    tab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

function onTabsWheel(event: WheelEvent) {
  const el = tabsEl.value
  if (!el) return
  if (el.scrollWidth <= el.clientWidth + 1) return
  if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
  el.scrollLeft += event.deltaY
  event.preventDefault()
  event.stopPropagation()
}

function handleClickOutside(event: MouseEvent) {
  if (!open.value || embedded.value) return
  const target = event.target as Node
  if (rootEl.value?.contains(target) || panelEl.value?.contains(target)) return
  open.value = false
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !open.value) return
  event.stopPropagation()
  close()
}

onMounted(() => {
  document.addEventListener('mousedown', handleClickOutside)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', updatePopoverPosition)
  window.addEventListener('scroll', updatePopoverPosition, true)
})

onUnmounted(() => {
  document.removeEventListener('mousedown', handleClickOutside)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', updatePopoverPosition)
  window.removeEventListener('scroll', updatePopoverPosition, true)
})
</script>

<style scoped lang="scss">
.icon-picker {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.icon-picker__quick {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.icon-picker.is-in-flow .icon-picker__quick {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;

  > .icons-grid {
    display: flex;
    flex-wrap: wrap;
    inline-size: auto;
  }

  > .icons-toggle {
    align-self: center;
    justify-content: center;
    inline-size: var(--touch-target);
    min-block-size: var(--touch-target);
    padding: 0;
    border: var(--ui-border);
    border-radius: var(--radius-xs);
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    white-space: nowrap;

    &:hover:not(:disabled),
    &[aria-expanded='true'] {
      background: var(--color-surface-2);
      color: var(--color-text-primary);
    }
  }
}

.icon-picker__popover {
  @include glass;
  @include nest-shell(var(--radius-lg), var(--space-2), var(--ui-border-width));
  position: fixed;
  z-index: var(--z-dropdown);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
  overflow: hidden;
  border: var(--ui-border);
  background: var(--glass-surface);
  box-shadow: var(--shadow-md);
}

.icon-picker__popover.is-in-flow {
  position: static;
  z-index: auto;
  @include nest-shell(var(--radius-xs), var(--space-2), var(--ui-border-width));
  background: var(--color-surface-1);
  box-shadow: none;
  backdrop-filter: none;

  .icons-grid--panel {
    overflow: visible;
  }
}

.icon-picker__tabs {
  @include nest-shell(var(--radius-md), var(--space-1), var(--ui-border-width));
  display: flex;
  flex-wrap: nowrap;
  flex: 0 0 auto;
  gap: var(--space-1);
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  border: var(--ui-border);
  background: var(--color-surface-1);
  @include hide-scrollbar;
  mask-image: linear-gradient(90deg, black 0%, black calc(100% - 28px), transparent 100%);
  -webkit-mask-image: linear-gradient(90deg, black 0%, black calc(100% - 28px), transparent 100%);

  &:hover,
  &:focus-within {
    mask-image: none;
    -webkit-mask-image: none;
  }
}

.icon-picker__tab {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  margin: 0;
  padding: var(--space-1) var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  line-height: var(--leading-tight);
  white-space: nowrap;

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &:focus-visible {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
    @include focus-ring(var(--focus-ring-shadow), null);
  }

  &.active {
    background: var(--color-accent);
    color: var(--color-accent-ink, var(--color-bg));

    &:focus-visible {
      outline: var(--focus-ring-width) solid currentColor;
      outline-offset: calc(-1 * var(--focus-ring-width));
    }
  }
}

@media (forced-colors: active) {
  .icon-picker__tab.active {
    outline: var(--focus-ring-width) solid CanvasText;
    outline-offset: calc(-1 * var(--focus-ring-width));
  }
}

.icons-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--touch-target), 1fr));
  align-items: center;
  justify-items: center;
  width: 100%;
  gap: var(--space-1);
}

.icons-grid--panel {
  flex: 1 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 0;
  @include hide-scrollbar;
}

.icons-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  align-self: flex-start;
  min-width: 0;
  min-height: var(--control-height-lg);
  padding: var(--space-1) var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-lg);
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;

  svg {
    flex: 0 0 auto;
    transition: transform var(--transition-standard);
  }

  .rotated {
    transform: rotate(180deg);
  }

  &:focus-visible {
    color: var(--color-text-primary);
    @include focus-ring(var(--focus-ring-shadow), null);
  }

  &:disabled {
    cursor: not-allowed;
  }
}

.icon-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  min-width: var(--touch-target);
  min-height: var(--touch-target);
  margin: 0;
  padding: 0;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover:not(:disabled) {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &:focus-visible {
    @include focus-ring(var(--focus-ring-shadow), null);
  }

  &:active {
    transform: scale(0.94);
  }

  &:disabled {
    cursor: not-allowed;
  }

  &.active {
    color: var(--color-accent-ink, var(--color-bg));
    background: var(--color-accent);
  }
}

.icon-option.active:focus-visible {
  box-shadow:
    0 0 0 var(--focus-ring-width) var(--color-surface-1),
    0 0 0 calc(var(--focus-ring-width) * 2) var(--focus-ring-color);
}

.icon-picker[data-invalid] .icons-grid {
  border-radius: var(--radius-md);
  box-shadow: inset 0 0 0 1px var(--color-error);
}

.icon-picker[data-invalid] .icon-option:focus-visible {
  @include focus-ring(var(--focus-ring-shadow-error), null);
}

.icon-picker[data-disabled] {
  opacity: 0.6;
}

@media (prefers-reduced-motion: reduce) {
  .icon-option {
    transition:
      color var(--transition-standard),
      background var(--transition-standard);

    &:active {
      transform: none;
    }
  }

  .icons-toggle svg {
    transition: none;
  }
}

@include mobile {
  .icons-grid {
    grid-template-columns: repeat(auto-fill, minmax(var(--touch-target), 1fr));
    gap: var(--space-2);
  }

  .icons-toggle {
    width: 100%;
    justify-content: center;
  }

  .icon-option {
    width: var(--space-10);
    height: var(--space-10);
  }
}
@include ui-surface-motion(icon-pop);
</style>
