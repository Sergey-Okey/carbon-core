<template>
  <button
    type="button"
    class="timi-ask nodrag nopan"
    :aria-label="label"
    data-tooltip="Спросить Тими"
    @pointerdown.stop
    @mousedown.stop
    @dragstart.stop.prevent
    @dblclick.stop
    @keydown.enter.stop
    @keydown.space.stop
    @click.stop="ask"
  >
    <MessageCircle :size="16" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import MessageCircle from 'lucide-vue-next/dist/esm/icons/message-circle.js'
import type { Milestone } from '~/types/branch.types'
import type { Task } from '~/types/task.types'

const props = defineProps<{ card: Task | Milestone }>()
const { askAboutCard } = useTimi()
const branches = useBranchesStore()
const label = computed(() => 'title' in props.card
  ? `Спросить Тими о задаче «${props.card.title}»`
  : `Спросить Тими об этапе «${props.card.name}»`,
)

function ask(event: MouseEvent) {
  const { card } = props
  askAboutCard({
    id: card.id,
    kind: 'title' in card ? 'task' : 'milestone',
    title: 'title' in card ? card.title : card.name,
    description: card.description?.trim().slice(0, 1000),
    boardId: branches.activeBoardId,
  }, event.currentTarget as HTMLButtonElement)
}
</script>

<style scoped lang="scss">
.timi-ask {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  inline-size: var(--space-6);
  block-size: var(--space-6);
  padding: 0;
  border: none;
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-text-secondary);
  cursor: pointer;

  &:hover,
  &:active {
    background: var(--color-surface-2);
    color: var(--color-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    inline-size: var(--touch-target);
    block-size: var(--touch-target);
  }
}
</style>
