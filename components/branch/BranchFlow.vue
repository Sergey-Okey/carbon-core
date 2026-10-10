<template>
  <div ref="boardWrapper" class="branch-flow-wrapper" :class="{
    'is-auto-layouting': isAutoLayoutAnimating,
    'is-connecting': isConnectingHandles,
  }" @pointermove="onBoardPointerMove" @wheel.capture="onBoardWheel">
    <div v-if="showFirstSteps" class="board-first-steps">
      <div class="board-first-steps__shell">
        <header class="board-first-steps__head">
          <div class="board-first-steps__copy">
            <h3>Соберите первую карту</h3>
            <p>Три коротких шага — и доска начнёт работать как карта направлений.</p>
          </div>
          <button type="button" class="board-first-steps__dismiss" @click="dismissFirstSteps">
            Скрыть
          </button>
        </header>
        <div class="board-first-steps__grid" role="list">
          <article v-for="card in firstStepCards" :key="card.id" class="board-coach" :class="{
            done: card.done,
            active: card.id === activeCoachId,
            pulse: highlightControl === card.highlight,
          }" role="listitem">
            <div class="board-coach__top">
              <span class="board-coach__icon" aria-hidden="true">
                <component :is="card.icon" :size="18" />
              </span>
              <span v-if="card.done" class="board-coach__badge">Готово</span>
              <span v-else class="board-coach__step">{{ card.step }}</span>
            </div>
            <h4>{{ card.title }}</h4>
            <p>{{ card.text }}</p>
            <div class="board-coach__actions">
              <AppButton type="button" :variant="card.id === activeCoachId ? 'primary' : 'secondary'" size="sm"
                @click="runCoachAction(card.id)">
                <component :is="card.actionIcon" :size="14" />
                {{ card.actionLabel }}
              </AppButton>
              <button type="button" class="board-coach__hint" @click="showCoachHint(card.id)">
                Как это работает
              </button>
            </div>
          </article>
        </div>
        <footer class="board-first-steps__foot">
          <div class="board-first-steps__progress" aria-hidden="true">
            <span v-for="card in firstStepCards" :key="`dot-${card.id}`" class="board-first-steps__dot"
              :class="{ on: card.done }" />
          </div>
          <span>{{ coachProgressLabel }}</span>
        </footer>
      </div>
    </div>
    <VueFlow data-no-drag-scroll :key="flowRenderKey" v-model:nodes="nodes" v-model:edges="edges"
      :node-types="nodeTypes" :default-edge-options="defaultEdgeOptions" :default-viewport="{ zoom: 1, x: 0, y: 0 }"
      :min-zoom="boardZoomLimits.minZoom" :max-zoom="boardZoomLimits.maxZoom" :snap-to-grid="false" :snap-grid="[1, 1]"
      :connection-mode="ConnectionMode.Loose" :connection-line-type="ConnectionLineType.Bezier" :pan-on-drag="[0, 1, 2]"
      :selection-on-drag="false" :select-nodes-on-drag="false" :multi-selection-key-code="['Control', 'Meta', 'Shift']"
      :zoom-on-scroll="false" :connection-radius="72" :node-drag-threshold="4" :nodes-connectable="canEditSharedBoard"
      :fit-view-on-init="false" :nodes-draggable="canEditSharedBoard" :edges-updatable="canEditSharedBoard"
      :nodes-focusable="false" :is-valid-connection="isValidConnection" @connect-start="onConnectStart"
      @connect-end="onConnectEnd" @node-drag="onNodeDrag" @node-drag-stop="onNodeDragStop" @edges-change="onEdgesChange"
      @connect="onConnect" @edge-update="onEdgeUpdate" @node-click="onNodeClick" @edge-click="onEdgeClick"
      @pane-click="onPaneClick" @pane-dblclick="onPaneDblClick" @contextmenu.prevent>
      <Background />
      <BoardTabs @export-png="exportBoardPng" />
      <BoardControls :can-add-branch="canAddBranch" :can-add-milestone="canAddMilestone" :layout-tooltip="layoutTooltip"
        :has-selection="selectedNodeIds.length > 0 || !!selectedEdgeId" :selection-type="selectedControlType"
        :search-query="boardSearchQuery" :search-results="boardSearchResults" :search-active-id="boardSearchActiveId"
        :can-move-milestone="canMoveSelectedMilestone" :move-branch-options="moveBranchOptions"
        :can-move-board="canMoveSelectedBranch" :move-board-options="moveBoardOptions"
        :has-clipboard="boardClipboard.hasClipboard()" :can-undo="canUndo" :can-redo="canRedo" @fit-view="fitBoardView"
        @align-layout="alignLayoutSmart" @update:search-query="onBoardSearch"
        @update:search-active-id="onBoardSearchActiveId" @select-search="onBoardSearchSelect"
        @search-next="onBoardSearchNext" @add-branch="openAddBranchModal" @add-milestone="addMilestoneToSelectedBranch"
        @move-milestone="moveSelectedMilestone" @move-branch-board="moveSelectedBranchToBoard"
        @copy-selected="copySelected" @paste-selected="pasteSelected" @delete-selected="deleteSelected" @undo="undo"
        @redo="redo" @export-png="exportBoardPng" />
      <template #node-branch-node="nodeProps">
        <BranchNode :data="nodeProps.data" :selected="isNodeSelected(nodeProps.id)"
          @edit="openBranchEditor(nodeProps.data.branchId)"
          @add-stage="addMilestoneToSelectedBranch(nodeProps.data.branchId)" />
      </template>
      <template #node-milestone-node="nodeProps">
        <MilestoneNode :data="nodeProps.data" :selected="isNodeSelected(nodeProps.id)"
          @edit="nodeProps.data.milestone && openMilestoneEditor(nodeProps.data.milestone)" />
      </template>
    </VueFlow>
    <NodeEditorModal v-if="editingMilestone" :milestone="editingMilestone" @close="editingMilestone = null"
      @save="handleSaveMilestone" @delete="handleDeleteMilestone" />
    <NodeEditorModal v-if="creatingMilestone" :milestone="emptyMilestone" :is-create-mode="true"
      @close="creatingMilestone = false" @save="handleCreateMilestone" />
    <BranchModal v-if="branchModal.visible" :branch="branchModal.branch" @close="branchModal.visible = false"
      @save="handleSaveBranch" @delete="handleDeleteBranch" />
    <BoardContextMenu :open="contextMenu.open" :type="contextMenu.type" :node-data="contextMenu.nodeData"
      :edge-data="contextMenu.edgeData" :selected-count="contextMenu.selectedCount" :can-move-node="canMoveNode"
      :can-move-board="canMoveBoard" :move-branch-options="moveBranchOptions" :move-board-options="moveBoardOptions"
      :has-clipboard="boardClipboard.hasClipboard()" :position="contextMenu.position" @close="closeContextMenu"
      @edit="openNodeEditor" @add-milestone="addMilestoneToSelectedBranch" @move="moveNodeToBranch"
      @move-board="moveNodeToBoard" @copy="copySelected" @paste="pasteSelected" @delete="deleteSelected"
      @edge-type="openEdgeTypeSelector" @edge-type-change="changeEdgeType" @add-branch="openAddBranchModal"
      @export-png="exportBoardPng" />
    <BoardPresenceLayer />
  </div>
</template>

