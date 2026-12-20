<template>
  <Panel v-if="launchReady" position="top-right">
    <div ref="rootRef" class="board-tabs-shell">
      <div class="board-tabs-surface">
        <div class="board-tabs" role="tablist" aria-label="Доски">
          <AppButton variant="ghost" icon-only v-for="board in boards" :key="board.id" type="button" class="board-tabs__icon"
            :class="{ active: board.id === activeBoardId, shared: board.shared }" role="tab"
            :aria-selected="board.id === activeBoardId"
            aria-haspopup="menu"
            :aria-expanded="actionsBoardId === board.id"
            :aria-controls="actionsBoardId === board.id ? 'board-tabs-actions' : undefined"
            :aria-label="board.name" :data-tooltip="board.name"
            data-tooltip-position="left" :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }"
            @click="onBoardClick(board.id)"
            @contextmenu.prevent.stop="openActions($event, board.id)"
            @keydown="onBoardTabKeydown($event, board.id)">
            <span class="board-tabs__icon-mark" :style="{ color: board.markerColor || 'var(--color-accent)' }"
              aria-hidden="true">
              <component :is="boardIconComponent(board.icon)" class="board-tabs__glyph"
                :weight="boardIconWeight(board.id === activeBoardId)" />
              <RadioTower v-if="board.shared" class="board-tabs__live" :size="9" />
            </span>
          </AppButton>

          <AppButton variant="ghost" icon-only v-if="canAdd" type="button" class="board-tabs__add" data-tooltip="Новая доска"
            data-tooltip-position="left" aria-label="Новая доска" @click="openCreate">
            <Plus class="board-tabs__glyph" />
          </AppButton>
        </div>
      </div>

      <Teleport to="body">
        <Transition name="board-tabs-pop">
          <div v-if="actionsOpen" id="board-tabs-actions" ref="actionsRef" class="board-tabs-actions" :style="actionsStyle" role="menu"
            :aria-label="actionsBoard?.name || 'Доска'" @keydown="handleMenuKeydown">
            <button type="button" class="board-tabs-actions__item" role="menuitem" @click="editFromMenu">
              <PenSquare :size="14" />
              Изменить
            </button>
            <button v-if="actionsBoard?.role === 'owner' || !actionsBoard?.shared" type="button"
              class="board-tabs-actions__item" role="menuitem" @click="shareFromMenu">
              <Share2 :size="14" />
              {{ actionsBoard?.shared ? 'Доступ' : 'Поделиться' }}
            </button>
            <button v-if="actionsBoardId === activeBoardId" type="button" class="board-tabs-actions__item"
              role="menuitem" @click="exportBoardPng">
              <ImageDown :size="14" />
              Экспорт в PNG
            </button>
            <button v-if="boards.length > 1" type="button" class="board-tabs-actions__item is-danger" role="menuitem"
              @click="removeFromMenu">
              <Trash2 :size="14" />
              {{ actionsBoard?.shared && actionsBoard?.role !== 'owner' ? 'Покинуть' : 'Удалить' }}
            </button>
          </div>
        </Transition>
      </Teleport>

      <AppModal v-if="createOpen" title="Новая доска" as-form editor :editor-icon="LayoutDashboard" size="md" :close-on-backdrop="false"
        @close="closeCreate" @submit="submitCreate">
        <div class="board-editor">
          <AppFormField label="Название" for-id="board-create-name" :required="true">
            <div class="board-editor__identity" :style="{ '--board-mark': createColor || 'var(--color-accent)' }">
              <span class="board-editor__mark" aria-hidden="true">
                <component :is="boardIconComponent(createIcon)" :size="20" :weight="boardIconWeight(true)" />
              </span>
              <AppInput id="board-create-name" v-model="createName" size="md" placeholder="Название доски"
                required maxlength="48" />
            </div>
          </AppFormField>
          <BoardEditorAppearance v-model:icon="createIcon" v-model:color="createColor" />
        </div>
        <template #footer>
          <div class="modal-actions">
            <AppButton size="md" type="button" variant="secondary" @click="closeCreate">
              Отмена
            </AppButton>
            <AppButton size="md" type="submit" variant="primary" :disabled="!createName.trim()">
              Создать
            </AppButton>
          </div>
        </template>
      </AppModal>

      <AppModal v-if="editingBoard" title="Изменить доску" as-form editor :editor-icon="LayoutDashboard" size="md" :close-on-backdrop="false"
        @close="editingBoardId = null" @submit="saveEdit">
        <div class="board-editor">
          <AppFormField label="Название" for-id="board-tab-name" :required="true">
            <div class="board-editor__identity" :style="{ '--board-mark': editColor || 'var(--color-accent)' }">
              <span class="board-editor__mark" aria-hidden="true">
                <component :is="boardIconComponent(editIcon)" :size="20" :weight="boardIconWeight(true)" />
              </span>
              <AppInput id="board-tab-name" v-model="editName" size="md" placeholder="Название доски"
                required maxlength="48" />
            </div>
          </AppFormField>
          <BoardEditorAppearance v-model:icon="editIcon" v-model:color="editColor" />
        </div>
        <template #footer>
          <div class="modal-actions">
            <AppButton size="md" type="button" variant="secondary" @click="editingBoardId = null">
              Отмена
            </AppButton>
            <AppButton size="md" type="submit" variant="primary" :disabled="!editName.trim()">
              Сохранить
            </AppButton>
          </div>
        </template>
      </AppModal>

      <BoardAccessModal v-if="sharingAllowed && shareBoardId" :board-id="shareBoardId" :invite-code="shareCode" :role="shareRole"
        @close="shareBoardId = null" />
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core'
import LayoutDashboard from 'lucide-vue-next/dist/esm/icons/layout-dashboard.js'
import PenSquare from 'lucide-vue-next/dist/esm/icons/square-pen.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import RadioTower from 'lucide-vue-next/dist/esm/icons/radio-tower.js'
import Share2 from 'lucide-vue-next/dist/esm/icons/share-2.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import ImageDown from 'lucide-vue-next/dist/esm/icons/image-down.js'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const { launchReady } = useLaunchGate()
const branchesStore = useBranchesStore()
const uiStore = useUIStore()
const { confirm } = useConfirm()
const { error: notifyError, success } = useNotification()
const sharedSync = useSharedBoardSync()
const { hasAccess, pending: subscriptionPending } = useSubscriptionAccess()
const sharingAllowed = computed(() => !subscriptionPending.value && hasAccess.value)

