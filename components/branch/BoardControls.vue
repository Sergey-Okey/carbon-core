<template>
  <Panel position="bottom-center">
    <div class="board-controls-shell">
      <div class="board-controls-surface">
        <div class="board-controls">
          <AppSearch
            class="board-search"
            :model-value="searchQuery"
            :results="searchResults"
            :active-id="searchActiveId"
            variant="compact"
            size="sm"
            placeholder="Поиск"
            aria-label="Поиск на доске"
            @update:model-value="emit('update:searchQuery', $event)"
            @update:active-id="emit('update:searchActiveId', $event)"
            @select="emit('select-search', $event)"
            @enter="emit('search-next')"
            @clear="onClear"
          />
          <div class="divider"></div>

          <button
            type="button"
            data-tooltip="Сбросить вид"
            data-tooltip-position="top"
            @click="$emit('fit-view')"
            aria-label="Сбросить вид"
          >
            <Maximize :size="18" />
          </button>
          <button
            type="button"
            :data-tooltip="layoutTooltip || 'Выровнять доску'"
            data-tooltip-position="top"
            @click="$emit('align-layout')"
            :aria-label="layoutTooltip || 'Выровнять доску'"
          >
            <LayoutGrid :size="18" />
          </button>
          <button
            type="button"
            data-tooltip="Экспорт в PNG"
            data-tooltip-position="top"
            @click="$emit('export-png')"
            aria-label="Экспортировать доску в PNG"
          >
            <ImageDown :size="18" />
          </button>
          <div class="divider"></div>

          <button
            type="button"
            :data-tooltip="branchTooltip"
            data-tooltip-position="top"
            @click="$emit('add-branch')"
            :aria-label="branchTooltip"
            data-tour="board-add-branch"
            :disabled="!canAddBranch"
          >
            <Plus :size="18" />
          </button>
          <button
            type="button"
            :data-tooltip="milestoneTooltip"
            data-tooltip-position="top"
            @click="$emit('add-milestone')"
            :aria-label="milestoneTooltip"
            data-tour="board-add-milestone"
            :disabled="!canAddMilestone"
          >
            <PlusCircle :size="18" />
          </button>
          <div class="divider"></div>
          <div
            ref="moveMenuRoot"
            class="board-menu"
            :class="{ open: moveMenuOpen }"
          >
            <button
              type="button"
              :data-tooltip="moveMilestoneTooltip"
              data-tooltip-position="top"
              :aria-expanded="moveMenuOpen"
              aria-haspopup="listbox"
              :aria-label="moveMilestoneTooltip"
              :disabled="!canMoveMilestone || !moveBranchOptions.length"
              @click="toggleMoveMenu"
            >
              <FolderInput :size="18" />
            </button>
            <Teleport to="body">
              <Transition name="select-pop">
                <div
                  v-if="moveMenuOpen"
                  ref="moveMenuEl"
                  class="board-menu__list"
                  :class="moveMenuPlacement"
                  :style="moveMenuStyle"
                  role="listbox"
                  aria-label="Выберите ветку"
                >
                  <p class="board-menu__title">Переместить в ветку</p>
                  <button
                    v-for="option in moveBranchOptions"
                    :key="option.value"
                    type="button"
                    class="board-menu__option"
                    role="option"
                    :style="{ '--option-color': option.color || 'var(--color-accent)' }"
                    @click="selectMoveBranch(option.value)"
                  >
                    <span v-if="option.color" class="board-menu__dot" />
                    <span>{{ option.label }}</span>
                  </button>
                </div>
              </Transition>
            </Teleport>
          </div>
          <div
            ref="boardMenuRoot"
            class="board-menu"
            :class="{ open: boardMenuOpen }"
          >
            <button
              type="button"
              :data-tooltip="boardMoveTooltip"
              data-tooltip-position="top"
              :aria-expanded="boardMenuOpen"
              aria-haspopup="listbox"
              :aria-label="boardMoveTooltip"
              :disabled="!canMoveBoard || !moveBoardOptions.length"
              @click="toggleBoardMenu"
            >
              <FolderOutput :size="18" />
            </button>
            <Teleport to="body">
              <Transition name="select-pop">
                <div
                  v-if="boardMenuOpen"
                  ref="boardMenuEl"
                  class="board-menu__list"
                  :class="boardMenuPlacement"
                  :style="boardMenuStyle"
                  role="listbox"
                  aria-label="Выберите доску"
                >
                  <p class="board-menu__title">Перенести на доску</p>
                  <button
                    v-for="option in moveBoardOptions"
                    :key="option.value"
                    type="button"
                    class="board-menu__option"
                    role="option"
                    :style="{ '--option-color': option.color || 'var(--color-accent)' }"
                    @click="selectMoveBoard(option.value)"
                  >
                    <span v-if="option.color" class="board-menu__dot" />
                    <span>{{ option.label }}</span>
                  </button>
                </div>
              </Transition>
            </Teleport>
          </div>
          <div class="divider"></div>

          <button
            type="button"
            data-tooltip="Копировать выбранное"
            data-tooltip-position="top"
            aria-label="Копировать выбранное"
            :disabled="!hasSelection || selectionType === 'edge'"
            @click="$emit('copy-selected')"
          >
            <Copy :size="18" />
          </button>
          <button
            type="button"
            data-tooltip="Вставить из буфера"
            data-tooltip-position="top"
            aria-label="Вставить из буфера"
            :disabled="!hasClipboard"
            @click="$emit('paste-selected')"
          >
            <ClipboardPaste :size="18" />
          </button>
          <div class="divider"></div>

          <button
            type="button"
            :data-tooltip="deleteTooltip"
            data-tooltip-position="top"
            :disabled="!hasSelection"
            @click="$emit('delete-selected')"
            :aria-label="deleteTooltip"
            class="delete-btn"
          >
            <Unlink2 v-if="selectionType === 'edge'" :size="18" />
            <Trash2 v-else :size="18" />
          </button>
          <div class="divider"></div>

          <button
            type="button"
            data-tooltip="Отменить"
            data-tooltip-position="top"
            @click="$emit('undo')"
            aria-label="Отменить"
            :disabled="!canUndo"
          >
            <Undo :size="18" />
          </button>
          <button
            type="button"
            data-tooltip="Повторить"
            data-tooltip-position="top"
            @click="$emit('redo')"
            aria-label="Повторить"
            :disabled="!canRedo"
          >
            <Redo :size="18" />
          </button>
        </div>
      </div>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core'