<script setup lang="ts">
import { Background } from '@vue-flow/background'
import {
  ConnectionLineType,
  ConnectionMode,
  useVueFlow,
  VueFlow,
  type Connection,
  type Edge,
  type EdgeMouseEvent,
  type Node,
  type NodeMouseEvent,
  type ViewportTransform,
} from '@vue-flow/core'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import { GitBranch, Link2, Plus, PlusCircle, Sparkles, Waypoints } from 'lucide-vue-next'
import {
  getAdaptiveBoardZoomLimits,
  getAutoLayoutFitOptions,
  getWheelZoomTarget,
} from '~/composables/useAutoLayout'
import { useMobileLayout } from '~/composables/useMobileLayout'
import type { Branch, BranchNodeData, Milestone } from '~/types/branch.types'
import { exportBoardImage } from '~/utils/exportBoardImage'
import BoardContextMenu from './BoardContextMenu.vue'
import BranchNode from './BranchNode.vue'
import MilestoneNode from './MilestoneNode.vue'
const branchesStore = useBranchesStore()
const settingsStore = useSettingsStore()
const guidedTour = useGuidedTourStore()
const tasksStore = useTasksStore()
const uiStore = useUIStore()
const {
  fitView,
  getViewport,
  getSelectedNodes,
  setViewport,
  connectionStartHandle,
  screenToFlowCoordinate,
} = useVueFlow()
const { applyNetworkLayout } = useAutoLayout()
const { isMobile, boardLayoutDensity, boardColumns } = useMobileLayout()
const sharedSync = useSharedBoardSync()
const boardClipboard = useBoardClipboard()
const { confirm } = useConfirm()
const { success, info, warning, error: notifyError } = useNotification()
const connectionSpacing = ref(40)
const boardSearchQuery = ref('')
const boardSearchActiveId = ref<string | null>(null)
const searchMatchIndex = ref(0)
const defaultEdgeOptions = computed(() => ({
  type: 'default',
  pathOptions: { curvature: 0 },
  animated: false,
  style: { stroke: 'var(--dim)', strokeWidth: 1.35 },
}))
const history = ref<{ branches: Branch[]; edges: Edge[] }[]>([])
const historyIndex = ref(-1)
const isRestoring = ref(false)
const canUndo = computed(() => historyIndex.value > 0)
const canRedo = computed(() => historyIndex.value < history.value.length - 1)
const nodeTypes = {
  'branch-node': BranchNode as any,
  'milestone-node': MilestoneNode as any,
} as any

type FlowNode = Node<BranchNodeData> & { selected?: boolean }
const nodes = shallowRef<FlowNode[]>([])
const edges = shallowRef<Edge[]>([])
const FIRST_STEPS_KEY = 'cof-board-first-steps-hidden'
const COACH_PROGRESS_KEY = 'cof-board-coach-progress'
const hideFirstSteps = ref(import.meta.client && localStorage.getItem(FIRST_STEPS_KEY) === '1')
const highlightControl = ref<string | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | null = null

type CoachProgress = {
  branch: boolean
  milestone: boolean
  link: boolean
}
const coachProgress = ref<CoachProgress>({
  branch: false,
  milestone: false,
  link: false,
})
if (import.meta.client) {
  try {
    const raw = localStorage.getItem(COACH_PROGRESS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CoachProgress>
      coachProgress.value = {
        branch: !!parsed.branch,
        milestone: !!parsed.milestone,
        link: !!parsed.link,
      }
    }
  } catch {
    /* ignore */
  }
}
const showFirstSteps = computed(() => !hideFirstSteps.value && branchesStore.branches.length === 0)
const firstStepCards = computed(() => [
  {
    id: 'branch' as const,
    step: '01',
    title: 'Ветка',
    text: 'Крупное направление: проект, цель или область жизни.',
    icon: GitBranch,
    actionIcon: Plus,
    actionLabel: 'Создать ветку',
    highlight: 'board-add-branch',
    done: coachProgress.value.branch,
  },
  {
    id: 'milestone' as const,
    step: '02',
    title: 'Этап',
    text: 'Разбейте направление на шаги. Добавляется к выбранной ветке.',
    icon: Sparkles,
    actionIcon: PlusCircle,
    actionLabel: 'Показать кнопку',
    highlight: 'board-add-milestone',
    done: coachProgress.value.milestone,
  },
  {
    id: 'link' as const,
    step: '03',
    title: 'Связь',
    text: 'Потяните точку на краю карточки к другой — появится линия.',
    icon: Waypoints,
    actionIcon: Link2,
    actionLabel: 'Как связать',
    highlight: null,
    done: coachProgress.value.link,
  },
])
const activeCoachId = computed(() => {
  const next = firstStepCards.value.find((card) => !card.done)
  return next?.id || 'branch'
})
const coachProgressLabel = computed(() => {
  const done = firstStepCards.value.filter((card) => card.done).length
  return `${done} из ${firstStepCards.value.length} освоено`
})

function persistCoachProgress() {
  if (!import.meta.client) return
  localStorage.setItem(COACH_PROGRESS_KEY, JSON.stringify(coachProgress.value))
}

function markCoachDone(id: keyof CoachProgress) {
  if (coachProgress.value[id]) return
  coachProgress.value = { ...coachProgress.value, [id]: true }
  persistCoachProgress()
}

function pulseControl(selector: string | null) {
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
  highlightControl.value = selector
  if (!selector || !import.meta.client) return
  const el = document.querySelector(`[data-tour="${selector}"]`) as HTMLElement | null
  el?.classList.add('is-coach-pulse')
  highlightTimer = setTimeout(() => {
    el?.classList.remove('is-coach-pulse')
    highlightControl.value = null
    highlightTimer = null
  }, 2200)
}

function runCoachAction(id: 'branch' | 'milestone' | 'link') {
  if (id === 'branch') {
    openAddBranchModal()
    pulseControl('board-add-branch')
    return
  }
  if (id === 'milestone') {
    pulseControl('board-add-milestone')
    info('Выберите ветку, затем нажмите плюс с кругом на нижней панели.')
    return
  }
  pulseControl(null)
  info('Наведите на карточку, зажмите точку на краю и протяните к другой карточке.')
  markCoachDone('link')
}

function showCoachHint(id: 'branch' | 'milestone' | 'link') {
  if (id === 'branch') {
    info('Ветка — это контейнер для этапов. Начните с одного направления.')
    pulseControl('board-add-branch')
    return
  }
  if (id === 'milestone') {
    info('Этап нельзя создать в пустоте: сначала нужна ветка, потом круговой плюс.')
    pulseControl('board-add-milestone')
    return
  }
  info('Связи показывают порядок и зависимости. Их можно перетягивать и удалять.')
}

function dismissFirstSteps() {
  hideFirstSteps.value = true
  if (import.meta.client) localStorage.setItem(FIRST_STEPS_KEY, '1')
}
const selectedNodeId = ref<string | null>(null)
const selectedEdgeId = ref<string | null>(null)
const selectedEdge = shallowRef<Edge | null>(null)
const edgeSnapshot = shallowRef<Edge[]>([])
const isSyncingFlow = ref(false)
const isAutoLayoutAnimating = ref(false)
const layoutVariant = ref(-1)
const isConnectingHandles = ref(false)
const editingMilestone = ref<Milestone | null>(null)
const creatingMilestone = ref(false)
const placingMilestone = ref(false)
const branchModal = ref<{ visible: boolean; branch: Branch | null }>({
  visible: false,
  branch: null,
})
const boardWrapper = ref<HTMLElement | null>(null)
const boardViewportSize = ref({ width: 0, height: 0 })
const flowRenderKey = ref(0)
let wheelZoomFrame = 0
let wheelZoomTarget: ViewportTransform | null = null
let boardResizeObserver: ResizeObserver | null = null
const boardZoomLimits = computed(() => {
  const wrapper = boardWrapper.value
  return getAdaptiveBoardZoomLimits(
    nodes.value,
    boardViewportSize.value.width || wrapper?.clientWidth || 0,
    boardViewportSize.value.height || wrapper?.clientHeight || 0,
    wrapper ? getBoardFitInsets(wrapper) : {}
  )
})

