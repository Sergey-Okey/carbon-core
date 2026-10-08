<template>
  <Panel position="bottom-center">
    <div class="board-controls-shell">
      <div class="board-controls-surface">
        <div class="board-controls">
          <AppSearch class="board-search" :model-value="searchQuery" :results="searchResults"
            :active-id="searchActiveId" variant="compact" size="sm" placeholder="Поиск" aria-label="Поиск на доске"
            @update:model-value="emit('update:searchQuery', $event)"
            @update:active-id="emit('update:searchActiveId', $event)" @select="emit('select-search', $event)"
            @enter="emit('search-next')" @clear="onClear" />
          <div class="divider" />

          <button type="button" data-tooltip="Сбросить вид" data-tooltip-position="top" aria-label="Сбросить вид"
            @click="emit('fit-view')">
            <Maximize :size="18" />
          </button>

          <div ref="layoutAnchorRef" class="layout-dropdown-anchor">
            <button type="button" :data-tooltip="layoutTooltip || 'Выровнять доску'" data-tooltip-position="top"
              :aria-label="layoutTooltip || 'Выровнять доску'" aria-haspopup="menu" :aria-expanded="layoutDropdownOpen"
              :aria-controls="layoutMenuId" :class="{ active: layoutDropdownOpen }" @click="toggleLayoutDropdown">
              <component :is="activeLayoutIcon" :size="18" />
            </button>

            <Transition name="layout-dropdown">
              <div v-if="layoutDropdownOpen" :id="layoutMenuId" ref="layoutMenuRef" class="layout-dropdown" role="menu"
                aria-label="Варианты выравнивания" @keydown.esc.stop.prevent="closeLayoutDropdown(true)">
                <button v-for="(variant, index) in layoutVariants" :key="index" type="button"
                  class="layout-dropdown__item" :class="{ selected: activeLayoutVariant === index }"
                  role="menuitemradio" :aria-checked="activeLayoutVariant === index" @click="selectLayout(index)">
                  <span class="layout-dropdown__icon">
                    <component :is="variant.icon" :size="18" />
                  </span>
                  <span class="layout-dropdown__label">{{ variant.label }}</span>
                  <Check v-if="activeLayoutVariant === index" :size="16" class="layout-dropdown__check" />
                </button>
              </div>
            </Transition>
          </div>

          <div class="divider" />

          <button type="button" :data-tooltip="branchTooltip" data-tooltip-position="top" :aria-label="branchTooltip"
            data-tour="board-add-branch" :disabled="!canAddBranch" @click="emit('add-branch')">
            <Plus :size="18" />
          </button>
          <button type="button" :data-tooltip="milestoneTooltip" data-tooltip-position="top"
            :aria-label="milestoneTooltip" data-tour="board-add-milestone" :disabled="!canAddMilestone"
            @click="emit('place-milestone')">
            <PlusCircle :size="18" />
          </button>

          <div ref="overflowAnchorRef" class="overflow-anchor">
            <div class="overflow-wrapper">
              <Transition name="board-controls-overflow">
                <div v-if="overflowOpen" ref="overflowMenuRef" class="board-controls__overflow" role="menu"
                  aria-label="Дополнительные действия" @keydown.esc.stop.prevent="closeOverflow(true)">
                  <div class="overflow-divider" />

                  <button v-if="hasSelection" type="button" :data-tooltip="deleteTooltip" data-tooltip-position="top"
                    :disabled="!hasSelection" :aria-label="deleteTooltip" class="delete-btn"
                    @click="emit('delete-selected')">
                    <Unlink2 v-if="selectionType === 'edge'" :size="18" />
                    <Trash2 v-else :size="18" />
                  </button>

                  <button type="button" data-tooltip="Копировать (Ctrl+C)" data-tooltip-position="top"
                    :disabled="!hasSelection" aria-label="Копировать" @click="emit('copy')">
                    <Copy :size="18" />
                  </button>

                  <button type="button" data-tooltip="Вставить (Ctrl+V)" data-tooltip-position="top"
                    :disabled="!hasClipboard" aria-label="Вставить" @click="emit('paste')">
                    <ClipboardPaste :size="18" />
                  </button>

                  <button type="button" data-tooltip="Отменить (Ctrl+Z)" data-tooltip-position="top"
                    :disabled="!canUndo" aria-label="Отменить" @click="emit('undo')">
                    <RotateCcw :size="18" />
                  </button>

                  <button type="button" data-tooltip="Повторить (Ctrl+Y)" data-tooltip-position="top"
                    :disabled="!canRedo" aria-label="Повторить" @click="emit('redo')">
                    <RotateCw :size="18" />
                  </button>

                  <button type="button" data-tooltip="Экспорт в PNG" data-tooltip-position="top"
                    aria-label="Экспорт в PNG" @click="emit('export-png')">
                    <ImageDown :size="18" />
                  </button>
                </div>
              </Transition>
            </div>

            <button ref="overflowToggleRef" type="button" class="overflow-toggle" aria-haspopup="menu"
              :aria-expanded="overflowOpen" :aria-controls="overflowMenuId"
              :aria-label="overflowOpen ? 'Скрыть доп. действия' : 'Показать доп. действия'"
              :data-tooltip="overflowOpen ? 'Скрыть доп. действия' : 'Показать доп. действия'"
              data-tooltip-position="top" @click="toggleOverflow">
              <ChevronDown :size="16" :class="{ rotated: overflowOpen }" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Copy,
  GitBranch,
  GitMerge,
  ImageDown,
  Layers,
  LayoutGrid,
  Maximize,
  Minus,
  Plus,
  PlusCircle,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlink2,
} from 'lucide-vue-next';
import { computed, defineEmits, defineProps, nextTick, onBeforeUnmount, ref, watch, withDefaults } from 'vue';
import type { AppSearchResult } from '~/components/ui/forms/AppSearch.vue';

