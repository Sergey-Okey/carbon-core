<template>
  <Panel position="bottom-center" class="board-controls-panel">
    <div class="board-controls-shell">
      <div ref="dockSurfaceEl" class="board-controls-surface">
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
          <div class="board-controls-extra" :class="{ 'is-open': extraOpen }">
            <div class="board-controls-extra__inner">
              <div class="divider"></div>
              <button
                type="button"
                data-tooltip="Сбросить вид"
                data-tooltip-position="top"
                aria-label="Сбросить вид"
                @click="$emit('fit-view')"
              >
                <Maximize :size="18" />
              </button>
              <button
                type="button"
                :data-tooltip="layoutTooltip || 'Выровнять доску'"
                data-tooltip-position="top"
                :aria-label="layoutTooltip || 'Выровнять доску'"
                @click="$emit('align-layout')"
              >
                <LayoutGrid :size="18" />
              </button>
              <button
                type="button"
                data-tooltip="Экспорт в PNG"
                data-tooltip-position="top"
                aria-label="Экспортировать доску в PNG"
                @click="$emit('export-png')"
              >
                <ImageDown :size="18" />
              </button>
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
              <button
                type="button"
                class="delete-btn"
                :data-tooltip="deleteTooltip"
                data-tooltip-position="top"
                :aria-label="deleteTooltip"
                :disabled="!hasSelection"
                @click="$emit('delete-selected')"
              >
                <Unlink2 v-if="selectionType === 'edge'" :size="18" />
                <Trash2 v-else :size="18" />
              </button>
              <button
                type="button"
                data-tooltip="Отменить"
                data-tooltip-position="top"
                aria-label="Отменить действие"
                :disabled="!canUndo"
                @click="$emit('undo')"
              >
                <Undo :size="18" />
              </button>
              <button
                type="button"
                data-tooltip="Повторить"
                data-tooltip-position="top"
                aria-label="Повторить действие"
                :disabled="!canRedo"
                @click="$emit('redo')"
              >
                <Redo :size="18" />
              </button>
              <template v-if="canMoveBoard && moveBoardOptions.length">
                <div class="divider"></div>
                <div ref="boardMenuRoot" class="board-menu" :class="{ open: boardMenuOpen }">
                  <button
                    type="button"
                    class="board-menu__trigger"
                    data-tooltip="Перенести на доску"
                    data-tooltip-position="top"
                    :aria-expanded="boardMenuOpen"
                    aria-haspopup="menu"
                    aria-label="Перенести выбранное на другую доску"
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
                        role="menu"
                        aria-label="Перенести на доску"
                      >
                        <p class="board-menu__title">Перенести на доску</p>
                        <button
                          v-for="option in moveBoardOptions"
                          :key="option.value"
                          type="button"
                          class="board-menu__option"
                          role="menuitem"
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
              </template>
            </div>
          </div>
          <button
            type="button"
            class="board-controls-more"
            :class="{ 'is-open': extraOpen }"
            :data-tooltip="extraOpen ? 'Скрыть дополнительные инструменты' : 'Показать дополнительные инструменты'"
            data-tooltip-position="top"
            :aria-expanded="extraOpen"
            :aria-label="extraOpen ? 'Скрыть дополнительные инструменты' : 'Показать дополнительные инструменты'"
            @click="toggleExtra"
          >
            <ChevronsRight :size="18" />
          </button>
        </div>
      </div>

      <div ref="agentPillEl" class="board-controls-surface board-controls-agent">
        <HeaderAgentButton :expanded="agentExpanded" @toggle="toggleAgent" />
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
  FolderOutput,
  Copy,
  ClipboardPaste,
  ChevronsRight,
} from 'lucide-vue-next'
import type { AppSearchResult } from '~/components/ui/forms/AppSearch.vue'
import type { AppSelectOption } from '~/types/ui.types'

