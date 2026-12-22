<template>
  <Panel position="bottom-center" class="board-controls-panel">
    <div class="board-controls-shell" :class="{ 'is-agent-open': drawerEngaged }">
      <Transition :css="false" @enter="enterDrawer" @leave="leaveDrawer" @after-leave="afterDrawerLeave">
        <div v-if="agentExpanded && !isMobile" class="board-controls-drawer">
          <TimiAccessGate mode="dock" @close="requestDrawerClose" />
        </div>
      </Transition>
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

          <AppButton variant="ghost" icon-only
            type="button" class="board-controls-action"
            :data-tooltip="branchTooltip"
            data-tooltip-position="top"
            @click="$emit('add-branch')"
            :aria-label="branchTooltip"
            data-tour="board-add-branch"
            :disabled="!canAddBranch"
          >
            <Plus class="board-controls__glyph" />
          </AppButton>
          <AppButton variant="ghost" icon-only
            type="button" class="board-controls-action"
            :data-tooltip="milestoneTooltip"
            data-tooltip-position="top"
            @click="$emit('add-milestone')"
            :aria-label="milestoneTooltip"
            data-tour="board-add-milestone"
            :disabled="!canAddMilestone"
          >
            <PlusCircle class="board-controls__glyph" />
          </AppButton>
          <AppButton variant="ghost" icon-only
            type="button" class="board-controls-action"
            data-tooltip="Подогнать вид"
            data-tooltip-position="top"
            aria-label="Подогнать вид"
            @click="$emit('fit-view')"
          >
            <Maximize class="board-controls__glyph" />
          </AppButton>
          <AppButton variant="ghost" icon-only
            type="button" class="board-controls-action"
            :data-tooltip="layoutTooltip || 'Выровнять доску'"
            data-tooltip-position="top"
            :aria-label="layoutTooltip || 'Выровнять доску'"
            @click="$emit('align-layout')"
          >
            <LayoutGrid class="board-controls__glyph" />
          </AppButton>
          <div
            :id="extraId"
            ref="extraGroup"
            class="board-controls-extra"
            :class="{ 'is-open': extraOpen }"
            :style="{ '--toolbar-open-width': extraWidth + 'px' }"
            :inert="!extraOpen"
            :aria-hidden="!extraOpen || undefined"
          >
            <div class="board-controls-extra__clip">
              <div ref="extraInner" class="board-controls-extra__inner">
              <div class="divider" aria-hidden="true"></div>
              <AppButton variant="ghost" icon-only
                type="button" class="board-controls-action"
                data-tooltip="Экспорт в PNG"
                data-tooltip-position="top"
                aria-label="Экспортировать доску в PNG"
                @click="$emit('export-png')"
              >
                <ImageDown class="board-controls__glyph" />
              </AppButton>
              <AppButton variant="ghost" icon-only
                type="button" class="board-controls-action"
                data-tooltip="Копировать выбранное"
                data-tooltip-position="top"
                aria-label="Копировать выбранное"
                :disabled="!hasSelection || selectionType === 'edge'"
                @click="$emit('copy-selected')"
              >
                <Copy class="board-controls__glyph" />
              </AppButton>
              <AppButton variant="ghost" icon-only
                type="button" class="board-controls-action"
                data-tooltip="Вставить из буфера"
                data-tooltip-position="top"
                aria-label="Вставить из буфера"
                :disabled="!hasClipboard"
                @click="$emit('paste-selected')"
              >
                <ClipboardPaste class="board-controls__glyph" />
              </AppButton>
              <AppButton variant="ghost" icon-only
                type="button"
                class="board-controls-action delete-btn"
                :data-tooltip="deleteTooltip"
                data-tooltip-position="top"
                :aria-label="deleteTooltip"
                :disabled="!hasSelection"
                @click="$emit('delete-selected')"
              >
                <Unlink2 v-if="selectionType === 'edge'" class="board-controls__glyph" />
                <Trash2 v-else class="board-controls__glyph" />
              </AppButton>
              <AppButton variant="ghost" icon-only
                type="button" class="board-controls-action"
                data-tooltip="Отменить"
                data-tooltip-position="top"
                aria-label="Отменить действие"
                :disabled="!canUndo"
                @click="$emit('undo')"
              >
                <Undo class="board-controls__glyph" />
              </AppButton>
              <AppButton variant="ghost" icon-only
                type="button" class="board-controls-action"
                data-tooltip="Повторить"
                data-tooltip-position="top"
                aria-label="Повторить действие"
                :disabled="!canRedo"
                @click="$emit('redo')"
              >
                <Redo class="board-controls__glyph" />
              </AppButton>
              <template v-if="canMoveBoard && moveBoardOptions.length">
                <div class="divider" aria-hidden="true"></div>
                <div ref="boardMenuRoot" class="board-menu" :class="{ open: boardMenuOpen }">
                  <AppButton variant="ghost" icon-only
                    type="button"
                    class="board-controls-action board-menu__trigger"
                    data-tooltip="Перенести на доску"
                    data-tooltip-position="top"
                    :aria-expanded="boardMenuOpen"
                    aria-haspopup="menu"
                    aria-label="Перенести выбранное на другую доску"
                    @click="toggleBoardMenu"
                  >
                    <FolderOutput class="board-controls__glyph" />
                  </AppButton>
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
          </div>
          <AppButton ref="moreAction" variant="ghost" icon-only
            type="button"
            class="board-controls-action board-controls-more"
            :class="{ 'is-open': extraOpen }"
            :data-tooltip="extraOpen ? 'Скрыть дополнительные инструменты' : 'Показать дополнительные инструменты'"
            data-tooltip-position="top"
            :aria-expanded="extraOpen"
            :aria-controls="extraId"
            :aria-label="extraOpen ? 'Скрыть дополнительные инструменты' : 'Показать дополнительные инструменты'"
            @click="toggleExtra"
          >
            <ChevronsRight class="board-controls__glyph" />
          </AppButton>
        </div>
      </div>
      <div v-if="!isMobile" ref="agentAnchor" class="board-controls-agent"
        :class="{ 'is-morphed': drawerEngaged }" :inert="drawerEngaged">
        <HeaderAgentButton :expanded="agentExpanded" @toggle="toggleAgent" />
      </div>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core'
