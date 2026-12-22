<template>
  <AppSelect
    id="tasks-active-board"
    class="tasks-board-select"
    :model-value="branchesStore.activeBoardId"
    :options="options"
    :aria-label="activeBoard ? 'Активная доска: ' + activeBoard.name : 'Выбрать активную доску'"
    :disabled="switching || !options.length"
    placeholder="Выберите доску"
    @update:model-value="switchBoard"
  >
    <template #icon>
      <component
        v-if="activeBoard"
        :is="boardIconComponent(activeBoard.icon)"
        class="tasks-board-select__icon"
        :size="19"
        :weight="boardIconWeight(true)"
        :style="{ '--board-mark': activeBoard.markerColor || 'var(--color-accent)' }"
        aria-hidden="true"
      />
    </template>
  </AppSelect>
</template>

<script setup lang="ts">
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'

const branchesStore = useBranchesStore()
const sharedSync = useSharedBoardSync()
const { hasAccess, pending } = useSubscriptionAccess()
const sharingAllowed = computed(() => !pending.value && hasAccess.value)
const switching = ref(false)
const boards = computed(() =>
  branchesStore.boards.filter((board) => !board.shared || sharingAllowed.value),
)
const activeBoard = computed(() => boards.value.find((board) => board.id === branchesStore.activeBoardId))
const options = computed(() => boards.value.map((board) => ({
  value: board.id,
  label: board.name,
})))

async function switchBoard(boardId: string) {
  if (switching.value || boardId === branchesStore.activeBoardId) return
  const board = boards.value.find((item) => item.id === boardId)
  if (!board) return

  if (!board.shared) {
    branchesStore.setActiveBoard(board.id)
    return
  }

  if (!sharingAllowed.value) return
  switching.value = true
  try {
    await sharedSync.openSharedBoard(board.id)
  } finally {
    switching.value = false
  }
}
</script>

<style scoped lang="scss">
.tasks-board-select {
  min-inline-size: 0;

  :deep(.select-trigger) {
    height: var(--touch-target);
    min-height: var(--touch-target);
    border-radius: var(--radius-md);
  }

  :deep(.tasks-board-select__icon) {
    color: var(--board-mark);
  }
}
</style>
