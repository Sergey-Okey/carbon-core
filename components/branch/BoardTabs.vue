<template>
  <Panel position="top-right">
    <div ref="rootRef" class="board-tabs-shell">
      <div class="board-tabs-surface">
        <div class="board-tabs" role="tablist" aria-label="Доски">
          <button
            v-for="board in boards"
            :key="board.id"
            type="button"
            class="board-tabs__dot"
            :class="{ active: board.id === activeBoardId }"
            role="tab"
            :aria-selected="board.id === activeBoardId"
            :aria-label="board.name"
            :data-tooltip="board.name"
            data-tooltip-position="left"
            @click="onDotClick(board.id)"
          >
            <span class="board-tabs__mark" aria-hidden="true" />
          </button>

          <button
            v-if="canAdd"
            type="button"
            class="board-tabs__add"
            data-tooltip="Новая доска"
            data-tooltip-position="left"
            aria-label="Новая доска"
            @click="addBoard"
          >
            <Plus :size="14" />
          </button>

          <button
            type="button"
            class="board-tabs__toggle"
            :aria-expanded="menuOpen"
            aria-haspopup="dialog"
            aria-label="Список досок"
            data-tooltip="Доски"
            data-tooltip-position="left"
            @click="toggleMenu"
          >
            <PanelsTopLeft :size="15" />
          </button>
        </div>
      </div>

      <Teleport to="body">
        <Transition name="board-tabs-pop">
          <div
            v-if="menuOpen"
            ref="menuRef"
            class="board-tabs-menu"
            :style="menuStyle"
            role="dialog"
            aria-label="Доски"
          >
            <p class="board-tabs-menu__title">Доски · {{ boards.length }}/{{ maxBoards }}</p>

            <div
              v-for="board in boards"
              :key="board.id"
              class="board-tabs-menu__row"
              :class="{ active: board.id === activeBoardId, shared: board.shared }"
            >
              <button
                type="button"
                class="board-tabs-menu__select"
                :aria-pressed="board.id === activeBoardId"
                @click="selectBoard(board.id)"
              >
                <span
                  class="board-tabs-menu__icon"
                  :style="{ color: board.markerColor || 'var(--color-accent)' }"
                >
                  <component
                    :is="boardIconComponent(board.icon)"
                    :size="16"
                    :weight="boardIconWeight(board.id === activeBoardId)"
                  />
                </span>
                <span class="board-tabs-menu__copy">
                  <span class="board-tabs-menu__name">{{ board.name }}</span>
                  <span v-if="board.shared" class="board-tabs-menu__badge">
                    {{ board.role === 'owner' ? 'общая' : 'участник' }}
                  </span>
                </span>
              </button>

              <button
                type="button"
                class="board-tabs-menu__edit"
                aria-label="Изменить доску"
                @click="startEdit(board.id)"
              >
                <PenSquare :size="14" />
              </button>

              <button
                type="button"
                class="board-tabs-menu__share"
                :aria-label="board.shared ? 'Код приглашения' : 'Поделиться'"
                @click="onShare(board.id)"
              >
                <Share2 :size="14" />
              </button>

              <button
                v-if="boards.length > 1"
                type="button"
                class="board-tabs-menu__delete"
                aria-label="Удалить доску"
                @click="removeBoard(board.id)"
              >
                <Trash2 :size="14" />
              </button>
            </div>

            <button
              v-if="canAdd"
              type="button"
              class="board-tabs-menu__create"
              @click="addBoard"
            >
              <Plus :size="15" />
              Новая доска
            </button>

            <button
              type="button"
              class="board-tabs-menu__create"
              @click="openJoin"
            >
              <Link2 :size="15" />
              Присоединиться по коду
            </button>
          </div>
        </Transition>
      </Teleport>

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
        <div class="board-edit">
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
          <AppFormField label="Цвет">
            <AppCustomColorPicker v-model="editColor" label="Цвет маркера" />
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
            placeholder="Например A1B2C3D4E5"
            maxlength="24"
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
import { Link2, PanelsTopLeft, PenSquare, Plus, Share2, Trash2 } from 'lucide-vue-next'
import { MAX_BOARDS } from '~/types/branch.types'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const branchesStore = useBranchesStore()
const { confirm } = useConfirm()
const { success, error: notifyError } = useNotification()
const sharedSync = useSharedBoardSync()

const rootRef = ref<HTMLElement | null>(null)
const menuRef = ref<HTMLElement | null>(null)
const menuOpen = ref(false)
const menuStyle = ref<Record<string, string>>({})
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
const maxBoards = MAX_BOARDS

const editingBoard = computed(() =>
  boards.value.find((board) => board.id === editingBoardId.value) || null
)

function updateMenuPosition() {
  const root = rootRef.value
  if (!root || !menuOpen.value) return
  const rect = root.getBoundingClientRect()
  const gap = 8
  const width = 320
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.right - width))
  menuStyle.value = {
    left: `${left}px`,
    top: `${rect.bottom + gap}px`,
    width: `${width}px`,
    zIndex: 'calc(var(--z-modal) + 20)',
  }
}