import {
  Maximize,
  Plus,
  PlusCircle,
  Trash2,
  Unlink2,
  Undo,
  Redo,
  LayoutGrid,
  ImageDown,
  FolderInput,
  FolderOutput,
  Copy,
  ClipboardPaste,
} from 'lucide-vue-next'
import type { AppSearchResult } from '~/components/ui/forms/AppSearch.vue'
import type { AppSelectOption } from '~/types/ui.types'

const props = defineProps<{
  canUndo?: boolean
  canRedo?: boolean
  canAddBranch?: boolean
  canAddMilestone?: boolean
  canMoveMilestone?: boolean
  moveBranchOptions?: AppSelectOption[]
  canMoveBoard?: boolean
  moveBoardOptions?: AppSelectOption[]
  hasClipboard?: boolean
  hasSelection?: boolean
  selectionType?: 'branch' | 'milestone' | 'edge' | 'none'
  searchQuery?: string
  searchResults?: AppSearchResult[]
  searchActiveId?: string | null
  layoutTooltip?: string
}>()

const emit = defineEmits([
  'fit-view',
  'align-layout',
  'export-png',
  'add-branch',
  'add-milestone',
  'move-milestone',
  'move-branch-board',
  'copy-selected',
  'paste-selected',
  'delete-selected',
  'undo',
  'redo',
  'update:searchQuery',
  'update:searchActiveId',
  'select-search',
  'search-next',
])

const searchQuery = computed(() => props.searchQuery ?? '')
const searchResults = computed(() => props.searchResults ?? [])
const searchActiveId = computed(() => props.searchActiveId ?? null)
const moveBranchOptions = computed(() => props.moveBranchOptions ?? [])
const moveBoardOptions = computed(() => props.moveBoardOptions ?? [])
const moveMenuRoot = ref<HTMLElement | null>(null)
const moveMenuEl = ref<HTMLElement | null>(null)
const moveMenuOpen = ref(false)
const moveMenuPlacement = ref<'top' | 'bottom'>('top')
const moveMenuStyle = ref<Record<string, string>>({})
const boardMenuRoot = ref<HTMLElement | null>(null)
const boardMenuEl = ref<HTMLElement | null>(null)
const boardMenuOpen = ref(false)
const boardMenuPlacement = ref<'top' | 'bottom'>('top')
const boardMenuStyle = ref<Record<string, string>>({})

