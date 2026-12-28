<template>
  <Teleport v-if="launchReady" to="body">
    <button
      type="button"
      ref="dropButton"
      class="tasks-board-drop"
      :class="{ 'is-open': isOpen }"
      :style="dropStyle"
      :aria-expanded="isOpen"
      :aria-controls="islandId"
      @keydown.esc="onEscape"
      :aria-label="handleLabel"
      @click="toggle"
    >
      <ChevronDown :size="14" stroke-width="2.5" aria-hidden="true" />
    </button>

    <div
      v-show="isOpen || animating"
      class="tasks-board-bridge"
      :style="bridgeStyle"
      aria-hidden="true"
    />

    <aside
      v-show="isOpen || animating"
      :id="islandId"
      ref="island"
      :inert="!isOpen"
      class="tasks-board-island"
      :class="{ 'is-open': isOpen }"
      :style="islandStyle"
      @focusout="onIslandFocusOut"
      @keydown.esc="onEscape"
    >
      <div class="tasks-board-island__rail" role="tablist" aria-label="Доски задач">
        <button
          v-for="board in boards"
          :key="board.id"
          type="button"
          class="tasks-board-island__icon"
          :class="{ active: board.id === activeBoardId, shared: board.shared }"
          role="tab"
          :aria-selected="board.id === activeBoardId"
          :tabindex="board.id === tabStopId ? 0 : -1"
          @focus="focusedBoardId = board.id"
          @keydown="onBoardKeydown"
          :aria-label="board.name"
          :data-tooltip="board.name"
          data-tooltip-position="bottom"
          :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }"
          @click="onBoardClick(board.id)"
        >
          <span
            class="tasks-board-island__icon-mark"
            :style="{ color: board.markerColor || 'var(--color-accent)' }"
            aria-hidden="true"
          >
            <component
              :is="boardIconComponent(board.icon)"
              :size="16"
              :weight="boardIconWeight(board.id === activeBoardId)"
            />
            <RadioTower v-if="board.shared" class="tasks-board-island__live" :size="9" />
          </span>
        </button>
      </div>
    </aside>
  </Teleport>
</template>

<script setup lang="ts">
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import ChevronDown from 'lucide-vue-next/dist/esm/icons/chevron-down.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'

const DROP_H = 16
const GAP = 10

const { launchReady } = useLaunchGate()
const branchesStore = useBranchesStore()
const sharedSync = useSharedBoardSync()
const { hasAccess, pending: subscriptionPending } = useSubscriptionAccess()
const sharingAllowed = computed(() => !subscriptionPending.value && hasAccess.value)

const islandId = useId()
const dropButton = ref<HTMLButtonElement | null>(null)
const island = ref<HTMLElement | null>(null)
const focusedBoardId = ref<string | null>(null)
const isOpen = ref(false)
const animating = ref(false)
const headerBox = ref({ bottom: 0, centerX: 0, width: 0 })
let closeTimer = 0
let animTimer = 0

const boards = computed(() => branchesStore.boards.filter((board) => !board.shared || sharingAllowed.value))
const activeBoardId = computed(() => branchesStore.activeBoardId)
const activeBoard = computed(
  () => boards.value.find((board) => board.id === activeBoardId.value) || null
)
const tabStopId = computed(() => boards.value.find(board => board.id === focusedBoardId.value)?.id
  ?? activeBoard.value?.id ?? boards.value[0]?.id)
const handleLabel = computed(() =>
  isOpen.value
    ? `Свернуть доски (${activeBoard.value?.name || 'доска'})`
    : `Открыть доски (${activeBoard.value?.name || 'доска'})`
)

const dropStyle = computed(() => {
  const box = headerBox.value
  if (!box.width) return { top: '0px', left: '50%' }
  return {
    top: `${Math.round(box.bottom) - 1}px`,
    left: `${Math.round(box.centerX)}px`,
  }
})

const bridgeStyle = computed(() => {
  const box = headerBox.value
  if (!box.width) return { top: '0px', left: '50%' }
  return {
    top: `${Math.round(box.bottom) + DROP_H - 1}px`,
    left: `${Math.round(box.centerX)}px`,
    height: `${GAP + 2}px`,
  }
})

const islandStyle = computed(() => {
  const box = headerBox.value
  if (!box.width) return { top: '0px', left: '50%' }
  return {
    top: `${Math.round(box.bottom) + DROP_H + GAP - 1}px`,
    left: `${Math.round(box.centerX)}px`,
  }
})

function syncHeaderBox() {
  if (!import.meta.client) return
  const header = document.querySelector('.header') as HTMLElement | null
  if (!header) return
  const rect = header.getBoundingClientRect()
  headerBox.value = {
    bottom: rect.bottom,
    centerX: rect.left + rect.width / 2,
    width: rect.width,
  }
}

function open() {
  if (closeTimer) {
    window.clearTimeout(closeTimer)
    closeTimer = 0
  }
  syncHeaderBox()
  focusedBoardId.value = activeBoard.value?.id ?? boards.value[0]?.id ?? null
  animating.value = true
  isOpen.value = true
  if (animTimer) window.clearTimeout(animTimer)
  animTimer = window.setTimeout(() => {
    animating.value = false
  }, 580)
}

function closeImmediately(restoreFocus = false) {
  if (closeTimer) window.clearTimeout(closeTimer)
  closeTimer = 0
  if (!isOpen.value) return
  if (restoreFocus && island.value?.contains(document.activeElement)) {
    dropButton.value?.focus({ preventScroll: true })
  }
  isOpen.value = false
  animating.value = true
  if (animTimer) window.clearTimeout(animTimer)
  animTimer = window.setTimeout(() => {
    animating.value = false
  }, 580)
}