const props = defineProps<{
  canUndo?: boolean
  canRedo?: boolean
  canAddBranch?: boolean
  canAddMilestone?: boolean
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
const moveBoardOptions = computed(() => props.moveBoardOptions ?? [])
const boardMenuRoot = ref<HTMLElement | null>(null)
const boardMenuEl = ref<HTMLElement | null>(null)
const boardMenuOpen = ref(false)
const boardMenuPlacement = ref<'top' | 'bottom'>('top')
const boardMenuStyle = ref<Record<string, string>>({})

// Тулбар стоит внизу по центру экрана и не сворачивается целиком: по дефолту
// видны базовые инструменты, а остальные скрыты за единственной кнопкой «⋯»
// справа. Раскрытие симметричное — панель растёт в обе стороны от центра.
const extraOpen = ref(false)

function toggleExtra() {
  extraOpen.value = !extraOpen.value
}

// Кнопка AI прикреплена справа от тулбара и живёт той же логикой, что
// и в шапке: один переключатель uiStore.showAiAgent.
const uiStore = useUIStore()
const agentExpanded = computed(() => uiStore.showAiAgent)

function toggleAgent() {
  if (uiStore.showAiAgent) uiStore.closeAiAgent()
  else {
    // Тикет 0020: карточка Тими по ширине равна свёрнутому тулбару с
    // пилюлей — перед открытием прячем дополнительные инструменты.
    extraOpen.value = false
    uiStore.openAiAgent()
  }
}

// ── Геометрия дока для десктопной панели Тими (тикет 0020) ────────────
// Панель — как модалка: левый край — ровно край свёрнутой поверхности
// тулбара, правый — ровно край пилюли кнопки AI, низ — над тулбаром.
// Публикуется на documentElement: --timi-dock-left, --timi-dock-width
// (от левого края тулбара до правого края пилюли), --timi-dock-top
// (верхняя кромка дока от низа окна).
const dockSurfaceEl = ref<HTMLElement | null>(null)
const agentPillEl = ref<HTMLElement | null>(null)
let dockWidthObserver: ResizeObserver | null = null

function publishDockWidth() {
  const surf = dockSurfaceEl.value
  const pill = agentPillEl.value
  if (!surf || !pill) return
  const surfRect = surf.getBoundingClientRect()
  const pillRect = pill.getBoundingClientRect()
  if (!surfRect.width || !pillRect.width) return
  const root = document.documentElement
  root.style.setProperty('--timi-dock-left', `${Math.round(surfRect.left)}px`)
  root.style.setProperty('--timi-dock-width', `${Math.round(pillRect.right - surfRect.left)}px`)
  root.style.setProperty('--timi-dock-top', `${Math.round(window.innerHeight - surfRect.top)}px`)
}

// Публичное значение живёт на <html>, где его может перетереть тема или
// акцент — перед каждым открытием карточки освежаем замер.
watch(
  () => uiStore.showAiAgent,
  (open) => {
    if (open) nextTick(publishDockWidth)
  },
)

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

function closeBoardMenu() {
  boardMenuOpen.value = false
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

function updateBoardMenuPosition() {
  placeMenu(boardMenuRoot.value, boardMenuOpen.value, boardMenuPlacement, boardMenuStyle)
}

function toggleBoardMenu() {
  boardMenuOpen.value = !boardMenuOpen.value
  if (boardMenuOpen.value) nextTick(updateBoardMenuPosition)
}

function selectMoveBoard(boardId: string) {
  emit('move-branch-board', boardId)
  closeBoardMenu()
}

function handleDocumentPointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (boardMenuRoot.value?.contains(target) || boardMenuEl.value?.contains(target)) return
  closeBoardMenu()
}

/** Escape сначала закрывает открытое меню, затем прячет доп. инструменты. */
function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (boardMenuOpen.value) {
    closeBoardMenu()
    return
  }
  // target keydown-а бывает document (фокус вне элементов) — у document нет closest
  const target = event.target instanceof Element ? event.target : null
  const active = document.activeElement instanceof Element ? document.activeElement : null
  const isTyping =
    target?.closest('input, textarea, select, [contenteditable="true"], .app-modal-overlay') ||
    active?.closest('input, textarea, select, [contenteditable="true"], .app-modal-overlay')

  if (isTyping) return
  if (extraOpen.value) toggleExtra()
}

watch(
  () => [props.canMoveBoard, moveBoardOptions.value.length],
  ([canMove, optionCount]) => {
    // «Перенести на доску» пропадает из меню без другой доски — остальным
    // пунктам ворота не нужны, меню закрываем только если оно показывало их.
    if (!canMove || !optionCount) closeBoardMenu()
  }
)

