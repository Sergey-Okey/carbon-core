<template>
  <Teleport to="body">
    <Transition name="context-menu-pop">
      <div
        v-if="open"
        ref="menuEl"
        class="context-menu"
        :style="menuStyle"
        role="menu"
        :aria-label="ariaLabel"
      >
        <template v-if="type === 'node' && nodeData">
          <p class="context-menu__title">{{ nodeLabel }}</p>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleEdit"
          >
            <PenSquare :size="14" />
            Редактировать
          </button>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleAddMilestone"
            v-if="nodeData.type === 'branch'"
          >
            <PlusCircle :size="14" />
            Добавить этап
          </button>

          <hr class="context-menu__divider" />

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            :disabled="!canMoveNode || !(moveBranchOptions?.length)"
            @click="handleMove"
          >
            <FolderInput :size="14" />
            Переместить в ветку
          </button>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            :disabled="!canMoveBoard || !(moveBoardOptions?.length)"
            @click="handleMoveBoard"
          >
            <FolderOutput :size="14" />
            Перенести на доску
          </button>

          <hr class="context-menu__divider" />

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleCopy"
          >
            <Copy :size="14" />
            Копировать
          </button>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            :disabled="!hasClipboard"
            @click="handlePaste"
          >
            <ClipboardPaste :size="14" />
            Вставить
          </button>

          <hr class="context-menu__divider" />

          <button
            type="button"
            class="context-menu__item context-menu__item--danger"
            role="menuitem"
            @click="handleDelete"
          >
            <Trash2 :size="14" />
            {{ nodeData.type === 'branch' ? 'Удалить ветку' : 'Удалить этап' }}
          </button>
        </template>

        <template v-else-if="type === 'edge'">
          <p class="context-menu__title">Связь</p>

          <div v-if="showEdgeTypeMenu" class="context-menu__edge-type-menu">
            <button
              v-for="type in edgeTypes"
              :key="type.value"
              type="button"
              class="context-menu__item"
              role="menuitem"
              @click="selectEdgeType(type.value)"
              :aria-pressed="currentEdgeType === type.value"
            >
              <component :is="type.icon" :size="14" />
              {{ type.label }}
              <Check
                v-if="currentEdgeType === type.value"
                :size="14"
                class="context-menu__check"
              />
            </button>
            <button
              type="button"
              class="context-menu__item"
              role="menuitem"
              @click="showEdgeTypeMenu = false"
            >
              <ChevronLeft :size="14" />
              Назад
            </button>
          </div>

          <template v-else>
            <button
              type="button"
              class="context-menu__item"
              role="menuitem"
              @click="showEdgeTypeMenu = true"
            >
              <GitBranch :size="14" />
              Тип связи
              <ChevronRight :size="12" class="context-menu__chevron" />
            </button>

            <hr class="context-menu__divider" />

            <button
              type="button"
              class="context-menu__item context-menu__item--danger"
              role="menuitem"
              @click="handleDelete"
            >
              <Unlink2 :size="14" />
              Разорвать связь
            </button>
          </template>
        </template>

        <template v-else-if="type === 'selection' && (selectedCount ?? 0) > 1">
          <p class="context-menu__title">{{ selectedCount }} элементов</p>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleCopy"
          >
            <Copy :size="14" />
            Копировать
          </button>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            :disabled="!hasClipboard"
            @click="handlePaste"
          >
            <ClipboardPaste :size="14" />
            Вставить
          </button>

          <hr class="context-menu__divider" />

          <button
            type="button"
            class="context-menu__item context-menu__item--danger"
            role="menuitem"
            @click="handleDelete"
          >
            <Trash2 :size="14" />
            Удалить выбранное
          </button>
        </template>

        <template v-else>
          <p class="context-menu__title">Доска</p>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleAddBranch"
          >
            <Plus :size="14" />
            Добавить ветку
          </button>

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handlePaste"
            :disabled="!hasClipboard"
          >
            <ClipboardPaste :size="14" />
            Вставить
          </button>

          <hr class="context-menu__divider" />

          <button
            type="button"
            class="context-menu__item"
            role="menuitem"
            @click="handleExportPng"
          >
            <ImageDown :size="14" />
            Экспорт в PNG
          </button>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import PenSquare from 'lucide-vue-next/dist/esm/icons/square-pen.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import PlusCircle from 'lucide-vue-next/dist/esm/icons/circle-plus.js'
import FolderInput from 'lucide-vue-next/dist/esm/icons/folder-input.js'
import FolderOutput from 'lucide-vue-next/dist/esm/icons/folder-output.js'
import Copy from 'lucide-vue-next/dist/esm/icons/copy.js'
import ClipboardPaste from 'lucide-vue-next/dist/esm/icons/clipboard-paste.js'
import Trash2 from 'lucide-vue-next/dist/esm/icons/trash-2.js'
import Unlink2 from 'lucide-vue-next/dist/esm/icons/unlink-2.js'
import GitBranch from 'lucide-vue-next/dist/esm/icons/git-branch.js'
import ImageDown from 'lucide-vue-next/dist/esm/icons/image-down.js'
import ChevronRight from 'lucide-vue-next/dist/esm/icons/chevron-right.js'
import ChevronLeft from 'lucide-vue-next/dist/esm/icons/chevron-left.js'
import Check from 'lucide-vue-next/dist/esm/icons/check.js'
import type { AppSelectOption } from '~/types/ui.types'
import type { BranchNodeData } from '~/types/branch.types'
import type { Edge } from '@vue-flow/core'
import { ref, computed } from 'vue'