watch(
  boardZoomLimits,
  (limits) => {
    const wrapper = boardWrapper.value
    if (!wrapper) return
    const current = getViewport()
    const zoom = Math.min(limits.maxZoom, Math.max(limits.minZoom, current.zoom))
    if (Math.abs(zoom - current.zoom) < 0.001) return

    const center = {
      x: boardViewportSize.value.width / 2,
      y: boardViewportSize.value.height / 2,
    }
    const flowCenter = {
      x: (center.x - current.x) / current.zoom,
      y: (center.y - current.y) / current.zoom,
    }
    void setViewport(
      {
        x: center.x - flowCenter.x * zoom,
        y: center.y - flowCenter.y * zoom,
        zoom,
      },
      { duration: 180 }
    )
  },
  { flush: 'post' }
)
const contextMenu = ref<{
  open: boolean
  type: 'node' | 'edge' | 'selection' | 'canvas'
  nodeData: BranchNodeData | null
  edgeData: Edge | null
  position: { x: number; y: number }
  selectedCount: number
}>({
  open: false,
  type: 'canvas',
  nodeData: null,
  edgeData: null,
  position: { x: 0, y: 0 },
  selectedCount: 0,
})
const emptyMilestone: Milestone = {
  id: '',
  name: '',
  icon: 'target',
  description: '',
  status: 'pending',
  taskIds: [],
  markerColor: '#d6d6d6',
  position: { x: 0, y: 0 },
}
const canEditSharedBoard = computed(() => {
  const board = branchesStore.getActiveBoard()
  return !board?.shared || board.role === 'owner' || board.role === 'editor'
})
const canAddBranch = computed(
  () => canEditSharedBoard.value && selectedControlType.value !== 'milestone'
)
const canAddMilestone = computed(() => canEditSharedBoard.value)
const selectedMilestoneBranch = computed(() => {
  if (selectedControlType.value !== 'milestone' || !selectedNodeId.value) return null
  return getBranchByNodeId(selectedNodeId.value) || null
})
const canMoveSelectedMilestone = computed(
  () =>
    canEditSharedBoard.value &&
    selectedControlType.value === 'milestone' &&
    branchesStore.branches.filter((branch) => !branch.detached).length > 1
)
const canMoveSelectedBranch = computed(
  () => canEditSharedBoard.value && selectedControlType.value === 'branch'
)
const canMoveNode = computed(
  () =>
    canEditSharedBoard.value &&
    (selectedControlType.value === 'branch' || selectedControlType.value === 'milestone')
)
const canMoveBoard = computed(
  () =>
    canEditSharedBoard.value &&
    (selectedControlType.value === 'branch' || selectedControlType.value === 'milestone') &&
    branchesStore.boards.length > 1
)
const layoutTooltip = computed(() => `Автолейаут ${Math.max(0, layoutVariant.value) + 1}/5`)
const moveBranchOptions = computed(() =>
  branchesStore.branches
    .filter((branch) => !branch.detached && branch.id !== selectedMilestoneBranch.value?.id)
    .map((branch) => ({
      label: branch.displayName,
      value: branch.id,
      color: branch.markerColor || branch.backgroundColor,
    }))
)
const moveBoardOptions = computed(() =>
  branchesStore.boards
    .filter((board) => board.id !== branchesStore.activeBoardId)
    .map((board) => ({
      label: board.name,
      value: board.id,
      color: board.markerColor,
    }))
)

watch(
  connectionStartHandle,
  (handle) => {
    isConnectingHandles.value = !!handle
  },
  { immediate: true }
)

function onConnectStart() {
  isConnectingHandles.value = true
}

function onConnectEnd() {
  isConnectingHandles.value = !!connectionStartHandle.value
}

function isValidConnection(connection: Connection) {
  if (!connection.source || !connection.target) return false
  const normalized = normalizeConnection(connection)
  if (!normalized.source || !normalized.target) return false
  // Vue Flow also runs this when ingesting v-model edges. Rejecting
  // already-stored pairs would drop every demo/user connection from the canvas.
  return branchesStore.canConnectNodes(normalized.source, normalized.target, {
    allowExisting: true,
  }).ok
}

function moveSelectedMilestone(branchId: string) {
  if (!selectedNodeId.value || selectedControlType.value !== 'milestone') return
  const branch = branchesStore.branches.find((item) => item.id === branchId)
  if (!branch) return
  branchesStore.moveMilestoneToBranch(selectedNodeId.value, branchId)
  saveToHistory()
  flushActiveSharedBoard()
  success(`Этап перенесен в "${branch.displayName}"`)
}

function moveSelectedBranchToBoard(boardId: string) {
  if (!selectedNodeId.value || selectedControlType.value !== 'branch') return
  const target = branchesStore.boards.find((board) => board.id === boardId)
  if (!target) return
  const source = branchesStore.getActiveBoard()
  const ok = branchesStore.moveBranchToBoard(selectedNodeId.value, boardId)
  if (!ok) {
    warning('Не удалось перенести ветку')
    return
  }
  selectedNodeId.value = null
  setNodesSelected([])
  saveToHistory()
  success(`Ветка перенесена на доску "${target.name}"`)
  if (source?.shared) void sharedSync.pushSharedBoard(source.id)
  if (target.shared) void sharedSync.pushSharedBoard(target.id)
}

function copySelected() {
  boardClipboard.copySelection(selectedNodeIds.value)
}

function pasteSelected() {
  const hostId =
    selectedControlType.value === 'branch'
      ? selectedNodeId.value
      : selectedMilestoneBranch.value?.id
  if (boardClipboard.pasteClipboard(hostId)) {
    saveToHistory()
    nextTick(syncNodesAndEdges)
  }
}
const selectedNodeIds = computed(() => {
  const fromNodes = nodes.value.filter((node) => node.selected).map((node) => node.id)
  if (fromNodes.length) return fromNodes
  const fromVueFlow = getSelectedNodes.value.map((node) => node.id)
  if (fromVueFlow.length) return fromVueFlow
  return selectedNodeId.value ? [selectedNodeId.value] : []
})

function setNodesSelected(ids: Iterable<string>) {
  const selected = new Set(ids)
  nodes.value = nodes.value.map((node) => ({
    ...node,
    selected: selected.has(node.id),
  }))
}

function isNodeSelected(nodeId: string) {
  return selectedNodeIds.value.includes(nodeId)
}
const selectedControlType = computed<'branch' | 'milestone' | 'edge' | 'none'>(() => {
  if (selectedEdgeId.value) return 'edge'
  if (!selectedNodeId.value) return 'none'
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (node?.type === 'branch-node') return 'branch'
  if (node?.type === 'milestone-node') return 'milestone'
  return 'none'
})

function getBranchByNodeId(nodeId: string): Branch | undefined {
  return branchesStore.branches.find(
    (branch) =>
      branch.id === nodeId || branch.milestones.some((milestone) => milestone.id === nodeId)
  )
}

function getEdgeColor(edge: Edge) {
  const branch = getBranchByNodeId(edge.source)
  return branch?.markerColor || branch?.backgroundColor || 'var(--dim)'
}

function cloneState() {
  return {
    branches: JSON.parse(JSON.stringify(branchesStore.branches)),
    edges: JSON.parse(JSON.stringify(branchesStore.edges)),
  }
}

function saveToHistory() {
  if (isRestoring.value) return
  if (historyIndex.value < history.value.length - 1) {
    history.value = history.value.slice(0, historyIndex.value + 1)
  }
  history.value.push(cloneState())
  historyIndex.value = history.value.length - 1
}

function restoreSnapshot(index: number) {
  isRestoring.value = true
  const snapshot = history.value[index]
  branchesStore.$patch({
    branches: JSON.parse(JSON.stringify(snapshot.branches)),
    edges: JSON.parse(JSON.stringify(snapshot.edges)),
  })
  branchesStore.flushActiveBoard()
  syncNodesAndEdges()
  isRestoring.value = false
}

function resetBoardHistory() {
  history.value = []
  historyIndex.value = -1
  selectedNodeId.value = null
  selectedEdgeId.value = null
  selectedEdge.value = null
  flowRenderKey.value += 1
  nextTick(() => {
    syncNodesAndEdges()
    saveToHistory()
    fitBoardView()
  })
}

function undo() {
  if (!canUndo.value) return
  historyIndex.value--
  restoreSnapshot(historyIndex.value)
}

function redo() {
  if (!canRedo.value) return
  historyIndex.value++
  restoreSnapshot(historyIndex.value)
}

function syncNodesAndEdges() {
  isSyncingFlow.value = true
  const baseEdgeOptions = defaultEdgeOptions.value
  const previouslySelected = new Set(
    nodes.value.filter((node) => node.selected).map((node) => node.id)
  )
  const newNodes: FlowNode[] = []
  branchesStore.branches.forEach((branch) => {
    if (!branch.detached) {
      newNodes.push({
        id: branch.id,
        type: 'branch-node',
        position: branch.position || { x: 100, y: 100 },
        selected: previouslySelected.has(branch.id),
        data: {
          type: 'branch',
          branchId: branch.id,
          milestone: null,
          branchIcon: branch.icon,
          branchColor: branch.markerColor || branch.backgroundColor,
        },
      })
    }
    branch.milestones.forEach((milestone) => {
      newNodes.push({
        id: milestone.id,
        type: 'milestone-node',
        position: milestone.position,
        selected: previouslySelected.has(milestone.id),
        data: {
          type: 'milestone',
          branchId: branch.id,
          milestone,
          branchIcon: branch.icon,
          branchColor: branch.markerColor || branch.backgroundColor,
        },
      })
    })
  })
  const existingIds = new Set(newNodes.map((node) => node.id))
  nodes.value = newNodes
  const storedEdges = branchesStore.edges as Edge[]
  edges.value = storedEdges
    .filter((edge) => existingIds.has(edge.source) && existingIds.has(edge.target))
    .map(
      (edge) =>
        ({
          ...baseEdgeOptions,
          ...edge,
          type: baseEdgeOptions.type,
          pathOptions: {
            ...baseEdgeOptions.pathOptions,
          },
          style: {
            ...(edge.style || {}),
            ...baseEdgeOptions.style,
            stroke: getEdgeColor(edge),
          },
        }) as Edge
    )
  edgeSnapshot.value = JSON.parse(JSON.stringify(edges.value))
  nextTick(() => {
    isSyncingFlow.value = false
  })
}