const rootRef = ref<HTMLElement | null>(null)
const actionsRef = ref<HTMLElement | null>(null)
const actionsBoardId = ref<string | null>(null)
const actionsAnchor = shallowRef<HTMLElement | null>(null)
const actionsStyle = ref<Record<string, string>>({})
const createOpen = ref(false)
const createName = ref('')
const createIcon = ref('folder-kanban')
const createColor = ref('#d6d6d6')
const editingBoardId = ref<string | null>(null)
const editName = ref('')
const editIcon = ref('folder-kanban')
const editColor = ref('#d6d6d6')
const shareBoardId = ref<string | null>(null)
const shareCode = ref('')
const shareRole = ref<'owner' | undefined>()

const boards = computed(() =>
  branchesStore.boards.filter((board) => {
    
    if (!board.shared) return true
    return sharingAllowed.value && (board.role === 'owner' || board.role === 'editor' || board.role === 'viewer' || board.role === 'copy')
  })
)
const activeBoardId = computed(() => branchesStore.activeBoardId)
const canAdd = computed(() => branchesStore.canAddBoard())
const actionsBoard = computed(
  () => boards.value.find((board) => board.id === actionsBoardId.value) || null
)
const actionsOpen = computed(() => Boolean(actionsBoard.value))
const editingBoard = computed(() =>
  boards.value.find((board) => board.id === editingBoardId.value) || null
)

