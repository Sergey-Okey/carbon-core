<template>
  <div ref="rootEl" class="icon-picker">
    <div class="icons-grid">
      <button
        v-for="icon in previewIcons"
        :key="icon"
        type="button"
        class="icon-option"
        :class="{ active: modelValue === icon }"
        :aria-label="icon"
        @click="emit('update:modelValue', icon)"
      >
        <component
          :is="boardIconComponent(icon)"
          :size="20"
          :stroke-width="boardIconWeight(modelValue === icon)"
        />
      </button>
    </div>
    <button
      type="button"
      class="icons-toggle"
      :aria-expanded="open"
      aria-haspopup="dialog"
      @click="togglePanel"
    >
      Ещё {{ hiddenCount }}
      <ChevronDown :size="15" :class="{ rotated: open }" />
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="panelEl"
        class="icon-picker__popover"
        role="dialog"
        aria-label="Все иконки"
        :style="popoverStyle"
      >
        <div
          ref="tabsEl"
          class="icon-picker__tabs"
          role="tablist"
          aria-label="Категории иконок"
        >
          <button
            v-for="group in BOARD_ICON_GROUPS"
            :key="group.id"
            type="button"
            class="icon-picker__tab"
            role="tab"
            :aria-selected="activeGroupId === group.id"
            :class="{ active: activeGroupId === group.id }"
            @click="activeGroupId = group.id"
          >
            {{ group.label }}
          </button>
        </div>
        <div
          class="icons-grid icons-grid--panel"
          role="tabpanel"
          :aria-label="activeGroup.label"
          @wheel.stop
        >
          <button
            v-for="icon in activeGroup.icons"
            :key="icon"
            type="button"
            class="icon-option"
            :class="{ active: modelValue === icon }"
            :aria-label="icon"
            @click="selectIcon(icon)"
          >
            <component
              :is="boardIconComponent(icon)"
              :size="20"
              :stroke-width="boardIconWeight(modelValue === icon)"
            />
          </button>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { defineEmits, defineProps, } from 'vue';
import {
    BOARD_ICON_GROUPS,
    BOARD_ICON_NAMES,
    boardIconComponent,
    boardIconWeight,
} from '~/utils/boardIcons';
import { ChevronDown } from '~/utils/icons';

const props = defineProps<{
  modelValue: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const tabsEl = ref<HTMLElement | null>(null)
const open = ref(false)
const previewLimit = 8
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
  if (!isOpen) {
    tabsEl.value?.removeEventListener('wheel', onTabsWheel)
    return
  }
  nextTick(() => {
    updatePopoverPosition()
    requestAnimationFrame(updatePopoverPosition)
    tabsEl.value?.addEventListener('wheel', onTabsWheel, { passive: false })
  })
})

function groupIdForIcon(icon: string) {
  return BOARD_ICON_GROUPS.find((group) => group.icons.includes(icon))?.id ?? BOARD_ICON_GROUPS[0].id
}

function togglePanel() {
  open.value = !open.value
}

function selectIcon(icon: string) {
  emit('update:modelValue', icon)
  open.value = false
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

function updatePopoverPosition() {
  if (!rootEl.value || !open.value) return

  const viewportPadding = 12
  const isMobilePopover = window.matchMedia('(pointer: coarse), (max-width: 767px)').matches

  if (isMobilePopover) {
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
  const maxHeight = Math.max(240, Math.min(expectedHeight, openUp ? availableAbove - gap : availableBelow - gap))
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

function handleClickOutside(event: MouseEvent) {
  const target = event.target as Node
  if (rootEl.value?.contains(target) || panelEl.value?.contains(target)) return
  open.value = false
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') open.value = false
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
  tabsEl.value?.removeEventListener('wheel', onTabsWheel)
})
</script>

<style scoped lang="scss">
.icon-picker {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.icon-picker__popover {
  @include glass;
  @include nest-shell(var(--radius-lg), var(--space-2));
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

.icon-picker__tabs {
  @include nest-shell(var(--radius-md), var(--space-1));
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
  mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 28px), transparent 100%);
  -webkit-mask-image: linear-gradient(90deg, #000 0%, #000 calc(100% - 28px), transparent 100%);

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

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &.active {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 16%, transparent);
  }
}

.icons-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--control-icon-size), 1fr));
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
  padding-right: 2px;
  @include hide-scrollbar;
}

.icons-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  align-self: flex-start;
  min-width: 0;
  padding: var(--space-1) var(--space-2);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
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
}

.icon-option {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  margin: 0;
  padding: 0;
  color: var(--color-text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius-full);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }

  &:active {
    transform: scale(0.94);
  }

  &.active {
    color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }
}

@include mobile {
  .icons-grid {
    grid-template-columns: repeat(auto-fill, minmax(var(--space-10), 1fr));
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
</style>
