<template>
  <Panel position="top-right">
    <div ref="rootRef" class="board-tabs-shell">
      <div class="board-tabs-surface">
        <div class="board-tabs" role="tablist" aria-label="Доски">
          <button
            v-for="board in boards"
            :key="board.id"
            type="button"
            class="board-tabs__icon"
            :class="{ active: board.id === activeBoardId, shared: board.shared }"
            role="tab"
            :aria-selected="board.id === activeBoardId"
            :aria-label="board.name"
            :data-tooltip="board.name"
            data-tooltip-position="left"
            :style="{ '--board-mark': board.markerColor || 'var(--color-accent)' }"
            @click="onBoardClick(board.id)"
          >
            <span
              class="board-tabs__icon-mark"
              :style="{ color: board.markerColor || 'var(--color-accent)' }"
              aria-hidden="true"
            >
              <component
                :is="boardIconComponent(board.icon)"
                :size="16"
                :weight="boardIconWeight(board.id === activeBoardId)"
              />
              <RadioTower v-if="board.shared" class="board-tabs__live" :size="9" />
            </span>
          </button>

          <button
            v-if="canAdd"
            type="button"
            class="board-tabs__add"
            data-tooltip="Новая доска"
            data-tooltip-position="left"
            aria-label="Новая доска"
            @click="openCreate"
          >
            <Plus :size="14" />
          </button>
        </div>
      </div>

      <Teleport to="body">
        <Transition name="board-tabs-pop">
          <div
            v-if="actionsOpen"
            ref="actionsRef"
            class="board-tabs-actions"
            :style="actionsStyle"
            role="menu"
            :aria-label="activeBoard?.name || 'Доска'"
          >
            <button type="button" class="board-tabs-actions__item" role="menuitem" @click="startEditActive">
              <PenSquare :size="14" />
              Изменить
            </button>
            <button type="button" class="board-tabs-actions__item" role="menuitem" @click="shareActive">
              <Share2 :size="14" />
              {{ activeBoard?.shared ? 'Код доступа' : 'Поделиться' }}
            </button>
            <button type="button" class="board-tabs-actions__item" role="menuitem" @click="openJoin">
              <Link2 :size="14" />
              По коду
            </button>
            <button
              v-if="boards.length > 1"
              type="button"
              class="board-tabs-actions__item is-danger"
              role="menuitem"
              @click="removeActive"
            >
              <Trash2 :size="14" />
              {{ activeBoard?.shared && activeBoard?.role === 'member' ? 'Покинуть' : 'Удалить' }}
            </button>
          </div>
        </Transition>
      </Teleport>

      <AppModal
        v-if="createOpen"
        title="Новая доска"
        as-form
        size="sm"
        allow-overflow
        :close-on-backdrop="false"
        @close="closeCreate"
        @submit="submitCreate"
      >
        <div class="board-setup">
          <div
            class="board-setup__preview"
            :style="{ '--board-mark': createColor || 'var(--color-accent)' }"
          >
            <span class="board-setup__mark" aria-hidden="true">
              <component
                :is="boardIconComponent(createIcon)"
                :size="28"
                :weight="boardIconWeight(true)"
              />
            </span>
            <div class="board-setup__preview-copy">
              <strong>{{ createName.trim() || 'Без названия' }}</strong>
              <em>Иконка и цвет появятся во вкладках справа</em>
            </div>
          </div>
          <AppFormField label="Название" for-id="board-create-name">
            <AppInput
              id="board-create-name"
              v-model="createName"
              placeholder="Например: Продукт, Учёба, Здоровье"
              maxlength="48"
            />
          </AppFormField>
          <AppFormField label="Иконка">
            <AppIconPicker v-model="createIcon" />
          </AppFormField>
          <AppFormField label="Цвет маркера">
            <AppCustomColorPicker v-model="createColor" label="Цвет маркера" compact />
          </AppFormField>
        </div>
        <template #footer>
          <div class="board-edit__footer">
            <AppButton type="button" variant="secondary" @click="closeCreate">
              Отмена
            </AppButton>
            <AppButton type="submit" variant="primary" :disabled="!createName.trim()">
              Создать
            </AppButton>
          </div>
        </template>
      </AppModal>

      <AppModal
        v-if="editingBoard"
        title="Доска"
        as-form
        size="sm"
        allow-overflow
        :close-on-backdrop="false"
        @close="editingBoardId = null"
        @submit="saveEdit"
      >
        <div class="board-setup">
          <div
            class="board-setup__preview"
            :style="{ '--board-mark': editColor || 'var(--color-accent)' }"
          >
            <span class="board-setup__mark" aria-hidden="true">
              <component
                :is="boardIconComponent(editIcon)"
                :size="28"
                :weight="boardIconWeight(true)"
              />
            </span>
            <div class="board-setup__preview-copy">
              <strong>{{ editName.trim() || 'Без названия' }}</strong>
              <em>Так доска выглядит в переключателе</em>
            </div>
          </div>
          <AppFormField label="Название" for-id="board-tab-name">
            <AppInput
              id="board-tab-name"
              v-model="editName"
              placeholder="Название доски"
              maxlength="48"
            />
          </AppFormField>
          <AppFormField label="Иконка">
            <AppIconPicker v-model="editIcon" />
          </AppFormField>
          <AppFormField label="Цвет маркера">
            <AppCustomColorPicker v-model="editColor" label="Цвет маркера" compact />
          </AppFormField>
        </div>
        <template #footer>
          <div class="board-edit__footer">
            <AppButton type="button" variant="secondary" @click="editingBoardId = null">
              Отмена
            </AppButton>
            <AppButton type="submit" variant="primary" :disabled="!editName.trim()">
              Сохранить
            </AppButton>
          </div>
        </template>
      </AppModal>

      <AppModal
        v-if="shareBoardId"
        title="Совместный доступ"
        size="sm"
        @close="shareBoardId = null"
      >
        <div class="board-share">
          <p class="board-share__text">
            Доска хранится на сервере. Отправьте код другу — он добавит её во вкладки
            и сможет править вместе с вами.
          </p>
          <div class="board-share__code">
            <code>{{ shareCode || '…' }}</code>
            <AppButton
              type="button"
              variant="secondary"
              :disabled="!shareCode"
              @click="copyShareCode"
            >
              Копировать
            </AppButton>
          </div>
          <AppButton
            v-if="shareRole === 'owner'"
            type="button"
            variant="danger"
            @click="disableShare"
          >
            Закрыть доступ
          </AppButton>
        </div>
      </AppModal>

      <AppModal
        v-if="joinOpen"
        title="Присоединиться"
        as-form
        size="sm"
        @close="joinOpen = false"
        @submit="submitJoin"
      >
        <AppFormField label="Код приглашения" for-id="board-join-code">
          <AppInput
            id="board-join-code"
            v-model="joinCode"
            placeholder="Код приглашения"
            maxlength="40"
          />
        </AppFormField>
        <template #footer>
          <div class="board-edit__footer">
            <AppButton type="button" variant="secondary" @click="joinOpen = false">
              Отмена
            </AppButton>
            <AppButton type="submit" variant="primary" :disabled="!joinCode.trim()">
              Войти
            </AppButton>
          </div>
        </template>
      </AppModal>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { Panel } from '@vue-flow/core'
