<template>
  <BoardNodeCard :id="`node-${data.milestone.id}`" class="milestone-node" :class="{
    completed: data.milestone.status === 'completed',
    expanded: isExpanded,
    selected: selected,
    stale: stageStale,
    'is-proposing': proposing,
    'is-preview': !!preview && !ghost,
    'is-draft': !!preview,
    'is-anchor': isAnchor,
  }" :style="nodeStyle" :expanded="isExpanded" :details-id="detailsId"
    :title-text="preview ? preview.step + ' · ' + preview.title : data.milestone.name"
    :edit-label="!ghost ? 'Изменить этап' : undefined"
    :details-label="!ghost ? 'Подробности этапа' : undefined"
    plain-summary :progress-total="indicatorTasks" :progress-done="completedIndicatorTasks"
    @edit="emit('edit', data.milestone)" @toggle-details="togglePinned">
    <template #icon><component :is="iconComponent" :size="18" :weight="iconWeight" /></template>
    <template #status v-if="preview"><TimiAvatar class="stage-question" :size="16" /></template>
    <template #title>
      <template v-if="preview">
        <del v-if="!ghost">{{ data.milestone.name }}</del>
        {{ preview.step }} · {{ preview.title }}
      </template>
      <template v-else>{{ data.milestone.name }}</template>
    </template>
    <template v-if="$slots['preview-task'] && ghost" #content>
      <slot name="preview-task" />
    </template>
    <template v-else #footer>
      <div class="task-counter">
        {{ completedIndicatorTasks }} / {{ indicatorTasks }}
        {{ pluralRu(indicatorTasks, 'задача', 'задачи', 'задач') }}
        <template v-if="linkedHabits.length">
          · {{ linkedHabits.length }} {{ pluralRu(linkedHabits.length, 'привычка', 'привычки', 'привычек') }}
        </template>
      </div>
    </template>

    <template #details>
      <Transition name="expand">
        <div v-if="isExpanded" :id="detailsId" class="node-details nowheel nodrag nopan" @wheel.stop>
          <ul v-if="stageTasks.length" class="task-list" aria-label="Задачи этапа">
            <li v-for="(task, index) in stageTasks" :key="task.id" class="task-row"
              :class="{ done: task.type === 'HABIT' ? isHabitDoneToday(task) : task.done, archived: isArchivedTask(task) }">
              <span class="task-index" aria-hidden="true">{{ index + 1 }}</span>
              <span class="task-title" :title="task.title">{{ task.title }}</span>
              <span v-if="task.type === 'HABIT'" class="task-meta">
                Серия {{ habitStatFor(task.id).streak }} дн.
              </span>
              <TimiAskButton v-else :card="task" />
            </li>
          </ul>
          <p v-else class="detail-empty">Нет привязанных задач</p>
        </div>
      </Transition>
    </template>

    <BoardTimiWheel v-if="showWheel && !ghost" label="Действия Тими для этапа"
      :actions="wheelActions" :working="proposing" @action="onWheelAction" />

    <template v-if="ghost">
      <span v-for="port in nodePorts" :key="port.side" aria-hidden="true"
        class="ghost-port" :class="`handle-${port.side}`" />
    </template>
    <Handle v-for="port in ghost ? [] : nodeHandles" :id="port.id" :key="port.id" type="source"
      :position="port.position" :connectable="true" :connectable-start="true" :connectable-end="true"
      class="handle nodrag nopan" :class="`handle-${port.side}`" />
  </BoardNodeCard>
</template>

<script setup lang="ts">
import { Handle, Position } from '@vue-flow/core'
import BoardNodeCard from './BoardNodeCard.vue'
import MessageCircle from 'lucide-vue-next/dist/esm/icons/message-circle.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import BoardTimiWheel, { type BoardWheelAction } from './BoardTimiWheel.vue'
import PenSquare from 'lucide-vue-next/dist/esm/icons/square-pen.js'
import PlusCircle from 'lucide-vue-next/dist/esm/icons/circle-plus.js'
import type { BranchNodeData, Milestone } from '~/types/branch.types'
import type { Task } from '~/types/task.types'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { boardIconComponent, boardIconWeight } from '~/utils/boardIcons'
import { portHandleId, type HandleSide } from '~/utils/boardPorts'
import { computeHabitStat } from '~/utils/habitStats'
import { isArchivedTask, isHorizonTask } from '~/utils/taskArchive'
import { pluralRu } from '~/utils/pluralRu'
import { stageHint } from '~/utils/boardStaleness'