onMounted(() => {
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleEscape)
  window.addEventListener('resize', updateBoardMenuPosition)
  window.addEventListener('scroll', updateBoardMenuPosition, true)
  // Тикет 0020: следим за пилюлей — панель обязана держать её угол.
  publishDockWidth()
  // ResizeObserver ловит только смену размеров, а док при resize окна
  // ещё и центрируется — позиция меняется без размера, нужен listener.
  window.addEventListener('resize', publishDockWidth)
  if ('ResizeObserver' in window) {
    dockWidthObserver = new ResizeObserver(publishDockWidth)
    if (dockSurfaceEl.value) dockWidthObserver.observe(dockSurfaceEl.value)
    if (agentPillEl.value) dockWidthObserver.observe(agentPillEl.value)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleEscape)
  window.removeEventListener('resize', updateBoardMenuPosition)
  window.removeEventListener('scroll', updateBoardMenuPosition, true)
  window.removeEventListener('resize', publishDockWidth)
  dockWidthObserver?.disconnect()
  dockWidthObserver = null
})
</script>

<style scoped lang="scss">
// Тулбар стоит внизу по центру экрана. Привязку держим сами, а не через дефолт
// Vue Flow: библиотечный `.vue-flow__panel.bottom.center` зависит от сборки
// (в части версий это left:0 + transform без центрирования), поэтому задаём
// left:50% + translateX(-50%) явно. Библиотечный margin снимаем, отступы — из
// токенов. Ширина растёт симметрично: центр зафиксирован, края расходятся.
:global(.vue-flow__panel.bottom.center.board-controls-panel) {
  left: 50%;
  right: auto;
  bottom: var(--space-4);
  margin: 0;
  transform: translateX(-50%);
  // Справа от панели висит пилюля агента — оставляем под неё место,
  // чтобы раскрытый тулбар не уползал за край окна.
  max-width: calc(100vw - 2 * (var(--space-4) + var(--control-icon-size)));
  overflow: visible;
  pointer-events: none;
  z-index: 10;
}

.board-controls-shell {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  pointer-events: none;
}

.board-controls-surface {
  @include glass;
  @include nest-shell(var(--border-radius-pill), 6px);
  display: flex;
  align-items: center;
  gap: var(--space-1);
  overflow: visible;
  background: var(--board-toolbar-surface);
  pointer-events: auto;
}

// Кнопка «⋯» раскрывает доп. инструменты схемой grid-склейки (0fr → 1fr):
// панель расширяется симметрично, ничего не наезжает на кнопки.
.board-controls-extra {
  display: grid;
  grid-template-columns: 0fr;
  min-width: 0;
  transition: grid-template-columns var(--transition-standard);

  &.is-open {
    grid-template-columns: 1fr;
  }
}

.board-controls-extra__inner {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  overflow: clip;
  visibility: hidden;
  opacity: 0;
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    visibility 0s linear var(--duration-fast);
}

.board-controls-extra.is-open .board-controls-extra__inner {
  visibility: visible;
  opacity: 1;
  transition:
    opacity var(--transition-standard);
}

// Кнопка доп. инструментов — акцентная всегда: и свёрнутая, и раскрытая
// (раунд 26, тикет 0020), но не сплошной заливкой, а прежней полупрозрачной
// подложкой 12% акцента с акцентной иконкой — как было у раскрытой кнопки до
// раунда 26 (раунд 28). Состояние читается поворотом стрелок.
// Правило вложено в .board-controls: общий `.board-controls button`
// специфичнее одиночного класса и перебивал бы фон прозрачным.
.board-controls .board-controls-more {
  flex: 0 0 auto;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent);

  svg {
    transition: transform var(--transition-standard);
  }

  // Общий hover/active тулбара слабее базового тона (8% и 12%), поэтому для
  // этой кнопки они поднимаются на ступеньку — иначе наведение гасит подсветку.
  &:hover {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
  }

  &:active {
    background: color-mix(in srgb, var(--accent) 20%, transparent);
  }

  &.is-open svg {
    transform: rotate(180deg);
  }
}

// Пилюля агента — отдельная стеклянная кнопка снаружи тулбара, справа от него.
// Абсолютное позиционирование нужно именно затем, чтобы центр тулбара остался
// центром экрана: пилюля не входит в ширину панели и не сдвигает её.
// Высота тянется по панели, иконка AgentButton уже --control-icon-size —
// пилюля и тулбар получаются одного роста.
.board-controls-agent {
  position: absolute;
  top: 0;
  bottom: 0;
  left: calc(100% + var(--space-2));
}

.board-controls {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  pointer-events: auto;
  // clip только по горизонтали: область инструментов сжимается в 0, но
  // тултипы над кнопками не обрезаются
  overflow-x: clip;
  overflow-y: visible;
  transition: opacity var(--transition-standard);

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
    flex-wrap: wrap;
    justify-content: flex-end;
    row-gap: var(--space-1);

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