const props = withDefaults(
  defineProps<{
    canAddBranch?: boolean
    canAddMilestone?: boolean
    hasSelection?: boolean
    selectionType?: 'branch' | 'milestone' | 'edge' | 'none'
    searchQuery?: string
    searchResults?: AppSearchResult[]
    searchActiveId?: string | null
    layoutTooltip?: string
    activeLayoutVariant?: number
    hasClipboard?: boolean
    canUndo?: boolean
    canRedo?: boolean
  }>(),
  {
    canAddBranch: false,
    canAddMilestone: false,
    hasSelection: false,
    selectionType: 'none',
    searchQuery: '',
    searchResults: () => [],
    searchActiveId: null,
    layoutTooltip: '',
    activeLayoutVariant: 0,
    hasClipboard: false,
    canUndo: false,
    canRedo: false,
  }
)

const emit = defineEmits<{
  (e: 'fit-view'): void
  (e: 'align-layout', index: number): void
  (e: 'add-branch'): void
  (e: 'add-milestone'): void
  (e: 'place-milestone'): void
  (e: 'delete-selected'): void
  (e: 'copy'): void
  (e: 'paste'): void
  (e: 'undo'): void
  (e: 'redo'): void
  (e: 'export-png'): void
  (e: 'update:searchQuery', value: string): void
  (e: 'update:searchActiveId', value: string | null): void
  (e: 'select-search', value: AppSearchResult): void
  (e: 'search-next'): void
}>()

const searchQuery = computed(() => props.searchQuery)
const searchResults = computed(() => props.searchResults)
const searchActiveId = computed(() => props.searchActiveId)

const overflowMenuId = `board-overflow-menu-${Math.random().toString(36).slice(2, 8)}`
const layoutMenuId = `board-layout-menu-${Math.random().toString(36).slice(2, 8)}`

const overflowOpen = ref(false)
const layoutDropdownOpen = ref(false)

const overflowAnchorRef = ref<HTMLElement | null>(null)
const overflowMenuRef = ref<HTMLElement | null>(null)
const overflowToggleRef = ref<HTMLButtonElement | null>(null)

const layoutAnchorRef = ref<HTMLElement | null>(null)
const layoutMenuRef = ref<HTMLElement | null>(null)
const layoutTriggerRef = ref<HTMLButtonElement | null>(null)

const layoutVariants = [
  { icon: LayoutGrid, label: 'Сетка слева направо' },
  { icon: GitBranch, label: 'Дерево сверху вниз' },
  { icon: Minus, label: 'Компактная строка' },
  { icon: Layers, label: 'Воздушные ступеньки' },
  { icon: GitMerge, label: 'Иерархическая сетка' },
] as const