import TimiHub from '~/components/ai/TimiHub.vue'
import { timiDockOrigin, type TimiDockBox } from '~/utils/timiDockMotion'
import Maximize from 'lucide-vue-next/dist/esm/icons/maximize.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import PlusCircle from 'lucide-vue-next/dist/esm/icons/circle-plus.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Unlink2 from 'lucide-vue-next/dist/esm/icons/unlink-2.js'
import Undo from 'lucide-vue-next/dist/esm/icons/undo.js'
import Redo from 'lucide-vue-next/dist/esm/icons/redo.js'
import LayoutGrid from 'lucide-vue-next/dist/esm/icons/layout-grid.js'
import ImageDown from 'lucide-vue-next/dist/esm/icons/image-down.js'
import FolderOutput from 'lucide-vue-next/dist/esm/icons/folder-output.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import ClipboardPaste from 'lucide-vue-next/dist/esm/icons/clipboard-paste.js'
import ChevronsRight from 'lucide-vue-next/dist/esm/icons/chevrons-right.js'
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
const { isMobile } = useMobileLayout()
const searchResults = computed(() => props.searchResults ?? [])
const searchActiveId = computed(() => props.searchActiveId ?? null)
const moveBoardOptions = computed(() => props.moveBoardOptions ?? [])
const boardMenuRoot = ref<HTMLElement | null>(null)
const boardMenuEl = ref<HTMLElement | null>(null)
const boardMenuOpen = ref(false)
const boardMenuPlacement = ref<'top' | 'bottom'>('top')
const boardMenuStyle = ref<Record<string, string>>({})