import { Link2, PenSquare, Plus, RadioTower, Share2, Trash2 } from 'lucide-vue-next'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const { success, error: notifyError } = useNotification()
const sharedSync = useSharedBoardSync()

const rootRef = ref<HTMLElement | null>(null)
const actionsRef = ref<HTMLElement | null>(null)
const actionsOpen = ref(false)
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
const shareRole = ref<'owner' | 'member' | undefined>()
const joinOpen = ref(false)
const joinCode = ref('')

const boards = computed(() => branchesStore.boards)
const activeBoardId = computed(() => branchesStore.activeBoardId)
const canAdd = computed(() => branchesStore.canAddBoard())
const activeBoard = computed(
  () => boards.value.find((board) => board.id === activeBoardId.value) || null
)
const editingBoard = computed(() =>
  boards.value.find((board) => board.id === editingBoardId.value) || null
)

function updateActionsPosition() {
  const root = rootRef.value
  if (!root || !actionsOpen.value) return
  const rect = root.getBoundingClientRect()
  const gap = 8
  const width = 180
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left - width - gap))
  actionsStyle.value = {
    left: `${left}px`,
    top: `${Math.max(12, rect.top)}px`,
    width: `${width}px`,
    zIndex: 'calc(var(--z-modal) + 20)',
  }
}

function openActions() {
  actionsOpen.value = true
  nextTick(updateActionsPosition)
}

function closeActions() {
  actionsOpen.value = false
}

function onBoardClick(boardId: string) {
  if (boardId === activeBoardId.value) {
    if (actionsOpen.value) closeActions()
    else openActions()
    return
  }
  closeActions()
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
  })
  if (!board) return
  createOpen.value = false
  success('Доска создана')
}

function startEdit(boardId: string) {
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  editingBoardId.value = board.id
  editName.value = board.name
  editIcon.value = board.icon || 'folder-kanban'
  editColor.value = board.markerColor || '#d6d6d6'
  closeActions()
}