function openMenu() {
  menuOpen.value = true
  nextTick(updateMenuPosition)
}

function closeMenu() {
  menuOpen.value = false
}

function toggleMenu() {
  if (menuOpen.value) closeMenu()
  else openMenu()
}

function onDotClick(boardId: string) {
  if (boardId === activeBoardId.value) {
    toggleMenu()
    return
  }
  branchesStore.setActiveBoard(boardId)
}

function selectBoard(boardId: string) {
  branchesStore.setActiveBoard(boardId)
  closeMenu()
}

function addBoard() {
  const board = branchesStore.addBoard()
  if (!board) return
  openMenu()
  startEdit(board.id)
}

function startEdit(boardId: string) {
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  editingBoardId.value = board.id
  editName.value = board.name
  editIcon.value = board.icon || 'folder-kanban'
  editColor.value = board.markerColor || '#d6d6d6'
  closeMenu()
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
  if (board.shared) await sharedSync.stopSharing(boardId)
  if (!board.shared || board.role === 'owner') branchesStore.deleteBoard(boardId)
}

async function onShare(boardId: string) {
  closeMenu()
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return
  if (board.shared && board.inviteCode) {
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
  closeMenu()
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
  if (rootRef.value?.contains(target) || menuRef.value?.contains(target)) return
  closeMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', handlePointerDown)
  window.addEventListener('resize', updateMenuPosition)
  window.addEventListener('scroll', updateMenuPosition, true)
  sharedSync.start()
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handlePointerDown)
  window.removeEventListener('resize', updateMenuPosition)
  window.removeEventListener('scroll', updateMenuPosition, true)
  sharedSync.stop()
})
</script>

<style scoped lang="scss">
:global(.vue-flow__panel.top.right:has(.board-tabs-shell)) {
  /* Match navbar inset from the left edge (`layouts/default.vue` board rail). */
  top: var(--space-3) !important;
  right: var(--space-3) !important;
  margin: 0 !important;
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

.board-tabs__dot,
.board-tabs__add,
.board-tabs__toggle {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-icon-size);
  height: var(--control-icon-size);
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;
  transition:
    background var(--transition-standard),
    color var(--transition-standard),
    opacity var(--transition-standard);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }
}

.board-tabs__mark {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 55%, transparent);
  transition:
    transform var(--transition-standard),
    background var(--transition-standard),
    width var(--transition-standard),
    border-radius var(--transition-standard);
}

.board-tabs__dot.active .board-tabs__mark {
  width: 14px;
  height: 6px;
  border-radius: 999px;
  background: var(--color-accent);
  transform: none;
}

.board-tabs-menu {
  @include surface-panel;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: grid;
  gap: 2px;
  min-width: 0;
  max-height: min(360px, calc(100vh - 24px));
  overflow: auto;
  padding: var(--space-1);
}

.board-tabs-menu__title {
  margin: 0;
  padding: var(--space-2) var(--space-3) var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.board-tabs-menu__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 2px;
  min-width: 0;
  @include nest-item;

  &.active {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }
}

.board-tabs-menu__select {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-9);
  padding: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  text-align: start;
}

.board-tabs-menu__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  line-height: 0;
}

.board-tabs-menu__copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}

.board-tabs-menu__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-sm);
  line-height: var(--leading-tight);
}

.board-tabs-menu__badge {
  color: var(--color-text-muted);
  font-size: var(--text-2xs);
  font-weight: var(--weight-medium);
  letter-spacing: 0.04em;
  line-height: var(--leading-tight);
  text-transform: uppercase;
}

.board-tabs-menu__edit,
.board-tabs-menu__share,
.board-tabs-menu__delete {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-8);
  height: var(--space-8);
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
    color: var(--color-text-primary);
  }
}

.board-tabs-menu__delete:hover,
.board-tabs-menu__delete:focus-visible {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

.board-tabs-menu__create {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  width: 100%;
  min-height: var(--control-height-sm);
  margin-top: var(--space-1);
  padding: var(--space-2);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-sm);
  font-weight: var(--weight-medium);

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 8%, transparent);
  }
}

.board-edit {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.board-edit__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-left: auto;
}

.board-share {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

.board-share__text {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  line-height: var(--leading-normal);
}

.board-share__code {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;

  code {
    flex: 1 1 auto;
    min-width: 0;
    padding: var(--space-3);
    overflow: hidden;
    border: var(--ui-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-1);
    color: var(--color-text-primary);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    letter-spacing: 0.08em;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.board-tabs-pop-enter-active,
.board-tabs-pop-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.board-tabs-pop-enter-from,
.board-tabs-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

@include mobile {
  .board-tabs-shell {
    transform: none;
  }

  .board-tabs__dot,
  .board-tabs__add,
  .board-tabs__toggle {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
</style>
