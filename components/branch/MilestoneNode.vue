<template>
  <GlassCard :id="`node-${data.milestone.id}`" class="milestone-node" variant="surface" no-padding :class="{
    completed: data.milestone.status === 'completed',
    expanded: isExpanded,
    selected: selected,
    stale: stageStale,
  }" :style="nodeStyle" @mouseenter="handleMouseEnter" @mouseleave="handleMouseLeave">
    <div class="node-main">
      <div class="node-header">
        <span class="node-icon" aria-hidden="true">
          <component :is="iconComponent" :size="18" :weight="iconWeight" />
        </span>
        <div class="header-actions">
          <div class="node-marker"></div>
          <button type="button" class="edit-btn nodrag" aria-label="Изменить этап" @click.stop="emit('edit', data.milestone)">
            <PenSquare :size="14" />
          </button>
        </div>
      </div>
      <div class="node-title-row">
        <h4>{{ data.milestone.name }}</h4>
        <button type="button" class="expand-btn nodrag" aria-label="Подробности этапа" @click.stop="togglePinned">
          <ChevronDown :size="16" :class="{ rotated: isExpanded }" />
        </button>
      </div>
      <div class="node-foot">
        <template v-if="hasLinkedHabits">
          <div class="habit-metrics">
            <span class="habit-chip">
              <Flame :size="12" aria-hidden="true" />
              {{ habitSummary.completions }} {{ pluralRu(habitSummary.completions, 'выполнение', 'выполнения', 'выполнений') }}
            </span>
            <span class="habit-chip">серия {{ habitSummary.streak }} дн.</span>
          </div>
          <div class="task-counter">
            {{ habitSummary.habitCount }}
            {{ pluralRu(habitSummary.habitCount, 'привычка', 'привычки', 'привычек') }}
            <template v-if="horizonTasks.length">
              · {{ completedHorizonTasks }}/{{ horizonTasks.length }}
              {{ pluralRu(horizonTasks.length, 'задача', 'задачи', 'задач') }}
            </template>
          </div>
        </template>
        <template v-else>
          <div v-if="indicatorTasks > 0" class="progress-dashes">
            <span v-for="i in indicatorTasks" :key="i" class="dash"
              :class="{ filled: i <= completedIndicatorTasks }"></span>
          </div>
          <div class="task-counter">
            {{ completedIndicatorTasks }} / {{ indicatorTasks }}
            {{ pluralRu(indicatorTasks, 'задача', 'задачи', 'задач') }}
          </div>
        </template>
      </div>

    </div>

    <Transition name="expand">
      <div v-if="isExpanded" class="node-details nowheel nodrag nopan" @wheel.stop>
        <section class="detail-section">
          <div class="detail-heading">
            <h5 class="detail-label">Описание</h5>
          </div>
          <AppNoteContent class="detail-text" :source="data.milestone.description" />
        </section>

        <section v-if="linkedHabits.length" class="detail-section">
          <div class="detail-heading">
            <h5 class="detail-label">Привычки</h5>
            <span class="detail-count">
              {{ habitSummary.completions }} {{ pluralRu(habitSummary.completions, 'выполнение', 'выполнения', 'выполнений') }}
              · серия {{ habitSummary.streak }} дн.
            </span>
          </div>
          <ul class="task-list">
            <li v-for="(task, index) in linkedHabits" :key="task.id" class="task-row"
              :class="{ done: isHabitDoneToday(task) }">
              <span class="task-index" aria-hidden="true">{{ index + 1 }}</span>
              <span class="task-title">{{ task.title }}</span>
              <span class="task-meta">
                {{ habitStatFor(task.id).completions }} ·
                серия {{ habitStatFor(task.id).streak }} дн.
              </span>
            </li>
          </ul>
        </section>

        <section class="detail-section">
          <div class="detail-heading">
            <h5 class="detail-label">Задачи</h5>
            <span v-if="horizonTasks.length" class="detail-count">
              {{ completedHorizonTasks }}/{{ horizonTasks.length }}
            </span>
          </div>
          <ul v-if="horizonTasks.length" class="task-list">
            <li v-for="(task, index) in horizonTasks" :key="task.id" class="task-row"
              :class="{ done: task.done, archived: isArchivedTask(task) }">
              <span class="task-index" aria-hidden="true">{{ index + 1 }}</span>
              <span class="task-title">{{ task.title }}</span>
            </li>
          </ul>
          <p v-else class="detail-empty">Нет привязанных задач</p>
        </section>
      </div>
    </Transition>

    <Handle v-for="port in nodeHandles" :id="port.id" :key="port.id" type="source"
      :position="port.position" :connectable="true" :connectable-start="true" :connectable-end="true"
      class="handle nodrag nopan" :class="`handle-${port.side}`" />
  </GlassCard>