const extraOpen = ref(false)
const extraId = useId()
const extraWidth = ref(0)
const extraGroup = ref<HTMLElement | null>(null)
const extraInner = ref<HTMLElement | null>(null)
const moreAction = ref<{ $el: HTMLButtonElement } | null>(null)
let extraObserver: ResizeObserver | null = null

function measureExtra() {
  if (extraInner.value) extraWidth.value = Math.ceil(extraInner.value.getBoundingClientRect().width)
}

function toggleExtra() {
  if (extraOpen.value && extraGroup.value?.contains(document.activeElement)) moreAction.value?.$el.focus()
  if (!extraOpen.value) measureExtra()
  extraOpen.value = !extraOpen.value
}

const uiStore = useUIStore()
const agentExpanded = computed(() => uiStore.showAiAgent)
const agentAnchor = ref<HTMLElement | null>(null)
const drawerLeaving = ref(false)
const drawerEngaged = computed(() => !isMobile.value && (agentExpanded.value || drawerLeaving.value))
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const settings = useSettingsStore()
let buttonOrigin: TimiDockBox | null = null
let drawerAnimations: Animation[] = []
let restoreTrigger = false

function agentButton() {
  return agentAnchor.value?.querySelector<HTMLButtonElement>('.header-agent-trigger')
}

watch(agentExpanded, (open, wasOpen) => {
  if (isMobile.value) return
  if (open) {
    buttonOrigin = agentButton()?.getBoundingClientRect() ?? null
    drawerLeaving.value = false
  } else if (wasOpen) {
    drawerLeaving.value = true
  }
}, { flush: 'sync' })

function getClosedButtonBox(): TimiDockBox | null {
  return agentButton()?.getBoundingClientRect() ?? buttonOrigin
}

function requestDrawerClose() {
  restoreTrigger = true
  uiStore.closeAiAgent()
}

function cancelDrawerAnimations() {
  for (const animation of drawerAnimations) animation.cancel()
  drawerAnimations = []
}

function morphDrawer(element: Element, entering: boolean, done: () => void) {
  if (!(element instanceof HTMLElement)) { done(); return }
  const continuing = !entering && drawerAnimations.some((animation) => animation.playState === 'running')
  const snapshot = continuing ? getComputedStyle(element) : null
  const previous = snapshot ? { transform: snapshot.transform, clipPath: snapshot.clipPath } : null
  const interior = element.querySelector<HTMLElement>('.timi-hub')
  const previousOpacity = continuing && interior ? Number(getComputedStyle(interior).opacity) : 1
  cancelDrawerAnimations()
  element.classList.remove('is-morphing')
  element.inert = !entering
  const small = entering ? buttonOrigin ?? getClosedButtonBox() : getClosedButtonBox()
  const origin = small && timiDockOrigin(small, element.getBoundingClientRect())
  if (!origin || reducedMotion.value || !settings.animationsEnabled || !element.animate) { done(); return }

  const folded = {
    transform: 'translate(' + origin.x + 'px, ' + origin.y + 'px) scale(' + origin.scaleX + ', ' + origin.scaleY + ')',
    clipPath: 'inset(0 round 50%)',
  }
  const spread = { transform: 'none', clipPath: 'inset(0 round var(--radius-lg) var(--radius-lg) 0 0)' }
  const duration = entering ? 400 : 350
  element.classList.add('is-morphing')
  const animation = element.animate(entering ? [folded, spread] : [previous ?? spread, folded], {
    duration, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'both',
  })
  const contentAnimation = interior?.animate(entering
    ? [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }]
    : [{ opacity: previousOpacity }, { opacity: 0, offset: 0.35 }, { opacity: 0 }],
  { duration, fill: 'both' })
  drawerAnimations = contentAnimation ? [animation, contentAnimation] : [animation]
  animation.finished.then(() => {
    if (!drawerAnimations.includes(animation)) return
    if (entering) {
      element.classList.remove('is-morphing')
      cancelDrawerAnimations()
    }
    done()
  }).catch(() => undefined)
}