const milestoneTooltip = computed(() => {
  if (props.canAddMilestone) return 'Добавить этап'
  return 'Нельзя добавить этап'
})
const branchTooltip = computed(() => {
  if (props.canAddBranch) return 'Добавить ветку'
  return 'Снимите выделение с этапа'
})
const deleteTooltip = computed(() =>
  props.selectionType === 'edge' ? 'Разорвать связь' : 'Удалить выбранное'
)
const moveMilestoneTooltip = computed(() => {
  if (!props.canMoveMilestone) return 'Выберите этап'
  return moveBranchOptions.value.length ? 'Переместить в другую ветку' : 'Нет других веток'
})
const boardMoveTooltip = computed(() =>
  !props.canMoveBoard
    ? 'Выберите ветку или этап'
    : moveBoardOptions.value.length
      ? 'Перенести на другую доску'
      : 'Сначала создайте другую доску'
)

function onClear() {
  emit('update:searchQuery', '')
  emit('update:searchActiveId', null)
}

function closeMoveMenu() {
  moveMenuOpen.value = false
}

function closeBoardMenu() {
  boardMenuOpen.value = false
}

function closeMenus() {
  closeMoveMenu()
  closeBoardMenu()
}

function placeMenu(
  root: HTMLElement | null,
  open: boolean,
  placement: { value: 'top' | 'bottom' },
  style: { value: Record<string, string> }
) {
  if (!root || !open) return
  const trigger = root.querySelector('button')
  const rect = (trigger || root).getBoundingClientRect()
  const gap = 8
  const width = Math.max(220, rect.width)
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left + rect.width - width))
  const openUp = rect.top > window.innerHeight - rect.bottom
  placement.value = openUp ? 'top' : 'bottom'
  style.value = {
    left: `${left}px`,
    top: openUp ? `${rect.top - gap}px` : `${rect.bottom + gap}px`,
    width: `${width}px`,
    zIndex: 'var(--z-dropdown)',
  }
}

function updateMoveMenuPosition() {
  placeMenu(moveMenuRoot.value, moveMenuOpen.value, moveMenuPlacement, moveMenuStyle)
}

function updateBoardMenuPosition() {
  placeMenu(boardMenuRoot.value, boardMenuOpen.value, boardMenuPlacement, boardMenuStyle)
}

function toggleMoveMenu() {
  if (!moveBranchOptions.value.length) return
  closeBoardMenu()
  moveMenuOpen.value = !moveMenuOpen.value
  if (moveMenuOpen.value) nextTick(updateMoveMenuPosition)
}

function toggleBoardMenu() {
  if (!moveBoardOptions.value.length) return
  closeMoveMenu()
  boardMenuOpen.value = !boardMenuOpen.value
  if (boardMenuOpen.value) nextTick(updateBoardMenuPosition)
}

function selectMoveBranch(branchId: string) {
  emit('move-milestone', branchId)
  closeMoveMenu()
}

function selectMoveBoard(boardId: string) {
  emit('move-branch-board', boardId)
  closeBoardMenu()
}

function handleDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (moveMenuRoot.value?.contains(target) || moveMenuEl.value?.contains(target)) return
  if (boardMenuRoot.value?.contains(target) || boardMenuEl.value?.contains(target)) return
  closeMenus()
}

watch(
  () => [props.canMoveMilestone, moveBranchOptions.value.length],
  ([canMove, optionCount]) => {
    if (!canMove || !optionCount) closeMoveMenu()
  }
)

watch(
  () => [props.canMoveBoard, moveBoardOptions.value.length],
  ([canMove, optionCount]) => {
    if (!canMove || !optionCount) closeBoardMenu()
  }
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  window.addEventListener('resize', updateMoveMenuPosition)
  window.addEventListener('scroll', updateMoveMenuPosition, true)
  window.addEventListener('resize', updateBoardMenuPosition)
  window.addEventListener('scroll', updateBoardMenuPosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  window.removeEventListener('resize', updateMoveMenuPosition)
  window.removeEventListener('scroll', updateMoveMenuPosition, true)
  window.removeEventListener('resize', updateBoardMenuPosition)
  window.removeEventListener('scroll', updateBoardMenuPosition, true)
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
  @include nest-shell(var(--border-radius-pill), 6px);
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

.board-menu {
  position: relative;
}

.board-menu__list {
  @include surface-panel;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: grid;
   gap: var(--space-1);
  min-width: 220px;
  padding: var(--space-1);
  overflow: auto;
  max-height: min(280px, calc(100vh - 24px));
  transform-origin: bottom center;

  &.top {
    transform: translateY(-100%);
  }

  &.bottom {
    transform-origin: top center;
  }
}

.board-menu__title {
  margin: 0;
  padding: var(--space-2) var(--space-3) var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.board-menu__option {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-9);
  padding: var(--space-2) var(--space-3);
  border: 0;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-sm);
  text-align: start;

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }
}

.board-menu__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--option-color);
}

.select-pop-enter-active,
.select-pop-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.select-pop-enter-from,
.select-pop-leave-to {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
}
</style>