function normalizeConnection(connection: Connection): Connection {
  if (!connection.source || !connection.target) return connection
  const source = connection.source
  const target = connection.target
  const sideFromHandle = (handle?: string | null) => {
    if (!handle) return null as 'top' | 'right' | 'bottom' | 'left' | null
    if (handle.includes('-top-')) return 'top'
    if (handle.includes('-right-')) return 'right'
    if (handle.includes('-bottom-')) return 'bottom'
    if (handle.includes('-left-')) return 'left'
    return null
  }
  return {
    ...connection,
    source,
    target,
    sourceHandle: `source-${sideFromHandle(connection.sourceHandle) || 'right'}-${source}`,
    targetHandle: `source-${sideFromHandle(connection.targetHandle) || 'left'}-${target}`,
  }
}

function onConnect(connection: Connection) {
  if (!connection.source || !connection.target) return
  const normalizedConnection = normalizeConnection(connection)
  const result = branchesStore.connectNodes(
    normalizedConnection.source,
    normalizedConnection.target,
    normalizedConnection.sourceHandle,
    normalizedConnection.targetHandle
  )
  if (!result.ok) {
    warning(result.reason || 'Связь недоступна')
    return
  }
  markCoachDone('link')
  saveToHistory()
  flushActiveSharedBoard()
}

function onEdgeUpdate({ edge, connection }: { edge: Edge; connection: Connection }) {
  if (!connection.source || !connection.target) {
    branchesStore.disconnectEdge(edge)
    saveToHistory()
    flushActiveSharedBoard()
    return
  }
  branchesStore.removeEdge(edge.id)
  const normalizedConnection = normalizeConnection(connection)
  const result = branchesStore.connectNodes(
    normalizedConnection.source,
    normalizedConnection.target,
    normalizedConnection.sourceHandle,
    normalizedConnection.targetHandle
  )
  if (!result.ok) {
    branchesStore.addEdge(edge)
    warning(result.reason || 'Связь недоступна')
  }
  saveToHistory()
  flushActiveSharedBoard()
}