function updateActionsPosition() {
  const anchor = actionsAnchor.value
  if (!anchor || !actionsOpen.value) return
  const rect = anchor.getBoundingClientRect()
  const edge = 12
  const gap = 8
  const width = Math.min(196, window.innerWidth - edge * 2)
  const height = Math.min(actionsRef.value?.scrollHeight ?? 176, window.innerHeight - edge * 2)
  const preferredLeft = rect.left - width - gap
  const left = preferredLeft >= edge ? preferredLeft : Math.max(edge, Math.min(rect.right + gap, window.innerWidth - edge - width))
  actionsStyle.value = {
    left: `${left}px`,
    top: `${Math.max(edge, Math.min(rect.top, window.innerHeight - edge - height))}px`,
    width: `${width}px`,
    maxHeight: `${window.innerHeight - edge * 2}px`,
    zIndex: 'var(--z-dropdown)',
  }
}

function openActions(event: MouseEvent | KeyboardEvent, boardId: string) {
  if (!(event.currentTarget instanceof HTMLElement)) return
  actionsAnchor.value = event.currentTarget
  actionsBoardId.value = boardId
  updateActionsPosition()
  nextTick(() => {
    updateActionsPosition()
    actionsRef.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  })
}

function onBoardTabKeydown(event: KeyboardEvent, boardId: string) {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
  event.preventDefault()
  event.stopPropagation()
  openActions(event, boardId)
}

const emit = defineEmits<{
  (e: 'export-png'): void
}>()

function closeActions(restoreFocus = false) {
  const anchor = actionsAnchor.value
  actionsBoardId.value = null
  actionsAnchor.value = null
  if (restoreFocus && anchor?.isConnected) anchor.focus()
}

function exportBoardPng() {
  closeActions(true)
  emit('export-png')
}

function onBoardClick(boardId: string) {
  closeActions()
  if (boardId !== activeBoardId.value) void switchBoard(boardId)
}

async function switchBoard(boardId: string) {
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  if (board.shared) {
    if (!sharingAllowed.value) return
    await sharedSync.openSharedBoard(boardId)
    return
  }
  branchesStore.setActiveBoard(boardId)
}

function openCreate() {
  if (!canAdd.value) return
  closeActions()
  createName.value = ''
  createIcon.value = 'folder-kanban'
  createColor.value = '#d6d6d6'
  createOpen.value = true
}

function closeCreate() {
  createOpen.value = false
}

function submitCreate() {
  const name = createName.value.trim()
  if (!name) return
  const board = branchesStore.addBoard({
    name,
    icon: createIcon.value,
    markerColor: createColor.value,
  }, { claimUnlinked: false })
  if (!board) return
  createOpen.value = false
  success('Доска создана')
}

function startEdit(boardId: string) {
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  closeActions(true)
  editingBoardId.value = board.id
  editName.value = board.name
  editIcon.value = board.icon || 'folder-kanban'
  editColor.value = board.markerColor || '#d6d6d6'
}

function editFromMenu() {
  if (actionsBoardId.value) startEdit(actionsBoardId.value)
}

function saveEdit() {
  if (!editingBoardId.value || !editName.value.trim()) return
  branchesStore.updateBoard(editingBoardId.value, {
    name: editName.value,
    icon: editIcon.value,
    markerColor: editColor.value,
  })
  editingBoardId.value = null
}

async function removeBoard(boardId: string) {
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  const ok = await confirm(
    board.shared && board.role !== 'owner'
      ? `Покинуть доску «${board.name}»?`
      : `Удалить доску «${board.name}»?`
  )
  if (!ok) return
  if (board.shared) {
    if (!sharingAllowed.value) return
    const stopped = await sharedSync.stopSharing(boardId)
    if (!stopped) return
    if (board.role !== 'owner') {
      closeActions()
      return
    }
  }
  branchesStore.deleteBoard(boardId)
  closeActions()
}

async function removeFromMenu() {
  const boardId = actionsBoardId.value
  if (!boardId) return
  closeActions(true)
  await removeBoard(boardId)
}