function close() {
  if (closeTimer) window.clearTimeout(closeTimer)
  closeTimer = window.setTimeout(() => closeImmediately(), 100)
}

function toggle() {
  if (isOpen.value) {
    closeImmediately(true)
    return
  }
  open()
}

function onEscape(event: KeyboardEvent) {
  if (!isOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  closeImmediately(true)
}

function onBoardKeydown(event: KeyboardEvent) {
  const tabs = Array.from(island.value?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [])
  const index = tabs.indexOf(event.currentTarget as HTMLButtonElement)
  if (index < 0 || !tabs.length) return
  let nextIndex: number
  switch (event.key) {
    case 'ArrowLeft': nextIndex = (index - 1 + tabs.length) % tabs.length; break
    case 'ArrowRight': nextIndex = (index + 1) % tabs.length; break
    case 'Home': nextIndex = 0; break
    case 'End': nextIndex = tabs.length - 1; break
    default: return
  }
  event.preventDefault()
  event.stopPropagation()
  const next = tabs[nextIndex]!
  next.focus({ preventScroll: true })
  next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
}

function onIslandFocusOut(event: FocusEvent) {
  const root = event.currentTarget as HTMLElement | null
  const next = event.relatedTarget as Node | null
  if (root && next && root.contains(next)) return
  if (dropButton.value && next && dropButton.value.contains(next)) return
  close()
}

async function onBoardClick(boardId: string) {
  if (boardId === activeBoardId.value) {
    toggle()
    return
  }

  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  if (board.shared) {
    if (!sharingAllowed.value) return
    await sharedSync.openSharedBoard(boardId)
  } else {
    branchesStore.setActiveBoard(boardId)
  }
  closeImmediately(true)
}

onMounted(() => {
  syncHeaderBox()
  window.addEventListener('resize', syncHeaderBox)
  window.addEventListener('scroll', syncHeaderBox, true)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncHeaderBox)
  window.removeEventListener('scroll', syncHeaderBox, true)
  if (closeTimer) window.clearTimeout(closeTimer)
  if (animTimer) window.clearTimeout(animTimer)
})
</script>

<style scoped lang="scss">
.tasks-board-drop {
  position: fixed;
  z-index: calc(var(--z-modal) - 1);
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 16px;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0 0 var(--radius-full) var(--radius-full);
  background: var(--glass-surface);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  color: var(--color-text-secondary);
  cursor: pointer;
  transform: translateX(-50%);
  
  box-shadow:
    inset 1px 0 0 var(--ui-border-color),
    inset -1px 0 0 var(--ui-border-color),
    inset 0 -1px 0 var(--ui-border-color);
  transition:
    color var(--transition-standard),
    background var(--transition-standard);

  &:hover,
  &:focus-visible,
  &.is-open {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 8%, var(--glass-surface));
  }

  &:active {
    transform: translateX(-50%) scale(0.96);
  }

  &::after {
    position: absolute;
    inset: calc((var(--touch-target) - 100%) / -2);
    content: '';
  }

  :deep(svg) {
    display: block;
    flex: 0 0 auto;
    margin-top: 0;
    transition: transform var(--duration-emphasized) var(--ease-emphasized);
  }

  &.is-open :deep(svg) {
    transform: rotate(180deg);
  }
}

.tasks-board-bridge {
  position: fixed;
  z-index: calc(var(--z-modal) - 1);
  width: 48px;
  transform: translateX(-50%);
  pointer-events: auto;
}

.tasks-board-island {
  position: fixed;
  z-index: calc(var(--z-modal) - 1);
  display: flex;
  justify-content: center;
  width: max-content;
  max-width: min(92vw, 420px);
  transform: translateX(-50%);
  pointer-events: none;
}

.tasks-board-island__rail {
  --nest-radius: var(--radius-lg);
  --nest-pad: var(--space-2);
  --radius-nested: max(0px, calc(var(--nest-radius) - var(--nest-pad)));
  box-sizing: border-box;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  width: max-content;
  max-width: min(92vw, 420px);
  min-height: calc(var(--space-10) + var(--space-3));
  padding: var(--space-1);
  overflow-x: auto;
  overflow-y: hidden;
  border: var(--ui-border);
  border-radius: var(--radius-lg);
  background: var(--glass-surface);
  -webkit-backdrop-filter: var(--glass-filter);
  backdrop-filter: var(--glass-filter);
  opacity: 0;
  transform: translateY(calc(-1 * var(--space-2))) scale(0.72);
  transform-origin: 50% 0%;
  pointer-events: none;
  transition:
    opacity var(--duration-emphasized) var(--ease-emphasized),
    transform var(--duration-emphasized) var(--ease-emphasized);

  .is-open & {
    opacity: 1;
    transform: translateY(0) scale(1);
    pointer-events: auto;
  }
}

.tasks-board-island__icon {
  @include nest-item;
  position: relative;
  box-sizing: border-box;
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--board-mark, var(--color-text-secondary));
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }

  &.active {
    background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 18%, transparent);
    color: var(--board-mark, var(--color-accent));
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--board-mark, var(--color-accent)) 35%, transparent);
  }

  &.shared:not(.active) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 22%, transparent);
  }
}

.tasks-board-island__icon-mark {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}

.tasks-board-island__live {
  position: absolute;
  right: -5px;
  bottom: -4px;
  color: var(--color-accent);
}

@media (prefers-reduced-motion: reduce) {
  .tasks-board-drop :deep(svg),
  .tasks-board-island__rail {
    transition-duration: 1ms !important;
  }
}
</style>