</template>

<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import { ChevronDown, Flame, PenSquare } from 'lucide-vue-next'
import type { BranchNodeData, Milestone } from '~/types/branch.types'
import type { Task } from '~/types/task.types'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import { portHandleId, type HandleSide } from '~/utils/boardPorts'
import { computeHabitStat, summarizeHabits } from '~/utils/habitStats'
import { isArchivedTask, isHorizonTask } from '~/utils/taskArchive'
import { pluralRu } from '~/utils/pluralRu'
import { stageHint } from '~/utils/boardStaleness'

const props = defineProps<{
  data: Extract<BranchNodeData, { type: 'milestone' }>
  selected?: boolean
  forceExpanded?: boolean
}>()
const emit = defineEmits<{ (e: 'edit', milestone: Milestone): void }>()

const tasksStore = useTasksStore()
const branchesStore = useBranchesStore()
const milestone = computed(() => props.data.milestone!)

// Угасание: этап без обновлений и выполненных задач приглушается —
// предложения продолжения показывает панель связок на доске.
const stageStale = computed(
  () => stageHint(milestone.value, tasksStore.tasks, tasksStore.completionLog) === 'stale',
)

const branchColor = computed(() => {
  const branch = branchesStore.branches.find((item) => item.id === props.data.branchId)
  return branch?.markerColor || branch?.backgroundColor || props.data.branchColor || 'var(--accent)'
})
const milestoneColor = computed(
  () => milestone.value.markerColor || milestone.value.backgroundColor || branchColor.value
)
const nodeStyle = computed(() => ({
  '--node-marker-color': milestoneColor.value,
  '--node-handle-color': branchColor.value,
}))

const nodePorts: { side: HandleSide; position: Position }[] = [
  { side: 'top', position: Position.Top },
  { side: 'left', position: Position.Left },
  { side: 'right', position: Position.Right },
  { side: 'bottom', position: Position.Bottom },
]

const nodeHandles = computed(() =>
  nodePorts.map((port) => ({
    id: portHandleId(milestone.value.id, port.side),
    side: port.side,
    position: port.position,
  }))
)

const isExpanded = ref(false)
const isPinned = ref(false)
const hovered = ref(false)

const iconComponent = computed(() =>
  boardIconComponent(milestone.value.icon || 'help-circle')
)
const iconWeight = computed(() => boardIconWeight(milestone.value.status === 'completed'))

const linkedTasks = computed(() =>
  tasksStore.tasks.filter((task) => milestone.value.taskIds.includes(task.id))
)
const linkedHabits = computed(() =>
  linkedTasks.value.filter((task) => task.type === 'HABIT')
)
const horizonTasks = computed(() =>
  linkedTasks.value.filter((task) => isHorizonTask(task.type))
)
const hasLinkedHabits = computed(() => linkedHabits.value.length > 0)

const dayKey = useDayKey()

const habitSummary = computed(() =>
  summarizeHabits(
    linkedHabits.value.map((task) => task.id),
    tasksStore.completionLog,
    dayKey.value
  )
)

function habitStatFor(taskId: string) {
  return computeHabitStat(tasksStore.completionLog, taskId, dayKey.value)
}

function isHabitDoneToday(task: Task) {
  if (!task.lastCompletedAt) return false
  return getLocalDateKey(new Date(task.lastCompletedAt)) === dayKey.value
}

const completedHorizonTasks = computed(
  () => horizonTasks.value.filter((task) => task.done).length
)

const indicatorTasks = computed(() => horizonTasks.value.length)
const completedIndicatorTasks = computed(() => completedHorizonTasks.value)

function togglePinned() {
  isPinned.value = !isPinned.value
  updateExpanded()
}
function handleMouseEnter() {
  hovered.value = true
  updateExpanded()
}
function handleMouseLeave() {
  hovered.value = false
  updateExpanded()
}
function updateExpanded() {
  isExpanded.value = !!props.forceExpanded || hovered.value || isPinned.value
}

watch(
  () => props.forceExpanded,
  () => updateExpanded(),
  { immediate: true }
)
function handleClickOutside(event: MouseEvent) {
  const node = document.getElementById(`node-${milestone.value.id}`)
  if (node && !node.contains(event.target as Node)) {
    isPinned.value = false
    hovered.value = false
    updateExpanded()
  }
}