function onEdgesChange(changes: any[]) {
  if (isSyncingFlow.value) return
  const removedEdges = changes
    .filter((change) => change.type === 'remove' && change.id)
    .map((change) => change.id as string)
    .map(
      (edgeId) =>
        branchesStore.edges.find((edge) => edge.id === edgeId) ||
        edges.value.find((edge) => edge.id === edgeId) ||
        edgeSnapshot.value.find((edge) => edge.id === edgeId)
    )
    .filter((edge): edge is Edge => !!edge)
  if (removedEdges.length === 0) return
  removedEdges.forEach((edge) => branchesStore.disconnectEdge(edge))
  selectedEdgeId.value = null
  selectedEdge.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

function flushActiveSharedBoard() {
  const active = branchesStore.getActiveBoard()
  if (!active?.shared) return
  branchesStore.touchActiveBoard()
  sharedSync.flushPush(active.id)
}

async function deleteSelected() {
  if (selectedEdgeId.value) {
    deleteSelectedEdge()
    return
  }
  if (selectedNodeIds.value.length > 1) {
    const ok = await confirm(`Удалить выбранные элементы (${selectedNodeIds.value.length})?`)
    if (!ok) return
    const ids = new Set(selectedNodeIds.value)
    const deletedBranchIds = new Set(
      branchesStore.branches.filter((branch) => ids.has(branch.id)).map((branch) => branch.id)
    )
    // Delete milestones first. A selected branch in multi-select removes its
    // stages too — otherwise deleteBranch only detaches and leaves orphans.
    const milestoneIdsToDelete = new Set<string>()
    for (const branch of branchesStore.branches) {
      for (const milestone of branch.milestones) {
        if (ids.has(milestone.id) || deletedBranchIds.has(branch.id)) {
          milestoneIdsToDelete.add(milestone.id)
        }
      }
    }
    milestoneIdsToDelete.forEach((milestoneId) => branchesStore.deleteMilestone(milestoneId))
    deletedBranchIds.forEach((branchId) => branchesStore.deleteBranch(branchId))
    selectedNodeId.value = null
    setNodesSelected([])
    saveToHistory()
    flushActiveSharedBoard()
    return
  }
  if (!selectedNodeId.value) return
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (node?.type === 'branch-node') deleteSelectedBranch()
  if (node?.type === 'milestone-node') deleteSelectedMilestone()
}

async function deleteSelectedEdge() {
  const edgeId = selectedEdgeId.value
  if (!edgeId) return
  if (settingsStore.boardConfirmEdgeDelete) {
    const ok = await confirm('Разорвать связь?')
    if (!ok) return
  }
  const edge =
    selectedEdge.value ||
    branchesStore.edges.find((item) => item.id === edgeId) ||
    edges.value.find((item) => item.id === edgeId) ||
    edgeSnapshot.value.find((item) => item.id === edgeId)
  if (!edge) return
  branchesStore.disconnectEdge(edge)
  selectedEdgeId.value = null
  selectedEdge.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function deleteSelectedBranch() {
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (!node || node.type !== 'branch-node' || !node.data) return
  const branchData = node.data as Extract<BranchNodeData, { type: 'branch' }>
  const branch = branchesStore.branches.find((item) => item.id === branchData.branchId)
  if (!branch) return
  if (settingsStore.boardConfirmBranchDelete) {
    const ok = await confirm(`Удалить ветку «${branch.displayName}»?`)
    if (!ok) return
  }
  branchesStore.deleteBranch(branch.id)
  selectedNodeId.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function deleteSelectedMilestone() {
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (!node || node.type !== 'milestone-node' || !node.data?.milestone) return
  const milestone = node.data.milestone
  const ok = await confirm(`Удалить этап «${milestone.name}»?`)
  if (!ok) return
  branchesStore.deleteMilestone(milestone.id)
  selectedNodeId.value = null
  saveToHistory()
}

function alignLayout() {
  if (branchesStore.branches.length === 0) return
  const layoutDensity = boardLayoutDensity.value as 'compact' | 'normal' | 'wide'
  const density = {
    compact: { branchGapY: 132 },
    normal: { branchGapY: 160 },
    wide: { branchGapY: 196 },
  }[layoutDensity]
  const cols = boardColumns.value
  const milestoneGapX = Math.max(28, connectionSpacing.value - 8)
  const branchGapX = Math.max(connectionSpacing.value * 2.6, 300)
  const branchGapY = density.branchGapY
  const milestoneStartX = Math.max(connectionSpacing.value + 28, 120)
  const startX = 80
  const startY = 80
  branchesStore.branches.forEach((branch, index) => {
    const col = index % cols
    const row = Math.floor(index / cols)
    const branchPosition = {
      x: startX + col * branchGapX,
      y: startY + row * branchGapY,
    }
    branchesStore.updateBranchPosition(branch.id, branchPosition)
    branch.milestones.forEach((milestone, milestoneIndex) => {
      branchesStore.updateMilestone(milestone.id, {
        position: {
          x: branchPosition.x + milestoneStartX + milestoneIndex * milestoneGapX,
          y: branchPosition.y,
        },
      })
    })
  })
  syncNodesAndEdges()
  saveToHistory()
  success('Доска выровнена')
}

function alignLayoutSmart(selectedVariantIndex?: number) {
  if (!canEditSharedBoard.value || branchesStore.branches.length === 0) return
  const layoutDensity = boardLayoutDensity.value as 'compact' | 'normal' | 'wide'
  const density = {
    compact: { nodeSep: 28, rankSep: 72, componentGap: 40 },
    normal: { nodeSep: 40, rankSep: 96, componentGap: 48 },
    wide: { nodeSep: 56, rankSep: 128, componentGap: 64 },
  }[layoutDensity]
  // Default variants (desktop)
  const desktopVariants = [
    {
      direction: 'LR' as const,
      packMode: 'grid' as const,
      nodeSep: density.nodeSep,
      rankSep: density.rankSep,
      componentGap: density.componentGap,
      label: 'сбалансированная сетка',
    },
    {
      direction: 'TB' as const,
      packMode: 'column' as const,
      nodeSep: density.nodeSep,
      rankSep: density.rankSep,
      componentGap: density.componentGap,
      label: 'дерево сверху вниз',
    },
    {
      direction: 'LR' as const,
      packMode: 'row' as const,
      nodeSep: 24,
      rankSep: 64,
      componentGap: 32,
      label: 'компактный поток',
    },
    {
      direction: 'LR' as const,
      packMode: 'staggered' as const,
      nodeSep: 64,
      rankSep: 160,
      componentGap: 96,
      label: 'ступенчатый поток',
    },
    {
      direction: 'TB' as const,
      packMode: 'tree' as const,
      nodeSep: 64,
      rankSep: 160,
      componentGap: 96,
      label: 'иерархическое дерево',
    },
  ]
  // Mobile variants - prioritize TB/column
  const mobileVariants = [
    {
      direction: 'TB' as const,
      packMode: 'column' as const,
      nodeSep: density.nodeSep,
      rankSep: density.rankSep,
      componentGap: density.componentGap,
      label: 'дерево сверху вниз',
    },
    {
      direction: 'LR' as const,
      packMode: 'grid' as const,
      nodeSep: density.nodeSep,
      rankSep: density.rankSep,
      componentGap: density.componentGap,
      label: 'сбалансированная сетка',
    },
    {
      direction: 'LR' as const,
      packMode: 'row' as const,
      nodeSep: 24,
      rankSep: 64,
      componentGap: 32,
      label: 'компактный поток',
    },
    {
      direction: 'TB' as const,
      packMode: 'tree' as const,
      nodeSep: 64,
      rankSep: 160,
      componentGap: 96,
      label: 'иерархическое дерево',
    },
    {
      direction: 'LR' as const,
      packMode: 'staggered' as const,
      nodeSep: 64,
      rankSep: 160,
      componentGap: 96,
      label: 'ступенчатый поток',
    },
  ]
  const variants = isMobile.value ? mobileVariants : desktopVariants
  const variant =
    selectedVariantIndex !== undefined ? selectedVariantIndex : (layoutVariant.value + 1) % 5
  layoutVariant.value = variant
  const selectedVariant = variants[variant]
  const renderedNodeSizes = new Map<string, { width: number; height: number }>()
  boardWrapper.value?.querySelectorAll<HTMLElement>('.vue-flow__node[data-id]').forEach((element) => {
    const id = element.dataset.id
    if (!id) return
    renderedNodeSizes.set(id, { width: element.offsetWidth, height: element.offsetHeight })
  })
  isAutoLayoutAnimating.value = true
  branchesStore.resetManualPositions()
  syncNodesAndEdges()
  const nodeIds = new Set(nodes.value.map((node) => node.id))
  const layoutEdges = branchesStore.edges.filter(
    (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)
  )
  const { nodes: layoutedNodes, edges: syncedEdges } = applyNetworkLayout(
    nodes.value.map((node) => {
      const nodeDimensions = node as Node & {
        measured?: { width?: number; height?: number }
        dimensions?: { width?: number; height?: number }
      }
      return {
        ...node,
        measured: renderedNodeSizes.get(node.id) || nodeDimensions.measured || nodeDimensions.dimensions,
      }
    }),
    layoutEdges,
    selectedVariant.direction,
    {
      rankSep: selectedVariant.rankSep,
      nodeSep: selectedVariant.nodeSep,
      marginX: 16,
      marginY: 16,
      snapGrid: 4,
      edgeGap: selectedVariant.rankSep,
      componentGap: selectedVariant.componentGap,
      packMode: selectedVariant.packMode,
      availableWidth: boardWrapper.value?.clientWidth,
    }
  )
  layoutedNodes.forEach((node) => {
    if (node.type === 'branch-node') {
      branchesStore.updateBranchPosition(node.id, node.position)
      return
    }
    if (node.type === 'milestone-node') {
      branchesStore.updateMilestone(node.id, { position: node.position })
    }
  })
  branchesStore.replaceEdges(syncedEdges)
  syncNodesAndEdges()
  saveToHistory()
  flushActiveSharedBoard()
  nextTick(() => {
    requestAnimationFrame(() => {
      void fitBoardToViewport(layoutedNodes.map((node) => node.id))
    })
    window.setTimeout(() => {
      isAutoLayoutAnimating.value = false
    }, 460)
  })
  success(`Автолейаут ${variant + 1}/5: ${selectedVariant.label}`)
}

function getBoardSearchMatches(query: string) {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return [] as { id: string; label: string; kind: string }[]
  const matches: { id: string; label: string; kind: string }[] = []
  branchesStore.branches.forEach((branch) => {
    const branchName = branch.displayName || ''
    if (!branch.detached && branchName.toLowerCase().includes(normalized)) {
      matches.push({ id: branch.id, label: branchName, kind: 'Ветка' })
    }
    branch.milestones.forEach((milestone) => {
      if (milestone.name.toLowerCase().includes(normalized)) {
        matches.push({ id: milestone.id, label: milestone.name, kind: 'Этап' })
      }
    })
  })
  return matches
}
const boardSearchResults = computed(() => getBoardSearchMatches(boardSearchQuery.value))

function focusBoardSearchMatch(nodeId: string) {
  boardSearchActiveId.value = nodeId
  selectedNodeId.value = nodeId
  setNodesSelected([nodeId])
  selectedEdgeId.value = null
  selectedEdge.value = null
  const matchIndex = boardSearchResults.value.findIndex((item) => item.id === nodeId)
  if (matchIndex >= 0) searchMatchIndex.value = matchIndex
  nextTick(() => {
    void fitView({
      nodes: [nodeId],
      padding: 0.4,
      minZoom: 0.1,
      maxZoom: 1.15,
      duration: 240,
    })
  })
}

function onBoardSearch(query: string) {
  boardSearchQuery.value = query
  const matches = getBoardSearchMatches(query)
  if (!matches.length) {
    boardSearchActiveId.value = null
    searchMatchIndex.value = 0
    return
  }
  searchMatchIndex.value = 0
  focusBoardSearchMatch(matches[0].id)
}

function onBoardSearchActiveId(id: string | null) {
  if (id === boardSearchActiveId.value) return
  boardSearchActiveId.value = id
  if (!id) return
  focusBoardSearchMatch(id)
}

function onBoardSearchSelect(id: string) {
  focusBoardSearchMatch(id)
}

function onBoardSearchNext() {
  const matches = getBoardSearchMatches(boardSearchQuery.value)
  if (!matches.length) {
    if (boardSearchQuery.value.trim()) {
      info('Ничего не найдено')
    }
    return
  }
  searchMatchIndex.value = (searchMatchIndex.value + 1) % matches.length
  focusBoardSearchMatch(matches[searchMatchIndex.value].id)
}

function handleKeyDown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  const isTyping = target?.closest(
    'input, textarea, select, [contenteditable="true"], .app-modal-overlay'
  )
  if (isTyping) return
  const key = event.key.toLowerCase()
  if ((event.ctrlKey || event.metaKey) && key === 'z') {
    event.preventDefault()
    undo()
    return
  }
  if ((event.ctrlKey || event.metaKey) && key === 'y') {
    event.preventDefault()
    redo()
    return
  }
  if ((event.ctrlKey || event.metaKey) && key === 'c') {
    event.preventDefault()
    boardClipboard.copySelection(selectedNodeIds.value)
    return
  }
  if ((event.ctrlKey || event.metaKey) && key === 'v') {
    event.preventDefault()
    const hostId =
      selectedControlType.value === 'branch'
        ? selectedNodeId.value
        : selectedMilestoneBranch.value?.id
    const ok = boardClipboard.pasteClipboard(hostId)
    if (!ok) return
    saveToHistory()
    syncNodesAndEdges()
    const active = branchesStore.getActiveBoard()
    if (active?.shared) sharedSync.flushPush(active.id)
    return
  }
  if (event.key === 'Enter' && selectedNodeId.value) {
    event.preventDefault()
    const node = nodes.value.find((n) => n.id === selectedNodeId.value)
    if (node) openNodeEditor(node.data as BranchNodeData)
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    selectedNodeId.value = null
    selectedEdgeId.value = null
    selectedEdge.value = null
    setNodesSelected([])
    closeContextMenu()
    return
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    deleteSelected()
  }
}

function openMilestoneEditor(milestone: Milestone) {
  editingMilestone.value = milestone
}

function openMilestoneCreator() {
  const sourceBranch = branchesStore.branches.find(
    (branch) =>
      branch.id === selectedNodeId.value ||
      branch.milestones.some((milestone) => milestone.id === selectedNodeId.value)
  )
  emptyMilestone.markerColor =
    sourceBranch?.markerColor || sourceBranch?.backgroundColor || '#d6d6d6'
  creatingMilestone.value = true
  guidedTour.handleAction('milestone-modal-open')
}

function addMilestoneToSelectedBranch(sourceNodeId?: string, options?: { place?: boolean }) {
  const isPlacing = options?.place === true
  if (sourceNodeId) {
    selectedNodeId.value = sourceNodeId
    selectedEdgeId.value = null
    selectedEdge.value = null
  } else if (
    selectedControlType.value !== 'branch' &&
    selectedControlType.value !== 'milestone' &&
    branchesStore.lastTouchedBranchId
  ) {
    selectedNodeId.value = branchesStore.lastTouchedBranchId
  }
  if (isPlacing) {
    placingMilestone.value = true
    info('Кликните на доске, чтобы разместить этап')
    return
  }
  openMilestoneCreator()
}

function handleCreateMilestone(data: Partial<Milestone>) {
  const selection =
    selectedControlType.value === 'branch' || selectedControlType.value === 'milestone'
      ? selectedNodeId.value
      : branchesStore.lastTouchedBranchId || null
  const newMilestone = selection
    ? branchesStore.createMilestoneFromSource(selection, data)
    : branchesStore.createStandaloneMilestone(data)
  if (!newMilestone) return
  creatingMilestone.value = false
  selectedNodeId.value = newMilestone.id
  setNodesSelected([newMilestone.id])
  guidedTour.handleAction('milestone-created')
  markCoachDone('milestone')
  saveToHistory()
  flushActiveSharedBoard()
}

function handleSaveMilestone(updates: Partial<Milestone>) {
  if (!editingMilestone.value) return
  branchesStore.updateMilestone(editingMilestone.value.id, updates)
  editingMilestone.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function handleDeleteMilestone() {
  const milestone = editingMilestone.value
  if (!milestone) return
  if (settingsStore.confirmDangerActions) {
    const ok = await confirm(`Удалить этап «${milestone.name}»?`)
    if (!ok) return
  }
  branchesStore.deleteMilestone(milestone.id)
  editingMilestone.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

function openBranchEditor(branchId: string) {
  const branch = branchesStore.branches.find((item) => item.id === branchId)
  if (branch) branchModal.value = { visible: true, branch }
}

function openAddBranchModal() {
  if (!canAddBranch.value) return
  selectedNodeId.value = null
  selectedEdgeId.value = null
  selectedEdge.value = null
  setNodesSelected([])
  branchModal.value = { visible: true, branch: null }
  guidedTour.handleAction('branch-modal-open')
}

function handleSaveBranch(data: any) {
  const isCreating = !branchModal.value.branch
  if (branchModal.value.branch) {
    branchesStore.updateBranch(branchModal.value.branch.id, {
      ...data,
      displayName: data.name,
    })
  } else {
    branchesStore.addBranch(
      data.name,
      data.icon,
      data.description,
      [],
      data.markerColor || data.backgroundColor
    )
  }
  branchModal.value.visible = false
  if (isCreating) {
    guidedTour.handleAction('branch-created')
    markCoachDone('branch')
  }
  saveToHistory()
  flushActiveSharedBoard()
}

async function handleDeleteBranch() {
  const branch = branchModal.value.branch
  if (!branch) return
  if (settingsStore.boardConfirmBranchDelete) {
    const ok = await confirm(`Удалить ветку «${branch.displayName}»?`)
    if (!ok) return
  }
  branchesStore.deleteBranch(branch.id)
  branchModal.value.visible = false
  selectedNodeId.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

function onNodeClick({ node, event }: NodeMouseEvent) {
  const mouseEvent = event as MouseEvent
  if (mouseEvent.button === 2) {
    mouseEvent.preventDefault()
    const point = screenToFlowCoordinate({
      x: mouseEvent.clientX,
      y: mouseEvent.clientY,
    })
    openContextMenu('node', point, node.data as BranchNodeData)
    return
  }
  selectedEdgeId.value = null
  selectedEdge.value = null
  const multi = !!(mouseEvent.ctrlKey || mouseEvent.metaKey || mouseEvent.shiftKey)
  if (multi) {
    const current = new Set(selectedNodeIds.value)
    if (node.type === 'branch-node') {
      current.add(node.id)
      const branch = getBranchByNodeId(node.id)
      branch?.milestones.forEach((milestone) => current.add(milestone.id))
      setNodesSelected(current)
      selectedNodeId.value = node.id
    } else {
      if (current.has(node.id)) current.delete(node.id)
      else current.add(node.id)
      setNodesSelected(current)
      selectedNodeId.value = current.size ? [...current].at(-1)! : null
    }
  } else {
    setNodesSelected([node.id])
    selectedNodeId.value = node.id
  }
  guidedTour.handleAction('branch-selected')
}

function onEdgeClick({ edge, event }: EdgeMouseEvent) {
  const mouseEvent = event as MouseEvent
  if (mouseEvent.button === 2) {
    mouseEvent.preventDefault()
    const point = screenToFlowCoordinate({
      x: mouseEvent.clientX,
      y: mouseEvent.clientY,
    })
    openContextMenu('edge', point, null, edge)
    return
  }
  selectedEdgeId.value = edge.id
  selectedEdge.value = { ...edge }
  selectedNodeId.value = null
  setNodesSelected([])
}

function onPaneClick(event: MouseEvent | TouchEvent) {
  const mouseEvent = event as MouseEvent
  if (mouseEvent.button === 2) {
    mouseEvent.preventDefault()
    const point = screenToFlowCoordinate({
      x: mouseEvent.clientX,
      y: mouseEvent.clientY,
    })
    const type = selectedNodeIds.value.length > 1 ? 'selection' : 'canvas'
    openContextMenu(type, point)
    return
  }
  if (placingMilestone.value) {
    placingMilestone.value = false
    const point = screenToFlowCoordinate({
      x: mouseEvent.clientX,
      y: mouseEvent.clientY,
    })
    emptyMilestone.position = point
    const sourceBranch = branchesStore.branches.find(
      (branch) =>
        branch.id === selectedNodeId.value ||
        branch.milestones.some((milestone) => milestone.id === selectedNodeId.value)
    )
    emptyMilestone.markerColor =
      sourceBranch?.markerColor || sourceBranch?.backgroundColor || '#d6d6d6'
    creatingMilestone.value = true
    return
  }
  selectedNodeId.value = null
  selectedEdgeId.value = null
  selectedEdge.value = null
  setNodesSelected([])
}

function onPaneDblClick(event: MouseEvent | TouchEvent) {
  const mouseEvent = event as MouseEvent
  // Only create branch on empty canvas (not on nodes/edges)
  if (mouseEvent.button !== 0) return
  // Check if click was on a node or edge - if so, don't create branch
  const target = mouseEvent.target as HTMLElement
  if (target.closest('.vue-flow__node') || target.closest('.vue-flow__edge')) return
  openAddBranchModal()
}

function onBoardPointerMove(event: PointerEvent) {
  if (event.pointerType === 'touch') return
  const active = branchesStore.getActiveBoard()
  if (!active?.shared) return
  const point = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  sharedSync.reportCursor(point)
}

function openContextMenu(
  type: 'node' | 'edge' | 'selection' | 'canvas',
  position: { x: number; y: number },
  nodeData: BranchNodeData | null = null,
  edgeData: Edge | null = null
) {
  const selectedCount = selectedNodeIds.value.length
  contextMenu.value = {
    open: true,
    type,
    nodeData,
    edgeData,
    position,
    selectedCount,
  }
}

function closeContextMenu() {
  contextMenu.value.open = false
}

function openNodeEditor(nodeData: BranchNodeData) {
  if (nodeData.type === 'branch') {
    openBranchEditor(nodeData.branchId)
  } else if (nodeData.type === 'milestone' && nodeData.milestone) {
    openMilestoneEditor(nodeData.milestone)
  }
  closeContextMenu()
}

function moveNodeToBranch(branchId: string) {
  if (!contextMenu.value.nodeData) return
  const nodeId =
    contextMenu.value.nodeData.type === 'branch'
      ? contextMenu.value.nodeData.branchId
      : contextMenu.value.nodeData.milestone?.id
  if (!nodeId) return
  const branch = branchesStore.branches.find((b) => b.id === branchId)
  if (!branch) return
  if (contextMenu.value.nodeData.type === 'branch') {
    branchesStore.moveBranchToBoard ? branchesStore.moveBranchToBoard(nodeId, branchId) : null
  } else {
    branchesStore.moveMilestoneToBranch(nodeId, branchId)
  }
  saveToHistory()
  flushActiveSharedBoard()
  success(`Перемещено в "${branch.displayName}"`)
  closeContextMenu()
}

function moveNodeToBoard(boardId: string) {
  if (!contextMenu.value.nodeData) return
  const nodeId =
    contextMenu.value.nodeData.type === 'branch'
      ? contextMenu.value.nodeData.branchId
      : selectedMilestoneBranch.value?.id
  if (!nodeId) return
  const target = branchesStore.boards.find((b) => b.id === boardId)
  if (!target) return
  const source = branchesStore.getActiveBoard()
  const ok = branchesStore.moveBranchToBoard(nodeId, boardId)
  if (!ok) {
    warning('Не удалось перенести')
    return
  }
  selectedNodeId.value = null
  setNodesSelected([])
  saveToHistory()
  success(`Перенесено на доску "${target.name}"`)
  if (source?.shared) void sharedSync.pushSharedBoard(source.id)
  if (target.shared) void sharedSync.pushSharedBoard(target.id)
  closeContextMenu()
}

function openEdgeTypeSelector(edge: Edge) {
  // Handled by BoardContextMenu now
  closeContextMenu()
}

function changeEdgeType(edge: Edge, edgeType: 'sequence' | 'parallel' | 'depends') {
  branchesStore.updateEdgeType(edge.id, edgeType)
  saveToHistory()
  flushActiveSharedBoard()
  closeContextMenu()
}

let isNodeDragging = false

function applyDraggedPositions(moved: Node[]) {
  for (const item of moved) {
    if (item.type === 'branch-node') {
      branchesStore.updateBranchPosition(item.id, item.position, true)
    }
    if (item.type === 'milestone-node') {
      branchesStore.updateMilestonePosition(item.id, item.position, true)
    }
  }
}

function onNodeDrag({ node, nodes: draggedNodes }: { node: Node; nodes?: Node[] }) {
  isNodeDragging = true
  const moved = draggedNodes?.length ? draggedNodes : [node]
  applyDraggedPositions(moved)
}

function onNodeDragStop({ node, nodes: draggedNodes }: { node: Node; nodes?: Node[] }) {
  const moved = draggedNodes?.length ? draggedNodes : [node]
  applyDraggedPositions(moved)
  isNodeDragging = false
  syncNodesAndEdges()
  saveToHistory()
  const active = branchesStore.getActiveBoard()
  if (active?.shared) {
    branchesStore.touchActiveBoard()
    sharedSync.flushPush(active.id)
  }
}

function getBoardFitInsets(wrapper: HTMLElement) {
  const bounds = wrapper.getBoundingClientRect()
  const insets = { top: 0, right: 0, bottom: 0, left: 0 }
  const edgeThreshold = 48
  const overlays = [
    document.querySelector<HTMLElement>('.header'),
    ...document.querySelectorAll<HTMLElement>('.nav-island'),
    wrapper.querySelector<HTMLElement>('.board-controls-shell'),
    wrapper.querySelector<HTMLElement>('.board-tabs-shell'),
  ]
  overlays.forEach((overlay) => {
    if (!overlay) return
    const rect = overlay.getBoundingClientRect()
    const style = getComputedStyle(overlay)
    if (
      rect.width === 0 ||
      rect.height === 0 ||
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number(style.opacity) === 0
    )
      return
    if (rect.top <= bounds.top + edgeThreshold && rect.bottom > bounds.top) {
      insets.top = Math.max(insets.top, rect.bottom - bounds.top)
    }
    if (rect.bottom >= bounds.bottom - edgeThreshold && rect.top < bounds.bottom) {
      insets.bottom = Math.max(insets.bottom, bounds.bottom - rect.top)
    }
    if (rect.left <= bounds.left + edgeThreshold && rect.right > bounds.left) {
      insets.left = Math.max(insets.left, rect.right - bounds.left)
    }
    if (rect.right >= bounds.right - edgeThreshold && rect.left < bounds.right) {
      insets.right = Math.max(insets.right, bounds.right - rect.left)
    }
  })
  const maxHorizontalInset = Math.max(0, bounds.width * 0.42)
  const maxVerticalInset = Math.max(0, bounds.height * 0.42)
  insets.left = Math.min(insets.left, maxHorizontalInset)
  insets.right = Math.min(insets.right, maxHorizontalInset)
  insets.top = Math.min(insets.top, maxVerticalInset)
  insets.bottom = Math.min(insets.bottom, maxVerticalInset)
  return insets
}

function updateBoardViewportSize() {
  const wrapper = boardWrapper.value
  if (!wrapper) return
  const nextSize = { width: wrapper.clientWidth, height: wrapper.clientHeight }
  if (
    nextSize.width !== boardViewportSize.value.width ||
    nextSize.height !== boardViewportSize.value.height
  ) {
    boardViewportSize.value = nextSize
  }
}

function fitBoardToViewport(nodeIds: string[]) {
  const wrapper = boardWrapper.value
  if (!wrapper) return Promise.resolve(false)
  return fitView(
    getAutoLayoutFitOptions(
      nodeIds,
      wrapper.clientWidth,
      wrapper.clientHeight,
      getBoardFitInsets(wrapper),
      boardZoomLimits.value
    )
  )
}

function onBoardWheel(event: WheelEvent) {
  const wrapper = boardWrapper.value
  if (!wrapper) return
  if (
    event.target instanceof Element &&
    event.target.closest('.vue-flow__panel, .board-first-steps')
  )
    return
  event.preventDefault()
  const rect = wrapper.getBoundingClientRect()
  const deltaScale =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? wrapper.clientHeight
        : 1
  const current = wheelZoomTarget || getViewport()
  wheelZoomTarget = getWheelZoomTarget(
    current,
    { x: event.clientX - rect.left, y: event.clientY - rect.top },
    event.deltaY * deltaScale,
    boardZoomLimits.value
  )
  if (wheelZoomFrame) return
  const animateZoom = () => {
    const target = wheelZoomTarget
    if (!target) {
      wheelZoomFrame = 0
      return
    }
    const viewport = getViewport()
    const next = {
      x: viewport.x + (target.x - viewport.x) * 0.24,
      y: viewport.y + (target.y - viewport.y) * 0.24,
      zoom: viewport.zoom + (target.zoom - viewport.zoom) * 0.24,
    }
    if (
      Math.abs(target.x - next.x) < 0.2 &&
      Math.abs(target.y - next.y) < 0.2 &&
      Math.abs(target.zoom - next.zoom) < 0.001
    ) {
      void setViewport(target, { duration: 0 })
      wheelZoomTarget = null
      wheelZoomFrame = 0
      return
    }
    void setViewport(next, { duration: 0 })
    wheelZoomFrame = requestAnimationFrame(animateZoom)
  }
  wheelZoomFrame = requestAnimationFrame(animateZoom)
}

async function fitBoardView() {
  await fitBoardToViewport(nodes.value.map((node) => node.id))
}

async function exportBoardPng() {
  if (isMobile.value) {
    notifyError('Экспорт доступен на десктопе')
    return
  }
  if (!branchesStore.branches.length) {
    notifyError('Доска пуста')
    return
  }
  try {
    await exportBoardImage({
      branches: branchesStore.branches,
      edges: branchesStore.edges as Edge[],
      tasks: tasksStore.tasks,
      getBranchTaskIds: (branchId) => branchesStore.getBranchTaskIds(branchId),
      selectedNodeIds: selectedNodeIds.value.length ? [...selectedNodeIds.value] : null,
    })
    success(
      selectedNodeIds.value.length ? 'Выделение экспортировано в PNG' : 'Доска экспортирована в PNG'
    )
  } catch {
    notifyError('Не удалось экспортировать доску')
  }
}

onMounted(() => {
  updateBoardViewportSize()
  if (boardWrapper.value && typeof ResizeObserver !== 'undefined') {
    boardResizeObserver = new ResizeObserver(updateBoardViewportSize)
    boardResizeObserver.observe(boardWrapper.value)
  }
  branchesStore.refreshAllBranches()
  window.addEventListener('keydown', handleKeyDown)
  nextTick(() => {
    syncNodesAndEdges()
    saveToHistory()
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
  boardResizeObserver?.disconnect()
  boardResizeObserver = null
  if (wheelZoomFrame) cancelAnimationFrame(wheelZoomFrame)
  wheelZoomTarget = null
  if (highlightTimer) {
    clearTimeout(highlightTimer)
    highlightTimer = null
  }
})

watch(
  () => branchesStore.activeBoardId,
  (id, prev) => {
    if (!prev || id === prev) return
    resetBoardHistory()
  }
)

watch(
  () => [branchesStore.branches, branchesStore.edges, defaultEdgeOptions.value],
  () => {
    if (isNodeDragging) return
    syncNodesAndEdges()
  },
  { immediate: true, deep: true }
)

watch(
  () => tasksStore.tasks,
  () => branchesStore.refreshAllBranches(),
  { deep: true }
)

watch(
  () => uiStore.pendingNavTarget,
  (target) => {
    if (!target) return
    if (target.kind !== 'branch' && target.kind !== 'milestone') return
    const id = target.id
    uiStore.clearPendingNavTarget()
    nextTick(() => {
      setTimeout(() => focusBoardSearchMatch(id), 120)
    })
  },
  { immediate: true }
)
</script>

<style scoped lang="scss">
.branch-flow-wrapper {
  width: 100%;
  height: 100%;
  border: none;
  border-radius: 0;
  position: relative;
  overflow: hidden;
  min-height: 100%;

  @include mobile {
    display: flex;
    flex: 1;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
    margin: 0;
    border-radius: 0;
    overflow: hidden;
  }
}

:deep(.vue-flow) {
  background: transparent;
  width: 100%;
  height: 100%;
}

:deep(.vue-flow__viewport),
:deep(.vue-flow__nodes) {
  overflow: visible;
}

:deep(.vue-flow__node) {
  z-index: 1;
  cursor: grab;
}

:deep(.vue-flow__node.dragging),
:deep(.vue-flow__pane.dragging),
:deep(.vue-flow__pane.selection) {
  cursor: grabbing;
}

:deep(.vue-flow__pane) {
  cursor: grab;
}

:deep(.vue-flow__node:has(.branch-node.expanded)),
:deep(.vue-flow__node:has(.milestone-node.expanded)),
:deep(.vue-flow__node.selected) {
  z-index: 120 !important;
}

:deep(.vue-flow__background) {
  background-color: transparent;

  .vue-flow__background-pattern {
    stroke: var(--ui-border-color);
  }
}

:deep(.vue-flow__handle) {
  border: none !important;
  box-shadow: none !important;
}

:deep(.vue-flow__edge-path),
:deep(.vue-flow__connection-path) {
  stroke: var(--dim);
  stroke-width: 1.35;
  stroke-linecap: round;
  stroke-linejoin: round;
}

:deep(.vue-flow__node.selected .branch-node) {
  border-width: 2px !important;
  border-style: dashed !important;
  border-color: color-mix(in srgb, var(--node-marker-color) 55%, var(--accent)) !important;
}

:deep(.vue-flow__node.selected .milestone-node) {
  border-color: var(--accent) !important;
}

:deep(.vue-flow__node.dragging .branch-node) {
  border-width: 2px !important;
  border-style: dashed !important;
}

.branch-flow-wrapper.is-auto-layouting :deep(.vue-flow__node) {
  transition: transform 0.46s cubic-bezier(0.2, 0, 0, 1);
}

.branch-flow-wrapper.is-auto-layouting :deep(.vue-flow__edge-path) {
  transition:
    stroke var(--transition-standard),
    opacity var(--transition-standard);
}

:deep(.vue-flow__edge.selected .vue-flow__edge-path) {
  stroke: var(--accent) !important;
  stroke-width: 2.4 !important;
}

.board-first-steps {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: grid;
  place-items: center;
  padding: var(--space-6);
  pointer-events: none;
}

.board-first-steps__shell {
  @include surface-panel;
  pointer-events: auto;
  display: grid;
  gap: var(--space-4);
  width: min(920px, 100%);
  padding: var(--space-5);
  border: var(--ui-border);
  border-radius: var(--radius-lg);
}

.board-first-steps__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  min-width: 0;
}

.board-first-steps__copy {
  display: grid;
  gap: var(--space-1);
  min-width: 0;

  h3,
  p {
    margin: 0;
  }

  h3 {
    font-size: var(--text-lg);
    font-weight: var(--weight-semibold);
    text-wrap: balance;
  }

  p {
    color: var(--color-text-secondary);
    font-size: var(--text-sm);
    line-height: var(--leading-normal);
    text-wrap: pretty;
  }
}

.board-first-steps__dismiss {
  flex: 0 0 auto;
  min-height: var(--space-10);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    color var(--transition-standard),
    background var(--transition-standard);

  &:hover,
  &:focus-visible {
    color: var(--color-text-primary);
    background: color-mix(in srgb, var(--color-accent) 10%, transparent);
  }
}

.board-first-steps__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
}

.board-coach {
  @include nest-shell(var(--radius-md), var(--space-4));
  display: grid;
  align-content: start;
  gap: var(--space-3);
  min-width: 0;
  min-height: 100%;
  padding: var(--space-4);
  border: var(--ui-border);
  background: var(--color-surface-1);
  transition:
    border-color var(--transition-standard),
    box-shadow var(--transition-standard),
    background var(--transition-standard),
    transform var(--duration-fast) var(--ease-standard);

  &.active {
    border-color: color-mix(in srgb, var(--color-accent) 40%, var(--ui-border-color));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--color-accent) 18%, transparent);
  }

  &.done {
    background: color-mix(in srgb, var(--color-success, #3ecf8e) 8%, var(--color-surface-1));
  }

  &.pulse {
    border-color: color-mix(in srgb, var(--color-accent) 55%, var(--ui-border-color));
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-accent) 22%, transparent);
  }

  h4,
  p {
    margin: 0;
  }

  h4 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-sm);
    font-weight: var(--weight-semibold);
  }

  p {
    color: var(--color-text-secondary);
    font-size: var(--text-xs);
    line-height: var(--leading-normal);
    text-wrap: pretty;
  }
}

.board-coach__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.board-coach__icon {
  @include nest-item;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--space-10);
  height: var(--space-10);
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  color: var(--color-accent);
}