const props = defineProps<{
  data: Extract<BranchNodeData, { type: 'milestone' }>
  selected?: boolean
  showWheel?: boolean
  forceExpanded?: boolean
  canPropose?: boolean
  proposing?: boolean
  preview?: { title: string; step: number; includeTask: boolean }
  ghost?: boolean
  isAnchor?: boolean
}>()
const emit = defineEmits<{ edit: [milestone: Milestone]; propose: [id: string]; 'add-stage': [source: string] }>()

const tasksStore = useTasksStore()
const { askAboutCard } = useTimi()
const branchesStore = useBranchesStore()
const milestone = computed(() => props.data.milestone!)

const wheelActions = computed<BoardWheelAction[]>(() => [
  ...(props.canPropose && milestone.value.status === "active" ? [
    { id: "propose", label: "Предложить продолжение", icon: Sparkles, disabled: props.proposing },
  ] : []),
  { id: "ask", label: "Спросить Тими об этапе", icon: MessageCircle },
  ...(props.canPropose ? [
    { id: "add", label: "Продолжить самому: добавить этап", icon: PlusCircle },
  ] : []),
])

function onWheelAction(id: string, opener: HTMLButtonElement) {
  if (id === "ask") {
    const stage = milestone.value
    askAboutCard({
      id: stage.id, kind: "milestone", title: stage.name,
      description: stage.description?.trim().slice(0, 1000),
      boardId: branchesStore.activeBoardId,
    }, opener)
  }
  if (!props.canPropose) return
  if (id === "propose" && !props.proposing && milestone.value.status === "active") emit("propose", milestone.value.id)
  if (id === "add") emit("add-stage", milestone.value.id)
}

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
const detailsId = useId()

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
const stageTasks = computed(() => [...horizonTasks.value, ...linkedHabits.value])

const dayKey = useDayKey()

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

const indicatorTasks = computed(() => horizonTasks.value.length + Number(!!props.preview?.includeTask))
const completedIndicatorTasks = computed(() => completedHorizonTasks.value)

function togglePinned() {
  isPinned.value = !isPinned.value
  updateExpanded()
}
function updateExpanded() {
  isExpanded.value = !props.ghost && (!!props.forceExpanded || isPinned.value)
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
    updateExpanded()
  }
}

onMounted(() => document.addEventListener('click', handleClickOutside))
onUnmounted(() => document.removeEventListener('click', handleClickOutside))
</script>

<style scoped lang="scss">
.milestone-node {
  &.is-draft, &.is-anchor, &.is-proposing {
    opacity: 1;
    border-color: var(--color-agent-gradient-core);
    box-shadow: 0 0 var(--space-4) color-mix(in srgb, var(--color-agent-gradient-core) 32%, transparent);
  }

  .ghost-port {
    position: absolute;
    inline-size: var(--space-2);
    block-size: var(--space-2);
    border-radius: var(--radius-full);
    background: var(--node-handle-color);
    pointer-events: none;
  }

  &.is-draft {

    .stage-question { color: var(--color-agent-gradient-core); }
    del {
      display: inline;
      font-size: var(--text-xs);
      font-weight: var(--weight-regular);
      color: var(--color-text-secondary);
      margin-inline-end: var(--space-1);
    }
  }

  inline-size: 220px;

  .task-counter {
    font-variant-numeric: tabular-nums;
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
    margin: 0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-details {
    min-inline-size: 0;
    max-block-size: 260px;
    overflow: auto;
    overscroll-behavior: contain;
    pointer-events: auto;
    touch-action: pan-y;

    .detail-empty {
      margin: 0;
      padding: var(--space-1) var(--space-2);
      color: var(--color-text-secondary);
      font-size: var(--text-xs);
      line-height: var(--leading-normal);
    }

    .task-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-1);
    }

    .task-row {
      @include board-task-strip;
      display: grid;
      grid-template-columns: var(--space-3) minmax(0, 1fr) auto;
      column-gap: var(--space-2);
      align-items: center;
      min-width: 0;
      margin: 0;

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
