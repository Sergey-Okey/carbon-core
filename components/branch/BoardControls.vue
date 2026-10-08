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
          <div class="divider"></div>

          <button data-tooltip="Сбросить вид" data-tooltip-position="top" @click="$emit('fit-view')"
            aria-label="Сбросить вид">
            <Maximize :size="18" />
          </button>
          <button :data-tooltip="layoutTooltip || 'Выровнять доску'" data-tooltip-position="top"
            @click="$emit('align-layout')" :aria-label="layoutTooltip || 'Выровнять доску'">
            <LayoutGrid :size="18" />
          </button>
          <div class="divider"></div>

          <button :data-tooltip="branchTooltip" data-tooltip-position="top" @click="$emit('add-branch')"
            :aria-label="branchTooltip" data-tour="board-add-branch" :disabled="!canAddBranch">
            <Plus :size="18" />
          </button>
          <button :data-tooltip="milestoneTooltip" data-tooltip-position="top" @click="$emit('place-milestone')"
            :aria-label="milestoneTooltip" data-tour="board-add-milestone" :disabled="!canAddMilestone">
            <PlusCircle :size="18" />
          </button>

          <!-- Collapsible secondary actions -->
          <div class="board-controls__overflow-anchor">
            <Transition name="board-controls-overflow">
              <div v-if="overflowOpen" class="board-controls__overflow">
                <div class="divider"></div>

                <button v-if="hasSelection" :data-tooltip="deleteTooltip" data-tooltip-position="top"
                  :disabled="!hasSelection" @click="$emit('delete-selected')" :aria-label="deleteTooltip"
                  class="delete-btn">
                  <Unlink2 v-if="selectionType === 'edge'" :size="18" />
                  <Trash2 v-else :size="18" />
                </button>

                <button :data-tooltip="'Копировать (Ctrl+C)'" data-tooltip-position="top" @click="$emit('copy')"
                  :disabled="!hasSelection" aria-label="Копировать">
                  <Copy :size="18" />
                </button>

                <button :data-tooltip="'Вставить (Ctrl+V)'" data-tooltip-position="top" @click="$emit('paste')"
                  :disabled="!hasClipboard" aria-label="Вставить">
                  <ClipboardPaste :size="18" />
                </button>

                <button :data-tooltip="'Отменить (Ctrl+Z)'" data-tooltip-position="top" @click="$emit('undo')"
                  :disabled="!canUndo" aria-label="Отменить">
                  <RotateCcw :size="18" />
                </button>

                <button :data-tooltip="'Повторить (Ctrl+Y)'" data-tooltip-position="top" @click="$emit('redo')"
                  :disabled="!canRedo" aria-label="Повторить">
                  <RotateCw :size="18" />
                </button>

                <button :data-tooltip="'Экспорт в PNG'" data-tooltip-position="top" @click="$emit('export-png')"
                  aria-label="Экспорт в PNG">
                  <ImageDown :size="18" />
                </button>
              </div>
            </Transition>

            <!-- Overflow toggle button -->
            <button class="overflow-toggle" @click="overflowOpen = !overflowOpen"
              :aria-label="overflowOpen ? 'Скрыть доп. действия' : 'Показать доп. действия'"
              :data-tooltip="overflowOpen ? 'Скрыть доп. действия' : 'Показать доп. действия'"
              data-tooltip-position="top">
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
  ChevronDown,
  ClipboardPaste,
  Copy,
  ImageDown,
  LayoutGrid,
  Maximize,
  Plus,
  PlusCircle,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlink2,
} from 'lucide-vue-next';
import { defineEmits, defineProps, ref } from 'vue';
import type { AppSearchResult } from '~/components/ui/forms/AppSearch.vue';

const props = defineProps<{
  canAddBranch?: boolean
  canAddMilestone?: boolean
  hasSelection?: boolean
  selectionType?: 'branch' | 'milestone' | 'edge' | 'none'
  searchQuery?: string
  searchResults?: AppSearchResult[]
  searchActiveId?: string | null
  layoutTooltip?: string
  hasClipboard?: boolean
  canUndo?: boolean
  canRedo?: boolean
}>()

const emit = defineEmits([
  'fit-view',
  'align-layout',
  'add-branch',
  'add-milestone',
  'place-milestone',
  'delete-selected',
  'copy',
  'paste',
  'undo',
  'redo',
  'export-png',
  'update:searchQuery',
  'update:searchActiveId',
  'select-search',
  'search-next',
])

const searchQuery = computed(() => props.searchQuery ?? '')
const searchResults = computed(() => props.searchResults ?? [])
const searchActiveId = computed(() => props.searchActiveId ?? null)

const overflowOpen = ref(false)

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

function onClear() {
  emit('update:searchQuery', '')
  emit('update:searchActiveId', null)
}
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

  &__overflow {
    display: flex;
    position: absolute;
    bottom: calc(100% + var(--space-2));
    right: 0;
    padding: var(--space-1);
    @include glass;
    @include nest-shell(var(--radius-md), var(--space-1));
    background: var(--board-toolbar-surface);
    flex-direction: column;
    gap: var(--space-1);
    min-width: 200px;
    z-index: 20;
    box-shadow: var(--shadow-lg);

    .divider {
      width: 100%;
      height: 1px;
      margin: var(--space-1) 0;
    }

    button {
      justify-content: flex-start;
      width: 100%;
      padding: var(--space-2) var(--space-3);
      gap: var(--space-2);
    }
  }

  &__overflow-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
}

.board-controls-overflow-enter-active,
.board-controls-overflow-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.board-controls-overflow-enter-from,
.board-controls-overflow-leave-to {
  opacity: 0;
  transform: translateY(var(--space-1)) scale(0.98);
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

@include mobile {
  .overflow-toggle {
    width: var(--touch-target);
    height: var(--touch-target);
  }

  .board-controls__overflow {
    bottom: 0;
    right: 100%;
    flex-direction: row;
    min-width: max-content;
    margin-right: var(--space-2);
    transform-origin: right center;

    .divider {
      width: 1px;
      height: auto;
      margin: 0 var(--space-1);
    }

    button {
      flex: 0 0 var(--touch-target);
      width: var(--touch-target);
      height: var(--touch-target);
      justify-content: center;
      padding: 0;
    }
  }

  .board-controls-overflow-enter-active,
  .board-controls-overflow-leave-active {
    transition:
      opacity var(--transition-standard),
      clip-path var(--transition-standard);
  }

  .board-controls-overflow-enter-from,
  .board-controls-overflow-leave-to {
    clip-path: inset(0 0 0 100%);
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {

  .board-controls-overflow-enter-active,
  .board-controls-overflow-leave-active {
    transition-duration: 1ms;
  }

  .overflow-toggle svg {
    transition-duration: 1ms;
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
  gap: 2px;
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
