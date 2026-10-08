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
            @click="openLayoutPreview" :aria-label="layoutTooltip || 'Выровнять доску'">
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

  <!-- Layout Preview Modal -->
  <Teleport to="body">
    <Transition name="layout-preview">
      <div v-if="layoutPreviewOpen" class="layout-preview-overlay" @click.self="closeLayoutPreview">
        <div class="layout-preview-panel" @click.stop>
          <header class="layout-preview__header">
            <h3>Выбор варианта выравнивания</h3>
            <button class="layout-preview__close" @click="closeLayoutPreview" aria-label="Закрыть">
              <X :size="20" />
            </button>
          </header>
          <div class="layout-preview__options">
            <button v-for="(variant, index) in layoutVariants" :key="index" class="layout-preview__option"
              :class="{ selected: layoutPreviewSelected === index }" @click="selectLayoutVariant(index)">
              <div class="layout-preview__icon">
                <component :is="variant.icon" :size="24" />
              </div>
              <div class="layout-preview__info">
                <span class="layout-preview__label">{{ variant.label }}</span>
                <span class="layout-preview__desc">{{ variant.description }}</span>
              </div>
              <Check v-if="layoutPreviewSelected === index" :size="18" class="layout-preview__check" />
            </button>
          </div>
          <footer class="layout-preview__footer">
            <button class="btn btn--ghost" @click="closeLayoutPreview">Отмена</button>
            <button class="btn btn--primary" @click="applyLayoutPreview" :disabled="layoutPreviewSelected === null">
              Применить
            </button>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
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
  X,
} from 'lucide-vue-next';
import { computed, ref } from 'vue';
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
}>();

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
]);

const searchQuery = computed(() => props.searchQuery ?? '');
const searchResults = computed(() => props.searchResults ?? []);
const searchActiveId = computed(() => props.searchActiveId ?? null);

const overflowOpen = ref(false);
const layoutPreviewOpen = ref(false);
const layoutPreviewSelected = ref<number | null>(null);

const layoutVariants = [
  { icon: LayoutGrid, label: 'Сетка слева направо', description: 'Классическая LR-раскладка в строки', direction: 'LR', packMode: 'grid' },
  { icon: GitBranch, label: 'Дерево сверху вниз', description: 'Вертикальная TB-раскладка по колонкам', direction: 'TB', packMode: 'column' },
  { icon: Minus, label: 'Компактная строка', description: 'Горизонтальная LR-строка с малыми отступами', direction: 'LR', packMode: 'row' },
  { icon: Layers, label: 'Воздушные ступеньки', description: 'LR-раскладка с увеличенными промежутками', direction: 'LR', packMode: 'staggered' },
  { icon: GitMerge, label: 'Иерархическая сетка', description: 'TB-раскладка в виде дерева', direction: 'TB', packMode: 'tree' },
];

const milestoneTooltip = computed(() => {
  if (props.canAddMilestone) return 'Добавить этап';
  return 'Нельзя добавить этап';
});
const branchTooltip = computed(() => {
  if (props.canAddBranch) return 'Добавить ветку';
  return 'Снимите выделение с этапа';
});
const deleteTooltip = computed(() =>
  props.selectionType === 'edge' ? 'Разорвать связь' : 'Удалить выбранное'
);

function onClear() {
  emit('update:searchQuery', '');
  emit('update:searchActiveId', null);
}

function openLayoutPreview() {
  layoutPreviewSelected.value = null;
  layoutPreviewOpen.value = true;
}

function closeLayoutPreview() {
  layoutPreviewOpen.value = false;
  layoutPreviewSelected.value = null;
}

function selectLayoutVariant(index: number) {
  layoutPreviewSelected.value = index;
}

function applyLayoutPreview() {
  if (layoutPreviewSelected.value !== null) {
    emit('align-layout', layoutPreviewSelected.value);
  }
  closeLayoutPreview();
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
    right: 100%;
    bottom: 0;
    margin-right: var(--space-2);
    padding: var(--space-1);
    @include glass;
    @include nest-shell(var(--radius-md), var(--space-1));
    background: var(--board-toolbar-surface);
    flex-direction: row;
    gap: var(--space-1);
    width: max-content;
    max-width: calc(100vw - var(--space-8));
    overflow-x: auto;
    overflow-y: hidden;
    z-index: 20;
    box-shadow: var(--shadow-lg);
    transform-origin: right center;

    .divider {
      flex: 0 0 1px;
      width: 1px;
      height: 20px;
    }

    button {
      flex: 0 0 var(--control-icon-size);
      width: var(--control-icon-size);
      height: var(--control-icon-size);
      justify-content: center;
      padding: 0;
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
    transform var(--transition-standard),
    clip-path var(--transition-standard);
}

.board-controls-overflow-enter-from,
.board-controls-overflow-leave-to {
  opacity: 0;
  transform: translateX(var(--space-1));
  clip-path: inset(0 0 0 100%);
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
    button {
      flex: 0 0 var(--touch-target);
      width: var(--touch-target);
      height: var(--touch-target);
      justify-content: center;
      padding: 0;
    }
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

.layout-preview-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--bg) 60%, transparent);
  backdrop-filter: blur(4px);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
}

.layout-preview-panel {
  @include glass;
  @include nest-shell(var(--radius-lg), var(--space-4));
  background: var(--color-surface-1);
  width: 100%;
  max-width: 360px;
  max-height: 80vh;
  overflow: hidden;
  box-shadow: var(--shadow-xl);
  display: flex;
  flex-direction: column;
}

.layout-preview__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--ui-border-color);

  h3 {
    margin: 0;
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    color: var(--color-text-primary);
  }
}

.layout-preview__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-full);
  transition: background var(--transition-fast), color var(--transition-fast);

  &:hover {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--color-text-primary);
  }
}

.layout-preview__options {
  padding: var(--space-2);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.layout-preview__option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: var(--space-3);
  border: 1px solid var(--ui-border-color);
  background: transparent;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: border-color var(--transition-fast), background var(--transition-fast);
  text-align: left;

  &:hover {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 5%, transparent);
  }

  &.selected {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
}

.layout-preview__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent);
}

.layout-preview__info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.layout-preview__label {
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.layout-preview__desc {
  font-size: var(--text-xs);
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.layout-preview__check {
  flex-shrink: 0;
  color: var(--accent);
}

.layout-preview__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-top: 1px solid var(--ui-border-color);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-2) var(--space-4);
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  cursor: pointer;
  transition: background var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast);

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.btn--ghost {
  background: transparent;
  color: var(--color-text-primary);
  border-color: var(--ui-border-color);

  &:hover:not(:disabled) {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
}

.btn--primary {
  background: var(--accent);
  color: var(--color-text-inverse);

  &:hover:not(:disabled) {
    filter: brightness(1.1);
  }
}

.layout-preview-enter-active,
.layout-preview-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.layout-preview-enter-from,
.layout-preview-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(var(--space-2));
}

@media (prefers-reduced-motion: reduce) {

  .layout-preview-enter-active,
  .layout-preview-leave-active {
    transition-duration: 1ms;
  }
}
</style>