const activeLayoutVariant = computed(() => {
  const val = props.activeLayoutVariant ?? 0
  return val >= 0 && val < layoutVariants.length ? val : 0
})

const activeLayoutIcon = computed(() => layoutVariants[activeLayoutVariant.value].icon)

const milestoneTooltip = computed(() =>
  props.canAddMilestone ? 'Добавить этап' : 'Нельзя добавить этап'
)
const branchTooltip = computed(() =>
  props.canAddBranch ? 'Добавить ветку' : 'Действие недоступно'
)
const deleteTooltip = computed(() =>
  props.selectionType === 'edge' ? 'Разорвать связь' : 'Удалить выбранное'
)

function onClear() {
  emit('update:searchQuery', '')
  emit('update:searchActiveId', null)
}

function toggleLayoutDropdown() {
  layoutDropdownOpen.value = !layoutDropdownOpen.value
}

function closeLayoutDropdown(returnFocus = false) {
  layoutDropdownOpen.value = false
  if (returnFocus) {
    nextTick(() => layoutTriggerRef.value?.focus())
  }
}

function selectLayout(index: number) {
  emit('align-layout', index)
  closeLayoutDropdown(true)
}

function toggleOverflow() {
  overflowOpen.value = !overflowOpen.value
}

function closeOverflow(returnFocus = false) {
  overflowOpen.value = false
  if (returnFocus) {
    nextTick(() => overflowToggleRef.value?.focus())
  }
}

// Взаимное закрытие: открытие одного закрывает другое
watch(layoutDropdownOpen, (open) => {
  if (open) overflowOpen.value = false
})
watch(overflowOpen, (open) => {
  if (open) layoutDropdownOpen.value = false
})

// Клик вне / Escape
function onDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node | null
  if (!target) return

  if (layoutDropdownOpen.value) {
    const inAnchor = layoutAnchorRef.value?.contains(target)
    const inMenu = layoutMenuRef.value?.contains(target)
    if (!inAnchor && !inMenu) closeLayoutDropdown(false)
  }

  if (overflowOpen.value) {
    const inAnchor = overflowAnchorRef.value?.contains(target)
    const inMenu = overflowMenuRef.value?.contains(target)
    if (!inAnchor && !inMenu) closeOverflow(false)
  }
}

function onDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (layoutDropdownOpen.value) {
      event.stopPropagation()
      closeLayoutDropdown(true)
      return
    }
    if (overflowOpen.value) {
      event.stopPropagation()
      closeOverflow(true)
    }
  }
}

watch(
  [layoutDropdownOpen, overflowOpen],
  ([layoutOpen, overflowMenuOpen]) => {
    const anyOpen = layoutOpen || overflowMenuOpen
    if (anyOpen) {
      document.addEventListener('pointerdown', onDocumentPointerDown, true)
      document.addEventListener('keydown', onDocumentKeydown, true)
    } else {
      document.removeEventListener('pointerdown', onDocumentPointerDown, true)
      document.removeEventListener('keydown', onDocumentKeydown, true)
    }
  },
  { immediate: false }
)

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
  document.removeEventListener('keydown', onDocumentKeydown, true)
})
</script>

<style scoped lang="scss">
:global(.vue-flow__panel.bottom.center:has(.board-controls-shell)) {
  overflow: visible;
  pointer-events: none;
  z-index: 10;
}

.board-controls-shell {
  position: relative;
  pointer-events: auto;
  transform: translateY(-16px);
}

.board-controls-surface {
  @include glass;
  @include nest-shell(var(--radius-full), var(--space-1));
  overflow: visible;
  background: var(--board-toolbar-surface);
}

.board-controls {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  pointer-events: auto;
  overflow: visible;

  .board-search {
    flex: 0 0 auto;
    z-index: 2;
  }

  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--control-icon-size);
    height: var(--control-icon-size);
    padding: 0;
    @include nest-item;
    color: var(--text);
    background: transparent;
    border: none;
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard),
      opacity var(--transition-standard);

    &:hover {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
    }

    &:active {
      background: color-mix(in srgb, var(--accent) 12%, transparent);
    }

    &:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }

    &.active {
      color: var(--accent);
    }
  }

  @include mobile {
    button {
      width: var(--touch-target);
      height: var(--touch-target);
    }
  }

  .delete-btn {
    color: var(--error);

    &:hover {
      background: color-mix(in srgb, var(--error) 12%, transparent);
      color: var(--error);
      transform: none;
    }
  }

  .divider {
    width: 1px;
    height: 20px;
    margin: 0 var(--space-1);
    background: var(--ui-border-color);
  }
}