.board-coach__step,
.board-coach__badge {
  font-size: var(--text-xs);
  font-weight: var(--weight-medium);
  font-variant-numeric: tabular-nums;
  color: var(--color-text-muted);
}

.board-coach__badge {
  color: var(--color-success, #3ecf8e);
}

.board-coach__actions {
  display: grid;
  gap: var(--space-2);
  margin-top: auto;
}

.board-coach__hint {
  min-height: var(--space-8);
  margin: 0;
  padding: var(--space-1) 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: var(--text-xs);
  text-align: left;
  cursor: pointer;
  transition: color var(--transition-standard);

  &:hover,
  &:focus-visible {
    color: var(--color-accent);
  }
}

.board-first-steps__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  color: var(--color-text-muted);
  font-size: var(--text-xs);
  font-variant-numeric: tabular-nums;
}

.board-first-steps__progress {
  display: inline-flex;
  gap: var(--space-1);
}

.board-first-steps__dot {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: color-mix(in srgb, var(--color-text-muted) 35%, transparent);

  &.on {
    background: var(--color-accent);
  }
}

:global([data-tour='board-add-branch'].is-coach-pulse),
:global([data-tour='board-add-milestone'].is-coach-pulse) {
  animation: coach-pulse 0.9s ease-in-out 2;
  box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent) 45%, transparent);
}

@keyframes coach-pulse {

  0%,
  100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-accent) 40%, transparent);
  }

  50% {
    box-shadow: 0 0 0 8px transparent;
  }
}

@include mobile {
  .board-first-steps {
    padding: var(--space-3);
    align-items: end;
  }

  .board-first-steps__shell {
    padding: var(--space-4);
  }

  .board-first-steps__grid {
    grid-template-columns: 1fr;
  }
}
</style>