function startEditActive() {
  if (!activeBoardId.value) return
  startEdit(activeBoardId.value)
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
    board.shared && board.role === 'member'
      ? `Покинуть доску «${board.name}»?`
      : `Удалить доску «${board.name}»?`
  )
  if (!ok) return
  if (board.shared) {
    const stopped = await sharedSync.stopSharing(boardId)
    if (!stopped) return
    if (board.role === 'member') {
      closeActions()
      return
    }
  }
  branchesStore.deleteBoard(boardId)
  closeActions()
}

async function removeActive() {
  if (!activeBoardId.value) return
  await removeBoard(activeBoardId.value)
}

async function onShare(boardId: string) {
  closeActions()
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
  if (!shared) return
  shareBoardId.value = boardId
  shareCode.value = shared.inviteCode || ''
  shareRole.value = 'owner'
}

async function shareActive() {
  if (!activeBoardId.value) return
  await onShare(activeBoardId.value)
}

async function copyShareCode() {
  if (!shareCode.value || !import.meta.client) return
  try {
    await navigator.clipboard.writeText(shareCode.value)
    success('Код скопирован')
  } catch {
    notifyError('Не удалось скопировать код')
  }
}

async function disableShare() {
  if (!shareBoardId.value) return
  const ok = await confirm('Закрыть общий доступ? Участники потеряют доску.')
  if (!ok) return
  await sharedSync.stopSharing(shareBoardId.value)
  shareBoardId.value = null
}

function openJoin() {
  closeActions()
  joinCode.value = ''
  joinOpen.value = true
}

async function submitJoin() {
  const code = joinCode.value.trim()
  if (!code) return
  const board = await sharedSync.joinBoard(code)
  if (!board) return
  joinOpen.value = false
  joinCode.value = ''
}

function handlePointerDown(event: PointerEvent) {
  const target = event.target as Node
  if (rootRef.value?.contains(target) || actionsRef.value?.contains(target)) return
  closeActions()
}

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  window.addEventListener('resize', updateActionsPosition)
  window.addEventListener('scroll', updateActionsPosition, true)
  sharedSync.start()
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handlePointerDown)
  window.removeEventListener('resize', updateActionsPosition)
  window.removeEventListener('scroll', updateActionsPosition, true)
  sharedSync.stop()
})
</script>

<style scoped lang="scss">
:global(.vue-flow__panel.top.right:has(.board-tabs-shell)) {
  /* Vertically center on the right edge, same inset as navbar rail. */
  top: 50% !important;
  right: var(--space-3) !important;
  bottom: auto !important;
  margin: 0 !important;
  transform: translateY(-50%);
  overflow: visible;
  pointer-events: none;
  z-index: 10;
}

.board-tabs-shell {
  position: relative;
  pointer-events: auto;
  transform: none;
}

.board-tabs-surface {
  @include glass;
  @include nest-shell(var(--border-radius-pill), 6px);
  overflow: visible;
  background: var(--glass-surface);
  backdrop-filter: var(--glass-filter);
  -webkit-backdrop-filter: var(--glass-filter);
}

.board-tabs {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: 2px;
}

.board-tabs__icon,
.board-tabs__add {
  @include nest-item;
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  margin: 0;
  padding: 0;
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
  @include surface-panel;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: grid;
  gap: 2px;
  padding: var(--space-1);
}

.board-tabs-actions__item {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-10);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }

  &:active {
    background: color-mix(in srgb, var(--color-accent) 14%, transparent);
  }

  &.is-danger {
    color: var(--color-danger, #e25555);
  }
}

.board-setup {
  display: grid;
  gap: var(--space-4);
}

.board-setup__preview {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  padding: var(--space-3);
  border: var(--ui-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 10%, var(--color-surface-1));
  box-shadow: var(--shadow-xs);
}

.board-setup__mark {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: var(--space-12);
  height: var(--space-12);
  border-radius: max(0px, calc(var(--radius-md) - var(--space-3)));
  background: color-mix(in srgb, var(--board-mark, var(--color-accent)) 18%, transparent);
  color: var(--board-mark, var(--color-accent));
}

.board-setup__preview-copy {
  display: grid;
  gap: 2px;
  min-width: 0;

  strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-primary);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    text-wrap: balance;
  }

  em {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    font-style: normal;
    text-wrap: pretty;
  }
}

.board-edit__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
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

.board-tabs-pop-enter-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.board-tabs-pop-leave-active {
  transition:
    opacity 150ms var(--ease-standard),
    transform 150ms var(--ease-standard);
}

.board-tabs-pop-enter-from,
.board-tabs-pop-leave-to {
  opacity: 0;
  transform: translateX(6px) scale(0.98);
}

@include mobile {
  .board-tabs__icon,
  .board-tabs__add {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
</style>