onMounted(() => document.addEventListener('click', handleClickOutside))
onUnmounted(() => document.removeEventListener('click', handleClickOutside))
</script>

<style scoped lang="scss">
.milestone-node {

  --node-pad: var(--space-3);
  display: flex;
  flex-direction: column;
  width: 220px;
  min-height: var(--space-16);
  box-sizing: border-box;
  position: relative;
  overflow: visible;
  transition: border-color var(--transition-standard);

  .node-main {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: var(--space-2);
    min-width: 0;
    min-height: 0;
    height: 100%;
    padding: var(--node-pad);
  }

  &.selected {
    border-color: var(--text);
  }

  &.completed {
    border-color: var(--success);
  }

  .node-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin: 0;
    min-height: var(--space-5);
    flex: 0 0 auto;
  }

  .node-icon {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    width: auto;
    height: auto;
    flex: 0 0 auto;
    padding: 0;
    margin: 0;
    border-radius: 0;
    color: var(--node-marker-color);
    background: transparent;
    border: none;
    line-height: 0;
  }

  .node-icon :deep(svg) {
    width: var(--control-glyph);
    height: var(--control-glyph);
    display: block;
  }

  .header-actions {
    position: relative;
    width: var(--space-6);
    height: var(--space-6);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .node-marker {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    width: 8px;
    height: 8px;
    background: var(--node-marker-color);
    border-radius: 50%;
    border: none;
    opacity: 0.85;
    transition: opacity var(--transition-standard);
    z-index: 2;
  }

  &:hover .node-marker {
    opacity: 0;
    z-index: 1;
  }

  .edit-btn {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--border-radius-pill);
    background: transparent;
    border: none;
    color: var(--dim);
    cursor: pointer;
    opacity: 0;
    z-index: 3;
    transition:
      opacity var(--transition-standard),
      background var(--transition-standard),
      color var(--transition-standard);

    &:hover {
      background: var(--glass-surface);
      color: var(--text);
    }

    &:active {
      background: color-mix(in srgb, var(--accent) 12%, transparent);
    }

    &:focus-visible {
      opacity: 1;
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
  }

  &:hover .edit-btn,
  &:focus-within .edit-btn {
    opacity: 1;
  }

  .node-title-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex: 0 0 auto;
    min-width: 0;
  }

  h4 {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--text);
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-tight);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-foot {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-top: auto;
    flex: 0 0 auto;
    min-width: 0;
    align-items: stretch;
  }

  .progress-dashes {
    display: flex;
    gap: var(--space-1);
    margin: 0;
    width: 100%;
  }

  .dash {
    flex: 1;
    height: 3px;
    background: var(--ui-border-color);
    border-radius: var(--border-radius-sm);
    transition: background var(--transition-standard);

    &.filled {
      background: var(--accent);
    }
  }

  .task-counter {
    font-size: var(--text-xs);
    color: var(--dim);
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .habit-metrics {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
  }

  .habit-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    min-width: 0;
    max-width: 100%;
    min-height: var(--space-5);
    padding: 0 var(--space-2);
    border-radius: var(--radius-nested, var(--border-radius-sm));
    background: color-mix(in srgb, var(--node-marker-color) 16%, var(--glass-surface));
    color: var(--node-marker-color);
    font-size: var(--text-2xs);
    font-weight: var(--weight-semibold);
    font-variant-numeric: tabular-nums;
    line-height: var(--leading-tight);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .expand-btn {
    position: static;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    width: 20px;
    height: 20px;
    margin: 0;
    padding: 0;
    border-radius: var(--border-radius-pill);
    background: transparent;
    border: none;
    color: var(--dim);
    cursor: pointer;
    transition:
      background var(--transition-standard),
      color var(--transition-standard);
    z-index: 5;

    &:hover {
      background: var(--glass-surface);
      color: var(--text);
    }

    &:active {
      background: color-mix(in srgb, var(--accent) 12%, transparent);
    }

    .rotated {
      transform: rotate(180deg);
    }
  }

  .node-details {
    @include surface-panel;
    position: absolute;
    left: 0;
    top: calc(100% + 8px);
    z-index: var(--z-sticky);
    display: flex;
    flex-direction: column;
    width: 100%;
    box-sizing: border-box;
    max-height: 260px;
    padding: var(--node-pad);
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    border-radius: var(--border-radius-md);
    font-size: var(--text-sm);
    overflow-wrap: break-word;
    pointer-events: auto;
    touch-action: pan-y;

    .detail-section {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      min-width: 0;

      &+.detail-section {
        margin-top: var(--space-3);
        padding-top: var(--space-3);
        border-top: 1px solid var(--ui-border-color);
      }
    }

    .detail-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      min-width: 0;
      min-height: var(--space-4);
    }

    .detail-label {
      margin: 0;
      color: var(--dim);
      font-size: var(--caption-size);
      font-weight: var(--weight-medium);
      line-height: var(--leading-tight);
    }

    .detail-count {
      flex: 0 0 auto;
      color: var(--dim);
      font-size: var(--text-2xs);
      font-weight: var(--weight-semibold);
      font-variant-numeric: tabular-nums;
      line-height: var(--leading-tight);
    }

    .detail-text,
    .detail-empty {
      margin: 0;
      padding: 0;
      font-size: var(--text-xs);
      line-height: var(--leading-normal);
    }

    .detail-text {
      color: var(--text);
    }

    .detail-empty {
      color: var(--dim);
    }

    .task-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0;
    }

    .task-row {
      display: grid;
      grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, auto);
      column-gap: var(--space-2);
      align-items: center;
      min-width: 0;
      min-height: var(--space-5);
      padding: var(--space-1) 0;
      margin: 0;
      background: none;

      &.done {
        .task-title {
          color: var(--dim);
          text-decoration: line-through;
        }

        .task-index {
          color: var(--success);
        }
      }

      &.archived {
        .task-title {
          color: var(--dim);
        }
      }
    }

    .task-index {
      grid-column: 1;
      color: var(--dim);
      font-size: var(--text-xs);
      font-weight: var(--weight-semibold);
      font-variant-numeric: tabular-nums;
      line-height: var(--leading-normal);
      text-align: right;
    }

    .task-title {
      grid-column: 2;
      display: block;
      min-width: 0;
      color: var(--text);
      font-size: var(--text-xs);
      line-height: var(--leading-normal);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .task-meta {
      grid-column: 3;
      color: var(--dim);
      font-size: var(--text-2xs);
      font-weight: var(--weight-semibold);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
  }

  .handle {
    z-index: 12;
    overflow: visible !important;
    width: 8px !important;
    height: 8px !important;
    min-width: 8px !important;
    min-height: 8px !important;
    border: none !important;
    border-radius: var(--radius-full) !important;
    background: var(--node-handle-color) !important;
    box-shadow: none !important;
    outline: none;
    cursor: crosshair;
    pointer-events: auto !important;
    opacity: 0.45;
     transition: opacity var(--transition-standard);

    &::before {
      content: '';
      position: absolute;
      top: 50%;
      left: 50%;
      width: 28px;
      height: 28px;
      border-radius: var(--radius-full);
      transform: translate(-50%, -50%);
      pointer-events: auto;
    }
  }

  .handle.connectionindicator,
  .handle:hover,
  .handle:active,
  .handle.connecting {
    box-shadow: none !important;
    opacity: 1;
  }

  .handle-top,
  .handle-top:hover,
  .handle-top:active,
  .handle-top.connecting {
    top: -6px !important;
    left: var(--handle-slot-pos, 50%) !important;
    right: auto !important;
    bottom: auto !important;
    transform: translateX(-50%) !important;
  }

  .handle-bottom,
  .handle-bottom:hover,
  .handle-bottom:active,
  .handle-bottom.connecting {
    bottom: -6px !important;
    left: var(--handle-slot-pos, 50%) !important;
    top: auto !important;
    right: auto !important;
    transform: translateX(-50%) !important;
  }

  .handle-left,
  .handle-left:hover,
  .handle-left:active,
  .handle-left.connecting {
    top: var(--handle-slot-pos, 50%) !important;
    left: -6px !important;
    right: auto !important;
    bottom: auto !important;
    transform: translateY(-50%) !important;
  }

  .handle-right,
  .handle-right:hover,
  .handle-right:active,
  .handle-right.connecting {
    top: var(--handle-slot-pos, 50%) !important;
    right: -6px !important;
    left: auto !important;
    bottom: auto !important;
    transform: translateY(-50%) !important;
  }

  &:hover .handle,
  &.selected .handle {
    opacity: 1;
  }
}

.expand-enter-active,
.expand-leave-active {
  transition:
    opacity var(--transition-standard),
    transform var(--transition-standard);
}

.expand-enter-from,
.expand-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 767px) {
  .milestone-node .node-details {
    scrollbar-width: none;
    -ms-overflow-style: none;

    &::-webkit-scrollbar {
      width: 0;
      height: 0;
      display: none;
    }
  }
}
</style>