async function onShare(boardId: string) {
  closeActions(true)
  if (!sharingAllowed.value) {
    uiStore.setActiveNav('friends')
    return
  }
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  if (board.shared) {
    if (board.role !== 'owner' || !board.inviteCode) {
      notifyError('Код доступа видит только владелец доски')
      return
    }
    shareBoardId.value = boardId
    shareCode.value = board.inviteCode
    shareRole.value = board.role
    return
  }
  const shared = await sharedSync.shareBoard(boardId)
  if (!shared || !sharingAllowed.value) return
  shareBoardId.value = boardId
  shareCode.value = shared.inviteCode || ''
  shareRole.value = 'owner'
}

async function shareFromMenu() {
  if (actionsBoardId.value) await onShare(actionsBoardId.value)
}

function handlePointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (rootRef.value?.contains(target) || actionsRef.value?.contains(target)) return
  closeActions()
}

function handleMenuKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab') {
    closeActions(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  event.stopPropagation()
  const items = Array.from(actionsRef.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
  if (!items.length) return
  const current = items.indexOf(document.activeElement as HTMLElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
  items[next]?.focus()
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !actionsOpen.value) return
  event.preventDefault()
  closeActions(true)
}

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', updateActionsPosition)
  window.addEventListener('scroll', updateActionsPosition, true)
})

watch(sharingAllowed, (allowed) => {
  if (allowed) {
    sharedSync.start()
    return
  }
  shareBoardId.value = null
  shareCode.value = ''
  closeActions()
  sharedSync.stop()
}, { immediate: true })

onBeforeUnmount(() => {
  closeActions()
  document.removeEventListener('pointerdown', handlePointerDown)
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', updateActionsPosition)
  window.removeEventListener('scroll', updateActionsPosition, true)
  
  
})
</script>

<style scoped lang="scss">
:global(.vue-flow__panel.top.right:has(.board-tabs-shell)) {

  top: 50% !important;
  right: var(--space-3) !important;
  bottom: auto !important;
  margin: 0 !important;
  transform: translateY(-50%);
  overflow: visible;
  pointer-events: none;
  z-index: var(--z-sticky);
}

.board-tabs-shell {
  position: relative;
  pointer-events: auto;
  transform: none;
}

.board-tabs-surface {
  position: relative;
  @include board-toolbar-shell;
  max-block-size: calc(100dvh - var(--app-header-stack, var(--space-16)) - var(--space-8));
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  @include hide-scrollbar;
}

.board-tabs {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: var(--island-gap);
}

.board-tabs__glyph {
  @include board-toolbar-glyph;
}

.board-tabs__icon,
.board-tabs__add {
  @include nest-item;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  @include board-toolbar-control;
  margin: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }

  &:active:not(:disabled) {
    transform: scale(0.96);
  }
}

.board-tabs__icon {
  color: var(--board-mark, var(--color-text-secondary));

  &.active {
    background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 18%, transparent);
    color: var(--board-mark, var(--color-accent));
  }

  &.shared:not(.active) {
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--board-mark, var(--color-accent)) 35%, transparent);
  }
}

.board-tabs__icon-mark {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}

.board-tabs__live {
  position: absolute;
  right: -5px;
  bottom: -4px;
  color: var(--color-accent);
}

.board-tabs-actions {
  @include board-menu-surface;
  position: fixed;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.board-tabs-actions__item {
  @include board-menu-action;

  &.is-danger {
    --menu-action-tint: var(--color-error);
    color: var(--color-error);
  }
}

.board-editor {
  display: grid;
  gap: var(--form-field-gap);
  min-inline-size: 0;
}

.board-editor__identity {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
}

.board-editor__mark {
  display: grid;
  place-items: center;
  inline-size: var(--control-height-md);
  block-size: var(--control-height-md);
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--board-mark) 15%, transparent);
  color: var(--board-mark);
}

.board-share {
  display: grid;
  gap: var(--space-4);
}

.board-share__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.board-share__code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);

  code {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--color-surface-2);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
    font-size: var(--text-sm);
  }
}

@include ui-surface-motion(board-tabs-pop);

@include mobile {

  .board-tabs__icon,
  .board-tabs__add {
    @include board-toolbar-control(var(--touch-target));
  }
}
</style>