function enterDrawer(element: Element, done: () => void) { morphDrawer(element, true, done) }
function leaveDrawer(element: Element, done: () => void) { morphDrawer(element, false, done) }

function afterDrawerLeave() {
  cancelDrawerAnimations()
  drawerLeaving.value = false
  if (restoreTrigger) nextTick(() => agentButton()?.focus({ preventScroll: true }))
  restoreTrigger = false
}

onBeforeUnmount(cancelDrawerAnimations)

function toggleAgent() {
  if (uiStore.showAiAgent) uiStore.closeAiAgent()
  else {
    extraOpen.value = false
    uiStore.openAiAgent()
  }
}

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

watch(extraOpen, (open) => {
  if (!open) closeBoardMenu()
})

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

function handleEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (boardMenuOpen.value) {
    closeBoardMenu()
    return
  }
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
    if (!canMove || !optionCount) closeBoardMenu()
  }
)

onMounted(() => {
  measureExtra()
  if ('ResizeObserver' in window && extraInner.value) {
    extraObserver = new ResizeObserver(measureExtra)
    extraObserver.observe(extraInner.value)
  }
  document.addEventListener('pointerdown', handleDocumentPointerDown)
  document.addEventListener('keydown', handleEscape)
  window.addEventListener('resize', updateBoardMenuPosition)
  window.addEventListener('scroll', updateBoardMenuPosition, true)
})

onBeforeUnmount(() => {
  extraObserver?.disconnect()
  document.removeEventListener('pointerdown', handleDocumentPointerDown)
  document.removeEventListener('keydown', handleEscape)
  window.removeEventListener('resize', updateBoardMenuPosition)
  window.removeEventListener('scroll', updateBoardMenuPosition, true)
})
</script>

<style scoped lang="scss">
:global(.vue-flow__panel.bottom.center.board-controls-panel) {
  left: 50%;
  right: auto;
  bottom: var(--space-4);
  margin: 0;
  transform: translateX(-50%);
  inline-size: max-content;
  max-inline-size: calc(100dvw - 2 * (var(--space-4) + var(--control-icon-size)));

  @include mobile {
    max-inline-size: calc(100vw - 2 * var(--space-3));
  }
  overflow: visible;
  pointer-events: none;
  z-index: var(--z-sticky);
}

.board-controls-shell {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-inline-size: 100%;
  pointer-events: none;

  &.is-agent-open {
    z-index: 1;
  }
}

.board-controls-surface {
  position: relative;
  @include board-toolbar-shell;
  display: flex;
  align-items: center;
  min-inline-size: 0;
  max-inline-size: 100%;
  overflow: visible;
  pointer-events: auto;
  gap: var(--island-gap);

  @include desktop {
    min-inline-size: min(calc(26rem + var(--space-6)), calc(100dvw - 2 * (var(--space-4) + var(--control-icon-size))));
  }

  .is-agent-open & {
    z-index: 1;
  }
}

.board-controls-extra {
  min-inline-size: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--transition-standard),
    inline-size var(--duration-normal) var(--ease-emphasized),
    grid-template-rows var(--duration-normal) var(--ease-emphasized),
    margin var(--duration-normal) var(--ease-emphasized);

  &.is-open {
    opacity: 1;
    pointer-events: auto;
  }
}

.board-controls-extra__clip {
  min-inline-size: 0;
  min-block-size: 0;
  overflow: hidden;
}

.board-controls-extra__inner {
  display: flex;
  align-items: center;
  gap: var(--island-gap);
  min-inline-size: 0;
}