const props = defineProps<{
  open: boolean
  type: 'node' | 'edge' | 'selection' | 'canvas'
  nodeData?: BranchNodeData | null
  edgeData?: Edge | null
  selectedCount?: number
  canMoveNode?: boolean
  canMoveBoard?: boolean
  moveBranchOptions?: AppSelectOption[]
  moveBoardOptions?: AppSelectOption[]
  hasClipboard?: boolean
  position?: { x: number; y: number }
  ariaLabel?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'edit', nodeData: BranchNodeData): void
  (e: 'add-milestone', branchId: string): void
  (e: 'move', branchId: string): void
  (e: 'move-board', boardId: string): void
  (e: 'copy'): void
  (e: 'paste'): void
  (e: 'delete'): void
  (e: 'edge-type', edge: Edge): void
  (e: 'edge-type-change', edge: Edge, edgeType: 'sequence' | 'parallel' | 'depends'): void
  (e: 'add-branch'): void
  (e: 'export-png'): void
}>()

const menuEl = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})

const showEdgeTypeMenu = ref(false)
const currentEdgeType = ref<'sequence' | 'parallel' | 'depends'>('sequence')

const edgeTypes = [
  { value: 'sequence' as const, label: 'Последовательно', icon: GitBranch },
  { value: 'parallel' as const, label: 'Параллельно', icon: ChevronRight },
  { value: 'depends' as const, label: 'Зависит', icon: Check },
]

const nodeLabel = computed(() => {
  if (!props.nodeData) return ''
  if (props.nodeData.type === 'branch') return `Ветка: ${props.nodeData.branchId}`
  return `Этап: ${props.nodeData.milestone?.name || props.nodeData.milestone?.id}`
})

watch(
  () => props.open,
  (val) => {
    if (val) nextTick(updatePosition)
    showEdgeTypeMenu.value = false
  }
)

watch(
  () => props.position,
  () => {
    if (props.open) nextTick(updatePosition)
  }
)

function updatePosition() {
  if (!menuEl.value || !props.position) return
  const { x, y } = props.position
  const width = 220
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, x - width / 2))
  const top = Math.min(window.innerHeight - menuEl.value.offsetHeight - 12, Math.max(12, y))
  menuEl.value.style.left = `${left}px`
  menuEl.value.style.top = `${top}px`
}

function handleEdit() {
  if (!props.nodeData) return
  emit('edit', props.nodeData)
  emit('close')
}

function handleAddMilestone() {
  if (!props.nodeData || props.nodeData.type !== 'branch') return
  emit('add-milestone', props.nodeData.branchId)
  emit('close')
}

function handleMove() {
  emit('close')
}

function handleMoveBoard() {
  emit('close')
}

function handleCopy() {
  emit('copy')
  emit('close')
}

function handlePaste() {
  emit('paste')
  emit('close')
}

function handleDelete() {
  emit('delete')
  emit('close')
}

function selectEdgeType(edgeType: 'sequence' | 'parallel' | 'depends') {
  if (!props.edgeData) return
  currentEdgeType.value = edgeType
  emit('edge-type-change', props.edgeData, edgeType)
  emit('close')
}

function handleAddBranch() {
  emit('add-branch')
  emit('close')
}

function handleExportPng() {
  emit('export-png')
  emit('close')
}
</script>

<style scoped lang="scss">
.context-menu {
  @include surface-panel;
  @include nest-shell(var(--radius-md), var(--space-1));
  position: fixed;
  display: grid;
   gap: var(--space-1);
  min-width: 220px;
  padding: var(--space-1);
  max-height: min(320px, calc(100vh - 24px));
  z-index: var(--z-dropdown);
  transform-origin: top left;
}

.context-menu__title {
  margin: 0;
  padding: var(--space-2) var(--space-3) var(--space-1);
  color: var(--color-text-muted);
  font-size: var(--caption-size);
  font-weight: var(--weight-medium);
}

.context-menu__item {
  @include nest-item;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  min-height: var(--space-9);
  padding: var(--space-2) var(--space-3);
  border: none;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: var(--text-sm);
  text-align: left;

  &:hover,
  &:focus-visible {
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }

  &--danger {
    color: var(--color-error);

    &:hover,
    &:focus-visible {
      background: color-mix(in srgb, var(--color-error) 10%, transparent);
    }
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  @media (pointer: coarse), (max-width: 767px) {
    min-height: var(--touch-target);
  }
}

.context-menu__divider {
  margin: var(--space-1) 0;
  border: none;
  border-top: 1px solid var(--ui-border-color);
}

.context-menu__edge-type-menu {
  display: flex;
  flex-direction: column;
   gap: var(--space-1);
}

.context-menu__chevron {
  margin-left: auto;
  opacity: 0.5;
}

.context-menu__check {
  margin-left: auto;
  color: var(--color-accent);
}

.context-menu-pop-enter-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.context-menu-pop-leave-active {
  transition:
    opacity var(--duration-fast) var(--ease-standard),
    transform var(--duration-fast) var(--ease-standard);
}

.context-menu-pop-enter-from,
.context-menu-pop-leave-to {
  opacity: 0;
  transform: scale(0.98);
}
</style>