.layout-dropdown-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
}

/* Панель раскрывается ВВЕРХ от кнопки */
.layout-dropdown {
  position: absolute;
  bottom: 100%;
  right: 0;
  margin-bottom: var(--space-2);
  @include glass;
  @include nest-shell(var(--radius-md), var(--space-1));
  background: var(--board-toolbar-surface);
  min-width: 200px;
  max-width: min(280px, calc(100vw - 24px));
  z-index: 20;
  box-shadow: var(--shadow-lg);
  transform-origin: bottom right;
  display: flex;
  flex-direction: column;
  padding: var(--space-1);
  gap: 2px;

  &__item {
    @include nest-item;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    padding: var(--space-2) var(--space-3);
    border: none;
    background: transparent;
    color: var(--color-text-primary);
    cursor: pointer;
    font-size: var(--text-sm);
    text-align: left;
    transition:
      background var(--transition-fast),
      color var(--transition-fast);

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--accent) 8%, transparent);
    }

    &.selected {
      color: var(--accent);
    }
  }

  &__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
  }

  &__label {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__check {
    flex-shrink: 0;
    color: var(--accent);
  }
}

.overflow-anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.overflow-wrapper {
  position: relative;
  display: inline-flex;
  align-items: center;
}

/* Доп. меню раскрывается вниз, растёт влево */
.board-controls__overflow {
  position: absolute;
  top: 100%;
  right: calc(var(--control-icon-size) + var(--space-1));
  margin-top: var(--space-1);
  padding: var(--space-1);
  @include glass;
  @include nest-shell(var(--radius-md), var(--space-1));
  background: var(--board-toolbar-surface);
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-1);
  min-width: 220px;
  max-width: calc(100vw - 24px);
  z-index: 20;
  box-shadow: var(--shadow-lg);
  transform-origin: top right;
}

.overflow-divider {
  width: 1px;
  height: 20px;
  margin-right: var(--space-1);
  background: var(--ui-border-color);
}

.overflow-toggle {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  padding: 0;
  @include nest-item;
  color: var(--text);
  background: transparent;
  border: none;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard);

  &:hover {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  svg {
    transition: transform var(--transition-standard);
  }

  .rotated {
    transform: rotate(180deg);
  }
}

/* Layout dropdown (панель сверху, растёт вверх) */
.layout-dropdown-enter-active,
.layout-dropdown-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.layout-dropdown-enter-from,
.layout-dropdown-leave-to {
  opacity: 0;
  /* +Y — приезжает снизу вверх */
  transform: translateY(6px) scale(0.98);
}

/* Overflow dropdown (панель снизу, растёт влево) */
.board-controls-overflow-enter-active,
.board-controls-overflow-leave-active {
  transition:
    opacity var(--transition-standard),
    clip-path var(--transition-standard);
}

.board-controls-overflow-enter-from,
.board-controls-overflow-leave-to {
  opacity: 0;
  /* origin справа: обрезаем слева */
  clip-path: inset(0 0 0 100%);
}

@include mobile {
  .overflow-toggle {
    width: var(--touch-target);
    height: var(--touch-target);
  }

  .board-controls__overflow {
    top: 100%;
    right: calc(var(--touch-target) + var(--space-1));
    flex-direction: row;
    min-width: max-content;
    max-width: calc(100vw - 24px);
    margin-top: var(--space-1);
    overflow-x: auto;

    .overflow-divider {
      display: none;
    }

    button {
      flex: 0 0 var(--touch-target);
      width: var(--touch-target);
      height: var(--touch-target);
      justify-content: center;
      padding: 0;
    }
  }

  .layout-dropdown {
    min-width: 180px;
  }
}

@media (prefers-reduced-motion: reduce) {

  .board-controls-overflow-enter-active,
  .board-controls-overflow-leave-active,
  .layout-dropdown-enter-active,
  .layout-dropdown-leave-active {
    transition-duration: 1ms;
  }

  .overflow-toggle svg {
    transition-duration: 1ms;
  }
}
</style>