.board-controls .board-controls-more {
  flex: 0 0 auto;
  background: transparent;
  color: var(--text);

  svg {
    transition: transform var(--transition-standard);
  }

  &:hover {
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }

  &:active {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }

  &.is-open,
  &[aria-expanded='true'] {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
  }

  &.is-open svg {
    transform: rotate(180deg);
  }
}

.board-controls-agent {
  @include board-toolbar-shell;
  position: absolute;
  inset-inline-start: calc(100% + var(--island-gap));
  inset-block-start: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  transform: translateY(-50%);
  overflow: visible;
  pointer-events: auto;
  opacity: 1;
  transition: opacity var(--duration-fast) var(--ease-standard);

  &.is-morphed {
    opacity: 0;
    pointer-events: none;
  }
}

.board-controls-drawer {
  @include ui-clear-glass(var(--board-toolbar-surface));
  background-clip: padding-box;
  border: var(--ui-border);
  position: absolute;
  inset-block-end: calc(100% - var(--space-1));
  inset-inline-start: 50%;
  inline-size: min(26rem, calc(100dvw - 2 * var(--space-4)));
  translate: -50% 0;
  box-sizing: border-box;
  border-block-end: 0;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  overflow: hidden;
  transform-origin: 0 0;
  pointer-events: auto;

  &.is-morphing {
    z-index: 2;
    pointer-events: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .board-controls-agent,
  .board-controls-extra { transition: none; }
}

.board-controls__glyph {
  @include board-toolbar-glyph;
}

.board-controls {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  --board-control-size: var(--control-icon-size);
  gap: var(--island-gap);
  min-width: 0;
  pointer-events: auto;
  transition: opacity var(--transition-standard);

  .board-search {
    --compact-search-control-size: var(--board-control-size);
    --compact-search-glyph-size: var(--control-glyph);
    --compact-search-gap: var(--island-gap);
    --compact-search-inset: calc((var(--board-control-size) - var(--control-glyph)) / 2);
    flex: 1 1 auto;
    z-index: 2;
  }

  .board-controls-action {
    @include nest-item;
    flex: 0 0 var(--board-control-size);
    @include board-toolbar-control(var(--board-control-size));

    &:focus-visible {
      outline-offset: calc(-1 * var(--focus-ring-width));
    }
  }

  @include mobile {
    --board-control-size: var(--touch-target);

    .board-search {
      --compact-search-field-size: var(--space-16);
    }
  }

  @include desktop {
    .board-controls-extra {
      flex: 0 1 auto;
      inline-size: 0;
      margin-inline-start: calc(-1 * var(--island-gap));

      &.is-open {
        inline-size: var(--toolbar-open-width);
        margin-inline-start: 0;
      }
    }

    .board-controls-extra.is-open .board-controls-extra__clip {
      @include hide-scrollbar;
      overflow-x: auto;
      overscroll-behavior-inline: contain;
    }

    .board-controls-extra__inner { inline-size: max-content; }
  }

  @include mobile {
    flex-wrap: wrap;

    .board-controls-extra {
      display: grid;
      grid-template-rows: minmax(0, 0fr);
      order: 1;
      flex-basis: 100%;
      margin-block-start: calc(-1 * var(--island-gap));

      &.is-open {
        grid-template-rows: minmax(0, 1fr);
        margin-block-start: 0;
      }
    }

    .board-controls-extra__inner {
      flex-wrap: wrap;
      justify-content: center;

      .divider { display: none; }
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
    flex: 0 0 1px;
    block-size: var(--control-glyph);
    background: var(--ui-border-color);
  }
}

.board-menu {
  position: relative;
}

.board-menu__list {
  @include board-menu-surface;
  position: fixed;
  min-width: 220px;
  max-height: min(280px, calc(100vh - var(--space-6)));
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
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
}

.board-menu__option {
  @include board-menu-action;

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.board-menu__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--option-color);
}

@include ui-surface-motion(select-pop);

</style>
