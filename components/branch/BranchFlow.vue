<template>
  <div ref="boardWrapper" class="branch-flow-wrapper" :class="{
    'is-auto-layouting': isAutoLayoutAnimating,
    'is-connecting': isConnectingHandles,
  }" @pointermove="onBoardPointerMove">
    <div v-if="cameraAvailable" class="board-motion-controls">
      <span class="board-motion-controls__caption" role="status">{{ cameraCaption }}</span>
      <AppButton type="button" size="sm" :variant="cameraRunning ? 'secondary' : 'primary'"
        :disabled="cameraStarting" @click="toggleCamera">
        {{ cameraRunning ? 'Остановить показ' : 'Запустить показ' }}
      </AppButton>
    </div>
    <div v-if="showFirstSteps && !cameraAvailable && !timiBoardFogVisible" class="board-first-steps">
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

    <StageProposals
      v-if="stageProposals"
      :stage-name="stageProposals.stageName"
      :items="stageProposals.items"
      :loading="stageProposals.loading"
      :capacity="weekCapacity"
      :error="stageProposals.error"
      :applied="stageProposals.appliedIndex !== undefined"
      @retry="proposeStageBundles(stageProposals.stageId)"
      @undo="undoProposal"
      @change="updateProposalChoice"
      @accept="acceptStageProposal"
      @dismiss="dismissStageProposals"
    />

    <VueFlow data-no-drag-scroll :key="flowRenderKey" v-model:nodes="nodes" v-model:edges="edges"
      :node-types="nodeTypes" :edge-types="edgeTypes" :default-edge-options="defaultEdgeOptions"
      :default-viewport="{ zoom: 1, x: 0, y: 0 }"
      :snap-to-grid="false" :snap-grid="[1, 1]" :connection-mode="ConnectionMode.Loose"
      :connection-line-type="ConnectionLineType.Bezier" :pan-on-drag="cameraRunning ? false : [0, 1, 2]" :selection-on-drag="false"
      :select-nodes-on-drag="false" :multi-selection-key-code="['Control', 'Meta', 'Shift']"
      :zoom-on-scroll="!cameraRunning" :zoom-on-double-click="!cameraRunning" :zoom-on-pinch="!cameraRunning"
      :connection-radius="72" :node-drag-threshold="4" :nodes-connectable="canEditSharedBoard && !cameraRunning" :fit-view-on-init="false"
      :nodes-draggable="canEditSharedBoard && !cameraRunning" :edges-updatable="canEditSharedBoard && !cameraRunning" :nodes-focusable="false"
      :is-valid-connection="isValidConnection" @connect-start="onConnectStart" @connect-end="onConnectEnd"
      @node-drag-start="onNodeDragStart" @node-drag-stop="onNodeDragStop" @edges-change="onEdgesChange" @connect="onConnect"
      @edge-update="onEdgeUpdate" @node-click="onNodeClick" @edge-click="onEdgeClick" @pane-click="onPaneClick"
      @pane-dblclick="onPaneDblClick" @nodes-initialized="initializeBoardCamera" @viewport-change-end="rememberBoardCamera" @contextmenu.prevent>
      <Background v-if="isMobile || settingsStore.boardShowGrid" :variant="BackgroundVariant.Dots" :gap="20" :size="1.5" />
      <template #zoom-pane>
        <StagePreview v-if="previewFrames.length && stageProposals"
          :frames="previewFrames" :branch-id="stageProposals.branchId" :items="stageProposals.items" />
      </template>

      <TimiBoardFog :active="timiBoardFogVisible" />

      <BoardTabs @export-png="exportBoardPng" />

      <BoardControls v-if="!props.hideControls" :can-add-branch="canAddBranch"
        :can-add-milestone="canAddMilestone" :layout-tooltip="layoutTooltip"
        :has-selection="selectedNodeIds.length > 0 || !!selectedEdgeId" :selection-type="selectedControlType"
        :search-query="boardSearchQuery" :search-results="boardSearchResults" :search-active-id="boardSearchActiveId"
        :can-move-board="canMoveSelectedBranch"
        :move-board-options="moveBoardOptions"
        :has-clipboard="boardClipboard.hasClipboard()" :can-undo="canUndo" :can-redo="canRedo"
        @fit-view="fitBoardView()" @align-layout="alignLayoutSmart"
        @update:search-query="onBoardSearch"
        @update:search-active-id="onBoardSearchActiveId" @select-search="onBoardSearchSelect"
        @search-next="onBoardSearchNext" @add-branch="openAddBranchModal" @add-milestone="addMilestoneToSelectedBranch"
        @move-branch-board="moveSelectedBranchToBoard"
        @copy-selected="copySelected"
        @paste-selected="pasteSelected"
        @delete-selected="deleteSelected" @undo="undo" @redo="redo" @export-png="exportBoardPng" />

      <template #node-branch-node="nodeProps">
        <BranchNode :data="nodeProps.data" :selected="isNodeSelected(nodeProps.id)"
          :show-wheel="showNodeWheel(nodeProps.id)" :can-edit="canEditSharedBoard"
          @edit="openBranchEditor(nodeProps.data.branchId)" />
      </template>
      <template #node-milestone-node="nodeProps">
        <MilestoneNode :data="nodeProps.data" :selected="isNodeSelected(nodeProps.id)"
          :show-wheel="showNodeWheel(nodeProps.id)"
          :preview="previewById.get(nodeProps.id)"
          :force-expanded="cameraTaskId === nodeProps.id"
          :is-anchor="previewFrames[0]?.id === nodeProps.id"
          :can-propose="canEditSharedBoard"
          :proposing="stageProposals?.loading && stageProposals.stageId === nodeProps.id"
          @edit="
          nodeProps.data.milestone &&
          openMilestoneEditor(nodeProps.data.milestone)
          " />
      </template>
    </VueFlow>

    <NodeEditorModal v-if="editingMilestone" :milestone="editingMilestone" @close="editingMilestone = null"
      @save="handleSaveMilestone" @delete="handleDeleteMilestone" />
    <NodeEditorModal v-if="creatingMilestone" :milestone="emptyMilestone" :is-create-mode="true"
      @close="creatingMilestone = false" @save="handleCreateMilestone" />
    <BranchModal v-if="branchModal.visible" :branch="branchModal.branch" @close="branchModal.visible = false"
      @save="handleSaveBranch" @delete="handleDeleteBranch" />

    <BoardContextMenu
      :open="contextMenu.open"
      :type="contextMenu.type"
      :node-data="contextMenu.nodeData"
      :edge-data="contextMenu.edgeData"
      :selected-count="contextMenu.selectedCount"
      :can-move-node="canMoveNode"
      :can-move-board="canMoveBoard"
      :move-branch-options="moveBranchOptions"
      :move-board-options="moveBoardOptions"
      :has-clipboard="boardClipboard.hasClipboard()"
      :position="contextMenu.position"
      @close="closeContextMenu"
      @edit="openNodeEditor"
      @add-milestone="addMilestoneToSelectedBranch"
      @move="moveNodeToBranch"
      @move-board="moveNodeToBoard"
      @copy="copySelected"
      @paste="pasteSelected"
      @delete="deleteSelected"
      @edge-type="openEdgeTypeSelector"
      @edge-type-change="changeEdgeType"
      @add-branch="openAddBranchModal"
      @export-png="exportBoardPng"
    />

    <BoardPresenceLayer />
  </div>
</template>

<script setup lang="ts">
import { Background, BackgroundVariant } from '@vue-flow/background'
import {
  ConnectionLineType,
  ConnectionMode,
  useVueFlow,
  VueFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseEvent,
  type EdgeMouseEvent,
  type ViewportTransform,
} from '@vue-flow/core'
import { markRaw } from 'vue'
import { useDocumentVisibility } from '@vueuse/core'
import { useTimiBoardActivity } from '~/composables/useTimiBoardActivity'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'
import TimiBoardFog from './TimiBoardFog.vue'
import type { gsap as Gsap } from 'gsap'
import { frameMotionShot } from '~/utils/boardMotionCamera'
import GitBranch from 'lucide-vue-next/dist/esm/icons/git-branch.js'
import Link2 from 'lucide-vue-next/dist/esm/icons/link-2.js'
import Plus from 'lucide-vue-next/dist/esm/icons/plus.js'
import PlusCircle from 'lucide-vue-next/dist/esm/icons/circle-plus.js'
import Sparkles from 'lucide-vue-next/dist/esm/icons/sparkles.js'
import Waypoints from 'lucide-vue-next/dist/esm/icons/waypoints.js'
import type { Branch, BranchNodeData, Milestone } from '~/types/branch.types'
import { parsePortHandle, portHandleId } from '~/utils/boardPorts'
import { BOARD_EXPORT_TOO_LARGE, exportBoardImage } from '~/utils/exportBoardImage'
import { continuationPath, continuationItems, placeContinuation, type StageChange, type StageFrame } from '~/utils/stageContinuation'
import StagePreview from './StagePreview.vue'
import type { Task } from '~/types/task.types'
import { planStageLook } from '~/utils/planLook'
import { useMobileLayout } from '~/composables/useMobileLayout'
import BranchNode from './BranchNode.vue'
import MilestoneNode from './MilestoneNode.vue'
import BoardBezierEdge from './BoardBezierEdge.vue'
import BoardContextMenu from './BoardContextMenu.vue'
import { canHandleBoardShortcut } from '~/utils/boardKeyboardScope'

import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'

const branchesStore = useBranchesStore()
const settingsStore = useSettingsStore()
const guidedTour = useGuidedTourStore()
const tasksStore = useTasksStore()
const uiStore = useUIStore()
const { fitView, fitBounds, findNode, getSelectedNodes, connectionStartHandle, screenToFlowCoordinate, getViewport, setViewport } =
  useVueFlow()
const { applyNetworkLayout } = useAutoLayout()
const { isMobile, boardLayoutDensity } = useMobileLayout()
const timiActivity = useTimiBoardActivity()
const boardVisibility = useDocumentVisibility()
const timiBoardFogVisible = computed(() =>
  !isMobile.value && uiStore.activeNav === 'board' && settingsStore.animationsEnabled &&
  boardVisibility.value === 'visible' && !cameraRunning.value &&
  timiActivity.activeBoardId.value === branchesStore.activeBoardId,
)
const sharedSync = useSharedBoardSync()
const boardClipboard = useBoardClipboard()
const { confirm } = useConfirm()
const { success, info, warning, error: notifyError } = useNotification()
const boardCameras = useState<Record<string, ViewportTransform>>('cof-board-cameras', () => ({}))
let cameraBoardId = ''
let initialCameraPending = true
let pendingCameraNode: string | undefined
const boardSearchQuery = ref('')
const boardSearchActiveId = ref<string | null>(null)
const searchMatchIndex = ref(0)
const defaultEdgeOptions = computed(() => ({
  type: 'board-bezier',
  animated: false,
  style: { stroke: 'var(--dim)', strokeWidth: 1.65 },
}))

const history = ref<{ branches: Branch[]; edges: Edge[]; createdTasks?: Task[] }[]>([])
const historyIndex = ref(-1)
const isRestoring = ref(false)
const canUndo = computed(() => historyIndex.value > 0)
const canRedo = computed(() => historyIndex.value < history.value.length - 1)

const nodeTypes = {
  'branch-node': markRaw(BranchNode) as any,
  'milestone-node': markRaw(MilestoneNode) as any,
} as any
const edgeTypes = { 'board-bezier': markRaw(BoardBezierEdge) }
type FlowNode = Node<BranchNodeData> & { selected?: boolean }
const nodes = shallowRef<FlowNode[]>([])
const edges = shallowRef<Edge[]>([])
const FIRST_STEPS_KEY = 'cof-board-first-steps-hidden'
const COACH_PROGRESS_KEY = 'cof-board-coach-progress'
const hideFirstSteps = ref(
  import.meta.client && localStorage.getItem(FIRST_STEPS_KEY) === '1'
)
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
    // A corrupt coach cache must not block the board from opening.
  }
}

const props = defineProps<{ hideStarterTips?: boolean; motionBoardId?: string; hideControls?: boolean }>()
const showFirstSteps = computed(
  () => !props.hideStarterTips && !hideFirstSteps.value && branchesStore.branches.length === 0
)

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
  nextTick(() => {
    const el = document.querySelector(`[data-tour="${selector}"]`) as HTMLElement | null
    if (!el) {
      highlightControl.value = null
      return
    }
    el.classList.add('is-coach-pulse')
    highlightTimer = setTimeout(() => {
      el.classList.remove('is-coach-pulse')
      highlightControl.value = null
      highlightTimer = null
    }, 2200)
  })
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

type Proposal = {
  boardId: string
  branchId: string
  stageId: string
  stageName: string
  version: string
  loading: boolean
  error: string
  items: StageChange[]
  edgeIds: Set<string>
  frames?: StageFrame[]
  appliedIndex?: number
}

const stageProposals = shallowRef<Proposal | null>(null)
const previewFrames = computed(() => {
  const plan = stageProposals.value
  return plan && plan.appliedIndex === undefined && plan.frames ? plan.frames : []
})
function updateProposalChoice(index: number, includeTask: boolean) {
  const plan = stageProposals.value
  if (!plan || plan.appliedIndex !== undefined) return
  const items = plan.items.map((item, i) => i === index ? { ...item, includeTask } : item)
  stageProposals.value = { ...plan, items }
}
const previewById = computed(() => {
  const titles = new Map<string, { title: string; step: number; includeTask: boolean }>()
  previewFrames.value.slice(1).forEach((frame, i) => {
    if (frame.id) titles.set(frame.id, { ...stageProposals.value!.items[i], step: i + 1 })
  })
  return titles
})
provide('timi-preview-edges', computed(() => {
  const frames = previewFrames.value
  return new Set(branchesStore.edges.filter(edge => frames.some((frame, index) =>
    index > 0 && frame.id === edge.target && frames[index - 1].id === edge.source,
  )).map(edge => edge.id))
}))

function frameOf(node: FlowNode): StageFrame {
  const graphNode = findNode(node.id)
  const { x, y } = graphNode?.position ?? node.position
  return {
    id: node.id, x, y,
    width: graphNode?.dimensions.width || 220,
    height: graphNode?.dimensions.height || 160,
  }
}

function framePreview(frames: StageFrame[]) {
  const x = Math.min(...frames.map(frame => frame.x))
  const y = Math.min(...frames.map(frame => frame.y))
  const width = Math.max(...frames.map(frame => frame.x + frame.width)) - x
  const height = Math.max(...frames.map(frame => frame.y + frame.height)) - y
  const compact = (boardWrapper.value?.clientWidth ?? 0) < 960
  void fitBounds({ x, y, width, height }, {
    padding: { left: '40px', right: compact ? '40px' : '374px', top: compact ? '310px' : '100px', bottom: '100px' },
    duration: 0,
  })
}
const weekCapacity = computed(() => Math.max(0, 3 - tasksStore.getTasksByType('TASK_WEEK').length))
let proposalRequest: AbortController | undefined
provide('timi-active-edges', computed(() => stageProposals.value?.loading
  ? stageProposals.value.edgeIds : undefined))

function dismissStageProposals() {
  proposalRequest?.abort()
  stageProposals.value = null
}

onBeforeUnmount(dismissStageProposals)
watch([() => uiStore.activeNav, () => branchesStore.activeBoardId], dismissStageProposals)

function stageContext(stageId: string) {
  if (uiStore.activeNav !== 'board' || !canEditSharedBoard.value) return
  const branch = getBranchByNodeId(stageId)
  const stage = branch?.milestones.find(item => item.id === stageId)
  if (!branch || !stage || stage.status !== 'active') return
  const existingPath = continuationPath(branch, stage, branchesStore.edges)
  // When the graph diverges, propose a new attached route instead of rewriting one of its existing branches.
  const path = existingPath.blocked ? { following: [], edgeIds: new Set(branchesStore.edges.filter(edge => edge.target === stage.id).map(edge => edge.id)), blocked: false } : existingPath
  const linked = tasksStore.tasks.filter(task => branch.taskIds.includes(task.id))
  const version = JSON.stringify([branchesStore.activeBoardId, branch, branchesStore.edges, linked])
  return { branch, stage, path, version, additive: existingPath.blocked }
}

const changedPlan = 'План изменился. Запросите новое предложение'

watch(() => branchesStore.graphRevision, () => {
  const plan = stageProposals.value
  if (!plan || plan.appliedIndex !== undefined || plan.error) return
  if (stageContext(plan.stageId)?.version === plan.version) return
  dismissStageProposals()
  warning(changedPlan)
})

function stageProposalError(error: unknown): string {
  const request = error as { statusCode?: number; status?: number } | null
  const status = request?.statusCode ?? request?.status
  if (status === 503) return 'Тими не подключён: на сервере нет ключа модели.'
  if (status === 429) return 'Слишком много запросов. Попробуйте позже.'
  return 'Тими не удалось составить план. Попробуйте ещё раз'
}

async function proposeStageBundles(stageId: string) {
  const owner = auth.currentUser?.id
  const cloud = auth.authMode === 'cloud' && !!owner
  const validOwner = () => auth.currentUser?.id === owner && (!cloud || auth.cloudSessionStatus === 'verified')
  if (!validOwner()) { warning('Подтвердите аккаунт и повторите запрос.'); return }
  dismissStageProposals()
  const context = stageContext(stageId)
  if (!context) {
    warning('Предложить продолжение можно для активного этапа на редактируемой доске')
    return
  }
  const { branch, stage, path, version, additive } = context
  const pending: Proposal = {
    stageId, boardId: branchesStore.activeBoardId, branchId: branch.id,
    stageName: stage.name, loading: true, items: [], error: '', version, edgeIds: path.edgeIds,
  }
  stageProposals.value = pending
  const controller = new AbortController()
  proposalRequest = controller
  try {
    const response = await $fetch<{
      reply?: { widget?: { items?: Array<{ label?: unknown; hint?: unknown }> } | null }
    }>('/api/ai/act', {
      method: 'POST',
      headers: cloud && owner ? { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } : undefined,
      signal: controller.signal,
      timeout: 45000,
      body: {
        purpose: 'stage-continuation-preview',
        text: 'Предложи продолжение от selectedStage в виде трёх последовательных этапов. ' +
          (additive ? 'У этапа уже есть несколько путей. Предложи отдельное дополнительное продолжение от selectedStage; все существующие этапы и связи останутся без изменений. ' : 'Первыми предложи новые названия следующих этапов followingStages по порядку, сохраняя смысл их задач. ') +
          'Ничего не создавай. Верни список продолжений: actions: [], widget kind list, liveWidget: null. В каждом item label — название этапа, hint — одна конкретная задача на неделю.',
        snapshot: {
          ...buildTimiSnapshot(true),
          selectedCard: { id: stage.id, kind: 'milestone', boardId: branchesStore.activeBoardId, title: stage.name },
          selectedStage: { ...stage, branchId: branch.id, branchName: branch.displayName },
          followingStages: path.following,
        },
        history: [],
        localMemory: [],
      },
    })
    if (stageProposals.value !== pending) return
    if (!validOwner()) { dismissStageProposals(); warning('Подтвердите аккаунт и повторите запрос.'); return }
    const current = stageContext(stageId)
    if (!current || current.version !== version || current.branch.id !== branch.id) {
      dismissStageProposals()
      warning(changedPlan)
      return
    }
    const items = continuationItems(response.reply?.widget?.items ?? [], path.following, [
      ...branch.milestones.map(item => item.name),
      ...tasksStore.tasks.filter(task => branch.taskIds.includes(task.id)).map(task => task.title),
    ], weekCapacity.value)
    if (!items.length) throw new Error('Empty continuation')
    const occupied = nodes.value.map(frameOf)
    const start = occupied.find(frame => frame.id === stageId)
    if (!start) throw new Error('Missing active stage')
    const following = current.path.following.map(node => {
      const frame = occupied.find(item => item.id === node.id)
      if (!frame) throw new Error('Missing linked stage')
      return frame
    })
    const frames = placeContinuation(start, following, items.length, occupied)
    stageProposals.value = { ...pending, loading: false, items, frames }
    framePreview(frames)
  } catch (error) {
    if (stageProposals.value === pending) {
      stageProposals.value = {
        ...pending, loading: false, error: stageProposalError(error),
      }
    }
  }
}

function acceptStageProposal(items: StageChange[]) {
  const proposal = stageProposals.value
  if (!proposal?.frames || proposal.loading || proposal.error || proposal.appliedIndex !== undefined) return
  const context = stageContext(proposal.stageId)
  if (!context || proposal.boardId !== branchesStore.activeBoardId ||
      proposal.branchId !== context.branch.id || proposal.version !== context.version ||
      items.filter(item => item.includeTask).length > weekCapacity.value) {
    dismissStageProposals()
    warning(changedPlan)
    return
  }
  const { stage, path } = context
  const createdTasks: Task[] = []
  let source = stage
  const latest = history.value[historyIndex.value]
  if (!latest || JSON.stringify([latest.branches, latest.edges]) !==
      JSON.stringify([branchesStore.branches, branchesStore.edges])) saveToHistory()
  for (const [index, item] of items.entries()) {
    const linked = path.following[index]
    const task = item.includeTask && item.task
      ? tasksStore.addTask({ title: item.task, type: 'TASK_WEEK', tagIds: [] })
      : null
    if (task) createdTasks.push(task)
    const taskIds = [...(linked?.taskIds ?? []), ...(task ? [task.id] : [])]
    if (linked) {
      branchesStore.updateMilestone(linked.id, { name: item.title, taskIds })
      source = linked
    } else {
      const look = planStageLook(item.title, index)
      const { x, y } = proposal.frames[index + 1]
      const position = { x, y }
      const next = branchesStore.createMilestoneFromSource(source.id, {
        name: item.title, icon: look.icon, markerColor: look.markerColor, taskIds, position,
      })
      if (!next) break
      source = next
    }
  }
  branchesStore.flushActiveBoard()
  syncNodesAndEdges()
  saveToHistory(createdTasks)
  stageProposals.value = { ...proposal, appliedIndex: historyIndex.value }
  if (branchesStore.getActiveBoard()?.shared) sharedSync.flushPush(proposal.boardId)
  nextTick(() => fitBoardView())
}

function undoProposal() {
  const proposal = stageProposals.value
  if (!proposal || proposal.appliedIndex !== historyIndex.value || !canEditSharedBoard.value) return
  undo()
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
let milestoneCreation: { boardId: string; source: string | null; position?: { x: number; y: number } } | null = null
const placingMilestone = ref(false)
const branchModal = ref<{ visible: boolean; branch: Branch | null }>({
  visible: false,
  branch: null,
})
const boardWrapper = ref<HTMLElement | null>(null)
const route = useRoute()
const access = useAccessStore()
const auth = useAuthStore()
const cameraRunning = ref(false)
const cameraStarting = ref(false)
const cameraTaskId = ref<string | null>(null)
const cameraCaption = ref('Показ демо-доски')
const cameraOrigin = computed(() => import.meta.dev && route.query.motion === 'origin' &&
  !!props.motionBoardId && props.motionBoardId === branchesStore.activeBoardId)
const cameraAvailable = computed(() =>
  access.isDemo && !auth.isAuthenticated && !isMobile.value &&
  (cameraOrigin.value
    ? nodes.value.some(node => node.type === 'milestone-node')
    : route.query.motion === 'flow' && nodes.value.some(node => node.id === 'cof-fe'))
)
let cameraTimeline: ReturnType<typeof Gsap.timeline> | undefined
let returnViewport: ViewportTransform | undefined
let restoreAi = false
let cameraRun = 0

function stopCamera(restore = true) {
  cameraRun += 1
  cameraTimeline?.revert()
  cameraTimeline = undefined
  cameraStarting.value = false
  if (!cameraRunning.value) return
  cameraRunning.value = false
  cameraTaskId.value = null
  cameraCaption.value = 'Показ демо-доски'
  if (restoreAi) uiStore.openAiAgent()
  else uiStore.closeAiAgent()
  if (restore && returnViewport) void setViewport(returnViewport)
  returnViewport = undefined
}

async function toggleCamera() {
  if (cameraRunning.value) {
    stopCamera()
    return
  }
  if (!cameraAvailable.value || cameraStarting.value || !boardWrapper.value) return
  cameraStarting.value = true
  const run = ++cameraRun
  try {
    const { gsap } = await import('gsap')
    if (run !== cameraRun || !cameraAvailable.value || !boardWrapper.value) return
    const width = boardWrapper.value.clientWidth
    const height = boardWrapper.value.clientHeight
    const boxes = (ids?: string[]) => nodes.value
      .filter(node => !ids || ids.includes(node.id))
      .map(node => {
        const measured = findNode(node.id)
        return {
          x: node.position.x, y: node.position.y,
          width: measured?.dimensions.width || 240,
          height: measured?.dimensions.height || 120,
        }
      })
    const overview = frameMotionShot(boxes(), width, height, { padding: 82, maxZoom: 0.9 })
    const origin = cameraOrigin.value
    const ordered = nodes.value.filter(node => node.type === 'milestone-node')
    const taskId = origin ? ordered[0]?.id : 'cof-fe'
    if (!taskId) return
    const neighbors = origin ? ordered.slice(0, 3).map(node => node.id)
      : ['cof-product', 'cof-research', 'cof-ux', 'cof-fe']
    const connections = frameMotionShot(boxes(neighbors), width, height, { padding: 112, maxZoom: 1.1 })
    const tasks = frameMotionShot(boxes([taskId]), width, height, { padding: 112, maxZoom: 1.22, centerY: .39 })
    const agent = frameMotionShot(boxes(origin ? [taskId, ...neighbors.slice(1, 2)] : ['cof-fe', 'cof-analytics']), width, height, { padding: 110, maxZoom: .94, centerX: .32 })
    returnViewport = getViewport()
    restoreAi = uiStore.showAiAgent
    uiStore.closeAiAgent()
    cameraRunning.value = true
    cameraCaption.value = 'Общий план'
    const frame = { ...overview }
    void setViewport(frame)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cameraCaption.value = 'Общий план · движение отключено'
      return
    }
    const timeline = gsap.timeline({
      repeat: origin ? 0 : -1,
      onComplete: () => { if (origin) {
        stopCamera(false)
        void setViewport({ ...overview })
      } },
      defaults: { ease: 'power2.inOut' },
      onUpdate: () => { void setViewport({ ...frame }) },
    })
    cameraTimeline = timeline
    if (origin) {
      const flowNodes = [...boardWrapper.value.querySelectorAll<HTMLElement>('.vue-flow__node')]
      const flowEdges = [...boardWrapper.value.querySelectorAll<SVGElement>('.vue-flow__edge')]
      timeline.fromTo(flowNodes, { autoAlpha: 0 },
        { autoAlpha: 1, duration: .32, stagger: .20, clearProps: 'opacity,visibility' }, 0)
      timeline.fromTo(flowEdges, { autoAlpha: 0 },
        { autoAlpha: 1, duration: .28, stagger: .18, clearProps: 'opacity,visibility' }, .38)
    }
    timeline
      .call(() => { cameraCaption.value = 'Общий план' }, [], 0)
      .call(() => { cameraCaption.value = 'Связи между этапами' }, [], 2)
      .to(frame, { ...connections, duration: 1.35 }, 2)
      .call(() => { cameraCaption.value = 'Задачи этапа'; cameraTaskId.value = taskId }, [], 5.25)
      .to(frame, { ...tasks, duration: 1.35 }, 5)
      .call(() => { cameraTaskId.value = null; cameraCaption.value = 'Тими'; uiStore.openAiAgent() }, [], 8.5)
      .to(frame, { ...agent, duration: 1.3 }, 8.5)
      .call(() => { uiStore.closeAiAgent(); cameraCaption.value = 'Общий план' }, [], 12)
      .to(frame, { ...overview, duration: 1.6 }, 12)
      .to(frame, { ...overview, duration: 0.8 }, 13.6)
  } catch {
    stopCamera()
    notifyError('Не удалось запустить показ доски')
  } finally {
    if (run === cameraRun) cameraStarting.value = false
  }
}

watch(cameraAvailable, available => { if (!available) stopCamera() })
let cameraAutoStarted = false
watch([cameraAvailable, () => route.query.play], ([available, play]) => {
  if (!import.meta.client || !available || (play !== '1' && !cameraOrigin.value) || cameraAutoStarted) return
  cameraAutoStarted = true
  requestAnimationFrame(() => { if (!cameraRunning.value) void toggleCamera() })
}, { immediate: true, flush: 'post' })
watch(() => branchesStore.activeBoardId, () => { if (cameraRunning.value) stopCamera() })
const flowRenderKey = ref(0)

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
function captureBoardMutation(fenceRevision = false) {
  const board = branchesStore.getActiveBoard()
  if (!board || !canEditSharedBoard.value) return null
  return { id: board.id, shared: !!board.shared, role: board.role, owner: auth.currentUser?.id, fenceRevision, revision: board.revision }
}

function boardMutationStillCurrent(context: ReturnType<typeof captureBoardMutation>) {
  const board = branchesStore.getActiveBoard()
  return !!context && !!board && canEditSharedBoard.value && board.id === context.id &&
    !!board.shared === context.shared && board.role === context.role && auth.currentUser?.id === context.owner &&
    (!context.fenceRevision || !context.shared || board.revision === context.revision)
}

let boardEditorContext: ReturnType<typeof captureBoardMutation> = null
function invalidateBoardEditors() {
  boardEditorContext = null
  editingMilestone.value = null
  creatingMilestone.value = false
  milestoneCreation = null
  placingMilestone.value = false
  branchModal.value = { visible: false, branch: null }
}
watch(() => [branchesStore.activeBoardId, branchesStore.getActiveBoard()?.role, branchesStore.getActiveBoard()?.shared, auth.currentUser?.id], () => {
  if (boardEditorContext && !boardMutationStillCurrent(boardEditorContext)) invalidateBoardEditors()
})

const canAddBranch = computed(
  () => canEditSharedBoard.value && selectedControlType.value !== 'milestone'
)
const canAddMilestone = computed(() => canEditSharedBoard.value)
const selectedMilestoneBranch = computed(() => {
  if (selectedControlType.value !== 'milestone' || !selectedNodeId.value) return null
  return getBranchByNodeId(selectedNodeId.value) || null
})
const canMoveSelectedBranch = computed(
  () => canEditSharedBoard.value && selectedControlType.value === 'branch'
)
const canMoveNode = computed(
  () => canEditSharedBoard.value && (selectedControlType.value === 'branch' || selectedControlType.value === 'milestone')
)
const canMoveBoard = computed(
  () => canEditSharedBoard.value && (selectedControlType.value === 'branch' || selectedControlType.value === 'milestone') && branchesStore.boards.length > 1
)
const layoutTooltip = computed(
  () => `Автолейаут ${((layoutVariant.value + 1) % 5) + 1}/5`
)
const moveBranchOptions = computed(() =>
  branchesStore.branches
    .filter(
      (branch) =>
        !branch.detached && branch.id !== selectedMilestoneBranch.value?.id
    )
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
  
  
  return branchesStore.canConnectNodes(normalized.source, normalized.target, {
    allowExisting: true,
  }).ok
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
  success(`Ветка перенесена на доску «${target.name}»`)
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
function showNodeWheel(nodeId: string) {
  return !isMobile.value && !cameraRunning.value && selectedNodeIds.value.length === 1 && isNodeSelected(nodeId)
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
      branch.id === nodeId ||
      branch.milestones.some((milestone) => milestone.id === nodeId)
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

function historyHeadMatchesLiveGraph() {
  const current = history.value[historyIndex.value]
  return !!current && JSON.stringify([current.branches, current.edges]) ===
    JSON.stringify([branchesStore.branches, branchesStore.edges])
}

function rebaseGraphHistory() {
  dismissStageProposals()
  history.value = [cloneState()]
  historyIndex.value = 0
}

function invalidateRemoteGraphHistory() {
  if (historyIndex.value < 0 || !isNodeDragging && historyHeadMatchesLiveGraph()) return
  // A gesture begun on an older graph must not be committed after remote adoption.
  isNodeDragging = false
  dragBoardId = ''
  rebaseGraphHistory()
  syncNodesAndEdges()
}

function saveToHistory(createdTasks?: Task[]) {
  if (isRestoring.value) return
  if (stageProposals.value?.appliedIndex !== undefined) dismissStageProposals()
  if (historyIndex.value < history.value.length - 1) {
    history.value = history.value.slice(0, historyIndex.value + 1)
  }
  history.value.push({
    ...cloneState(),
    ...(createdTasks ? { createdTasks: JSON.parse(JSON.stringify(createdTasks)) } : {}),
  })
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
  isNodeDragging = false
  dragBoardId = ''
  initialCameraPending = true
  cameraBoardId = ''
  pendingCameraNode = undefined
  flowRenderKey.value += 1
  nextTick(() => {
    syncNodesAndEdges()
    saveToHistory()
  })
}

function undo() {
  if (!canUndo.value || !canEditSharedBoard.value) return
  if (!historyHeadMatchesLiveGraph()) {
    warning(changedPlan)
    rebaseGraphHistory()
    return
  }
  const current = history.value[historyIndex.value]
  if (current.createdTasks) {
    if (current.createdTasks.some(task =>
          JSON.stringify(task) !== JSON.stringify(tasksStore.tasks.find(item => item.id === task.id)))) {
      warning(changedPlan)
      dismissStageProposals()
      resetBoardHistory()
      return
    }
    const ids = new Set(current.createdTasks.map(task => task.id))
    tasksStore.tasks = tasksStore.tasks.filter(task => !ids.has(task.id))
  }
  dismissStageProposals()
  historyIndex.value--
  restoreSnapshot(historyIndex.value)
  if (current.createdTasks && branchesStore.getActiveBoard()?.shared) sharedSync.flushPush(branchesStore.activeBoardId)
}

function redo() {
  if (!canRedo.value || !canEditSharedBoard.value) return
  if (!historyHeadMatchesLiveGraph()) {
    warning(changedPlan)
    rebaseGraphHistory()
    return
  }
  const next = history.value[historyIndex.value + 1]
  if (next.createdTasks) {
    if (next.createdTasks.length > weekCapacity.value ||
        next.createdTasks.some(task => tasksStore.tasks.some(item => item.id === task.id))) {
      warning(changedPlan)
      resetBoardHistory()
      return
    }
    tasksStore.tasks.push(...JSON.parse(JSON.stringify(next.createdTasks)))
  }
  dismissStageProposals()
  historyIndex.value++
  restoreSnapshot(historyIndex.value)
  if (next.createdTasks && branchesStore.getActiveBoard()?.shared) sharedSync.flushPush(branchesStore.activeBoardId)
}

function syncNodesAndEdges() {
  isSyncingFlow.value = true
  const baseEdgeOptions = defaultEdgeOptions.value
  const previouslySelected = new Set(nodes.value.filter((node) => node.selected).map((node) => node.id))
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
  const sourceSide = parsePortHandle(connection.sourceHandle)?.side || 'right'
  const targetSide = parsePortHandle(connection.targetHandle)?.side || 'left'

  return {
    ...connection,
    source,
    target,
    sourceHandle: portHandleId(source, sourceSide),
    targetHandle: portHandleId(target, targetSide),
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
  // Dropping a handle without a valid target cancels the gesture, not the edge.
  if (!connection.source || !connection.target) {
    syncNodesAndEdges()
    return
  }

  const normalizedConnection = normalizeConnection(connection)
  const result = branchesStore.reconnectEdge(
    edge.id,
    normalizedConnection.source,
    normalizedConnection.target,
    normalizedConnection.sourceHandle,
    normalizedConnection.targetHandle
  )
  if (!result.ok) {
    syncNodesAndEdges()
    warning(result.reason || 'Связь недоступна')
    return
  }
  saveToHistory()
  flushActiveSharedBoard()
}

function onEdgesChange(changes: any[]) {
  if (isSyncingFlow.value) return

  const removedEdges = changes
    .filter((change) => change.type === 'remove' && change.id)
    .map((change) => change.id as string)
    .map((edgeId) =>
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
  const context = captureBoardMutation(true)
  if (!context) return
  if (selectedEdgeId.value) {
    deleteSelectedEdge()
    return
  }

  if (selectedNodeIds.value.length > 1) {
    const ids = new Set(selectedNodeIds.value)
    const ok = await confirm(`Удалить выбранные элементы (${ids.size})?`)
    if (!ok || !boardMutationStillCurrent(context) || selectedNodeIds.value.length !== ids.size ||
        !selectedNodeIds.value.every(id => ids.has(id))) return
    const deletedBranchIds = new Set(
      branchesStore.branches.filter((branch) => ids.has(branch.id)).map((branch) => branch.id)
    )

    
    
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
  const context = captureBoardMutation(true)
  const edgeId = selectedEdgeId.value
  const original = branchesStore.edges.find(item => item.id === edgeId)
  if (!context || !edgeId || !original) return
  const endpoints = [original.source, original.target, original.sourceHandle, original.targetHandle]

  if (settingsStore.boardConfirmEdgeDelete) {
    const ok = await confirm('Разорвать связь?', { confirmLabel: 'Разорвать' })
    if (!ok) return
  }
  if (!boardMutationStillCurrent(context) || selectedEdgeId.value !== edgeId) return
  const edge = branchesStore.edges.find(item => item.id === edgeId)
  if (!edge || ![edge.source, edge.target, edge.sourceHandle, edge.targetHandle].every((value, i) => value === endpoints[i])) return

  branchesStore.disconnectEdge(edge)
  selectedEdgeId.value = null
  selectedEdge.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function deleteSelectedBranch() {
  const context = captureBoardMutation(true)
  if (!context) return
  const selected = selectedNodeId.value
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (!node || node.type !== 'branch-node' || !node.data) return

  const branchData = node.data as Extract<BranchNodeData, { type: 'branch' }>
  const branch = branchesStore.branches.find((item) => item.id === branchData.branchId)
  if (!branch) return

  if (settingsStore.boardConfirmBranchDelete) {
    const ok = await confirm(`Удалить ветку «${branch.displayName}»?`)
    if (!ok) return
  }

  if (!boardMutationStillCurrent(context) || selectedNodeId.value !== selected ||
      !branchesStore.branches.some(item => item.id === branch.id)) return
  branchesStore.deleteBranch(branch.id)
  selectedNodeId.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function deleteSelectedMilestone() {
  const context = captureBoardMutation(true)
  if (!context) return
  const selected = selectedNodeId.value
  const node = nodes.value.find((item) => item.id === selectedNodeId.value)
  if (!node || node.type !== 'milestone-node' || !node.data?.milestone) return

  const milestone = node.data.milestone
  const ok = await confirm(`Удалить этап «${milestone.name}»?`)
  if (!ok || !boardMutationStillCurrent(context) || selectedNodeId.value !== selected ||
      !branchesStore.branches.some(branch => branch.milestones.some(item => item.id === milestone.id))) return

  branchesStore.deleteMilestone(milestone.id)
  selectedNodeId.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

function alignLayoutSmart(selectedVariantIndex?: number) {
  dismissStageProposals()
  if (!canEditSharedBoard.value || branchesStore.branches.length === 0) return

  const layoutDensity = boardLayoutDensity.value as 'compact' | 'normal' | 'wide'
  const density = {
    compact: { nodeSep: 28, rankSep: 72, componentGap: 40 },
    normal: { nodeSep: 40, rankSep: 96, componentGap: 48 },
    wide: { nodeSep: 56, rankSep: 128, componentGap: 64 },
  }[layoutDensity]

  const desktopVariants = [
    { direction: 'RL' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'справа налево' },
    { direction: 'TB' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'дерево сверху вниз' },
    { direction: 'BT' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'снизу вверх' },
    { direction: 'LR' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'слева направо' },
    { direction: 'TB' as const, packMode: 'column' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'колонка' },
  ]

  const mobileVariants = [
    { direction: 'TB' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'дерево сверху вниз' },
    { direction: 'RL' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'справа налево' },
    { direction: 'BT' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'снизу вверх' },
    { direction: 'LR' as const, packMode: 'grid' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'слева направо' },
    { direction: 'TB' as const, packMode: 'column' as const, nodeSep: density.nodeSep, rankSep: density.rankSep, componentGap: density.componentGap, label: 'колонка' },
  ]

  const variants = isMobile.value ? mobileVariants : desktopVariants

  const variant = selectedVariantIndex !== undefined ? selectedVariantIndex : (layoutVariant.value + 1) % 5
  layoutVariant.value = variant
  const selectedVariant = variants[variant]

  isAutoLayoutAnimating.value = true

  const measuredSizes = new Map<string, { width: number; height: number }>()
  nodes.value.forEach((node) => {
    const dimensions = (
      node as Node & { dimensions?: { width?: number; height?: number } }
    ).dimensions
    const width = Number(dimensions?.width) || 0
    const height = Number(dimensions?.height) || 0
    if (width > 0 && height > 0) measuredSizes.set(node.id, { width, height })
  })

  syncNodesAndEdges()

  const nodeIds = new Set(nodes.value.map((node) => node.id))
  const layoutEdges = branchesStore.edges.filter(
    (edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target)
  )

  const boardWidth =
    Math.round(boardWrapper.value?.getBoundingClientRect().width || 0) || undefined

  const { nodes: layoutedNodes, edges: syncedEdges } = applyNetworkLayout(
    nodes.value.map((node) => ({
      ...node,
      measured:
        measuredSizes.get(node.id) ??
        (node as Node & { dimensions?: { width: number; height: number } }).dimensions,
    })),
    layoutEdges,
    selectedVariant.direction,
    {
      rankSep: selectedVariant.rankSep,
      nodeSep: selectedVariant.nodeSep,
      marginX: Math.max(16, Math.min(40, uiStore.panelWidth * 0.18 + 8)),
      marginY: 16,
      snapGrid: 4,
      edgeGap: selectedVariant.rankSep,
      componentGap: selectedVariant.componentGap,
      packMode: selectedVariant.packMode,
      boardWidth,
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
      void fitView({
        padding: {
          top: '48px',
          right: '88px',
          bottom: '132px',
          left: '112px',
        },
        minZoom: 0.08,
        maxZoom: 0.9,
        duration: 320,
      })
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
  if (route.path !== '/app' || uiStore.activeNav !== 'board' || isMobile.value || event.defaultPrevented || event.isComposing) return
  // Escape still closes the board's own camera/proposal before the canvas-only gate.
  if (cameraRunning.value && event.key === 'Escape') {
    stopCamera()
    return
  }
  if (event.key === 'Escape' && stageProposals.value) {
    dismissStageProposals()
    return
  }
  const wrapper = boardWrapper.value
  const target = event.target instanceof Element ? event.target : null
  const active = document.activeElement
  const fromCanvas = (el: Element | null) => !el || el === document.body || el === document.documentElement || Boolean(wrapper?.contains(el))
  const overlayOpen = Array.from(document.querySelectorAll('.app-modal-overlay, .profile-panel, .notification-panel, .platform-coach, .guided-tour')).some(el => el.getClientRects().length > 0)
  const interaction = (el: Element | null) => Boolean(el?.closest('input, textarea, select, button, a[href], [contenteditable]:not([contenteditable="false"]), [role="button"], [role="tab"], [role="radio"], [role="menuitem"], [role="textbox"], [role="combobox"], [role="dialog"], [role="alertdialog"], [inert]'))
  if (!canHandleBoardShortcut({
    path: route.path, activeNav: uiStore.activeNav, mobile: isMobile.value,
    hasWrapper: Boolean(wrapper), defaultPrevented: event.defaultPrevented,
    composing: event.isComposing, fromCanvas: fromCanvas(target) && fromCanvas(active),
    interactive: interaction(target) || interaction(active), overlayOpen,
  })) return
  const key = event.key.toLowerCase()
  const mutation = ((event.ctrlKey || event.metaKey) && ['z', 'y', 'v'].includes(key)) || ['delete', 'backspace'].includes(key)
  if (mutation && !canEditSharedBoard.value) return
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
    if (!selectedNodeIds.value.length) return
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
  const context = captureBoardMutation()
  if (!context) return
  boardEditorContext = context
  editingMilestone.value = milestone
}

function openMilestoneCreator(position?: { x: number; y: number }) {
  const context = captureBoardMutation()
  if (!context) return
  boardEditorContext = context
  const sourceBranch = branchesStore.branches.find(
    (branch) =>
      branch.id === selectedNodeId.value ||
      branch.milestones.some((milestone) => milestone.id === selectedNodeId.value)
  )
  emptyMilestone.markerColor = sourceBranch?.markerColor || sourceBranch?.backgroundColor || '#d6d6d6'
  milestoneCreation = { boardId: branchesStore.activeBoardId, source: sourceBranch ? selectedNodeId.value : null, position }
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
    info('Нажмите на доске, чтобы разместить этап')
    return
  }

  openMilestoneCreator()
}

function handleCreateMilestone(data: Partial<Milestone>) {
  const creation = milestoneCreation
  if (!creation || creation.boardId !== branchesStore.activeBoardId || !boardMutationStillCurrent(boardEditorContext)) {
    warning('Доска изменилась. Выберите этап заново.')
    creatingMilestone.value = false
    return
  }
  const anchor = creation.source ? nodes.value.find(node => node.id === creation.source) : undefined
  if (creation.source && !anchor) {
    warning('Исходный этап больше недоступен.')
    creatingMilestone.value = false
    return
  }
  const position = creation.position || (anchor ? placeContinuation(frameOf(anchor), [], 1, nodes.value.map(frameOf))[1] : undefined)
  const update = { ...data, ...(position ? { position: { x: position.x, y: position.y } } : {}) }
  const newMilestone = creation.source
    ? branchesStore.createMilestoneFromSource(creation.source, update)
    : branchesStore.createStandaloneMilestone(update)
  if (!newMilestone) return

  creatingMilestone.value = false
  pendingCameraNode = newMilestone.id
  selectedNodeId.value = newMilestone.id
  setNodesSelected([newMilestone.id])
  guidedTour.handleAction('milestone-created')
  markCoachDone('milestone')
  saveToHistory()
  flushActiveSharedBoard()
}

function handleSaveMilestone(updates: Partial<Milestone>) {
  if (!editingMilestone.value || !boardMutationStillCurrent(boardEditorContext) ||
      !branchesStore.branches.some(branch => branch.milestones.some(item => item.id === editingMilestone.value?.id))) return
  branchesStore.updateMilestone(editingMilestone.value.id, updates)
  editingMilestone.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

async function handleDeleteMilestone() {
  if (!boardMutationStillCurrent(boardEditorContext)) return
  const context = captureBoardMutation(true)
  const milestone = editingMilestone.value
  if (!milestone || !boardMutationStillCurrent(context)) return

  if (settingsStore.confirmDangerActions) {
    const ok = await confirm(`Удалить этап «${milestone.name}»?`)
    if (!ok) return
  }

  if (!boardMutationStillCurrent(context) || editingMilestone.value?.id !== milestone.id ||
      !branchesStore.branches.some(branch => branch.milestones.some(item => item.id === milestone.id))) return
  branchesStore.deleteMilestone(milestone.id)
  editingMilestone.value = null
  saveToHistory()
  flushActiveSharedBoard()
}

function openBranchEditor(branchId: string) {
  const context = captureBoardMutation()
  const branch = branchesStore.branches.find((item) => item.id === branchId)
  if (branch && context) {
    boardEditorContext = context
    branchModal.value = { visible: true, branch }
  }
}

function openAddBranchModal() {
  const context = captureBoardMutation()
  if (!canAddBranch.value || !context) return
  boardEditorContext = context

  selectedNodeId.value = null
  selectedEdgeId.value = null
  selectedEdge.value = null
  setNodesSelected([])

  branchModal.value = { visible: true, branch: null }
  guidedTour.handleAction('branch-modal-open')
}

function handleSaveBranch(data: any) {
  if (!branchModal.value.visible || !boardMutationStillCurrent(boardEditorContext)) return
  if (branchModal.value.branch && !branchesStore.branches.some(item => item.id === branchModal.value.branch?.id)) return
  const isCreating = !branchModal.value.branch
  if (branchModal.value.branch) {
    branchesStore.updateBranch(branchModal.value.branch.id, {
      ...data,
      displayName: data.name,
    })
  } else {
    const createdBranch = branchesStore.addBranch(
      data.name,
      data.icon,
      data.description,
      [],
      data.markerColor || data.backgroundColor
    )
    if (createdBranch) pendingCameraNode = createdBranch.id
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
  if (!boardMutationStillCurrent(boardEditorContext)) return
  const context = captureBoardMutation(true)
  const branch = branchModal.value.branch
  if (!branch || !boardMutationStillCurrent(context)) return

  if (settingsStore.boardConfirmBranchDelete) {
    const ok = await confirm(`Удалить ветку «${branch.displayName}»?`)
    if (!ok) return
  }

  if (!boardMutationStillCurrent(context) || branchModal.value.branch?.id !== branch.id ||
      !branchesStore.branches.some(item => item.id === branch.id)) return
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
    const point = screenToFlowCoordinate({ x: mouseEvent.clientX, y: mouseEvent.clientY })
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
    const point = screenToFlowCoordinate({ x: mouseEvent.clientX, y: mouseEvent.clientY })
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
    const point = screenToFlowCoordinate({ x: mouseEvent.clientX, y: mouseEvent.clientY })
    const type = selectedNodeIds.value.length > 1 ? 'selection' : 'canvas'
    openContextMenu(type, point)
    return
  }

  if (placingMilestone.value) {
    placingMilestone.value = false
    const point = screenToFlowCoordinate({ x: mouseEvent.clientX, y: mouseEvent.clientY })
    openMilestoneCreator(point)
    return
  }

  selectedNodeId.value = null
  selectedEdgeId.value = null
  selectedEdge.value = null
  setNodesSelected([])
}

function onPaneDblClick(event: MouseEvent | TouchEvent) {
  const mouseEvent = event as MouseEvent
  
  if (mouseEvent.button !== 0) return
  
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
  const nodeId = contextMenu.value.nodeData.type === 'branch'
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
  success(`Перемещено в «${branch.displayName}»`)
  closeContextMenu()
}

function moveNodeToBoard(boardId: string) {
  if (!contextMenu.value.nodeData) return
  const nodeId = contextMenu.value.nodeData.type === 'branch'
    ? contextMenu.value.nodeData.branchId
    : selectedMilestoneBranch.value?.id
  if (!nodeId) return
  const target = branchesStore.boards.find((b) => b.id === boardId)
  if (!target) return
  const source = branchesStore.getActiveBoard()
  const ok = branchesStore.moveBranchToBoard(nodeId, boardId)
  if (!ok) {
    warning('Не удалось перенести ветку на доску. Попробуйте ещё раз')
    return
  }
  selectedNodeId.value = null
  setNodesSelected([])
  saveToHistory()
  success(`Перенесено на доску «${target.name}»`)
  if (source?.shared) void sharedSync.pushSharedBoard(source.id)
  if (target.shared) void sharedSync.pushSharedBoard(target.id)
  closeContextMenu()
}

function openEdgeTypeSelector(_edge: Edge) {
  
  closeContextMenu()
}

function changeEdgeType(edge: Edge, edgeType: 'sequence' | 'parallel' | 'depends') {
  branchesStore.updateEdgeType(edge.id, edgeType)
  saveToHistory()
  flushActiveSharedBoard()
  closeContextMenu()
}

let isNodeDragging = false
let dragBoardId = ''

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

function onNodeDragStart() {
  // Vue Flow owns the transient movement; persisting per pointer move triggers
  // reactive graph rebuilds and synchronization while the pointer is held.
  if (stageProposals.value) dismissStageProposals()
  dragBoardId = branchesStore.activeBoardId
  isNodeDragging = true
}

function onNodeDragStop({
  node,
  nodes: draggedNodes,
}: {
  node: Node
  nodes?: Node[]
}) {
  if (!isNodeDragging || dragBoardId !== branchesStore.activeBoardId || !canEditSharedBoard.value) {
    isNodeDragging = false
    dragBoardId = ''
    return
  }
  const moved = draggedNodes?.length ? draggedNodes : [node]
  applyDraggedPositions(moved.map(item => ({ ...item, position: { ...item.position } })))
  isNodeDragging = false
  dragBoardId = ''
  branchesStore.touchActiveBoard()
  syncNodesAndEdges()
  saveToHistory()
  const active = branchesStore.getActiveBoard()
  if (active?.shared) sharedSync.flushPush(active.id)
}

function rememberBoardCamera(viewport: ViewportTransform) {
  if (initialCameraPending || cameraBoardId !== branchesStore.activeBoardId || cameraRunning.value) return
  boardCameras.value[cameraBoardId] = { ...viewport }
}

async function initializeBoardCamera() {
  if (isMobile.value || !nodes.value.length) return
  const boardId = branchesStore.activeBoardId
  if (initialCameraPending) {
    initialCameraPending = false
    cameraBoardId = boardId
    const saved = boardCameras.value[boardId]
    if (saved) await setViewport(saved)
    else await fitBoardView()
  }
  if (boardId !== branchesStore.activeBoardId) return
  const nodeId = pendingCameraNode
  pendingCameraNode = undefined
  if (nodeId && findNode(nodeId)) await fitBoardView([nodeId])
}

// "Fit view" fits the entire board, not the most recently touched branch.
// Explicit search/creation framing can still focus a single node.
async function fitBoardView(nodeIds?: string[]) {
  if (previewFrames.value.length) return framePreview(previewFrames.value)
  if (isMobile.value) return
  await fitView({
    ...(nodeIds ? { nodes: nodeIds } : {}),
    padding: {
      top: '100px',
      right: '92px',
      bottom: '148px',
      left: '92px',
    },
    minZoom: 0.1,
    maxZoom: 1.1,
    duration: 240,
  })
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
      selectedNodeIds.value.length
        ? 'Выделение экспортировано в PNG'
        : 'Доска экспортирована в PNG'
    )
  } catch (error) {
    notifyError(error instanceof Error && error.message === BOARD_EXPORT_TOO_LARGE
      ? 'Доска слишком большая для PNG. Выделите часть доски и повторите экспорт.'
      : 'Не удалось экспортировать доску')
  }
}

onMounted(() => {
  branchesStore.refreshAllBranches()
  window.addEventListener('keydown', handleKeyDown)
  nextTick(() => {
    syncNodesAndEdges()
    saveToHistory()
  })
})

onUnmounted(() => {
  stopCamera(false)
  window.removeEventListener('keydown', handleKeyDown)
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

// Remote adoption is signalled synchronously, before another local graph action can append history.
watch(() => branchesStore.remoteGraphUpdate, invalidateRemoteGraphHistory, { flush: 'sync' })
watch(
  () => [branchesStore.branches, branchesStore.edges, defaultEdgeOptions.value],
  () => {
    if (isNodeDragging) return
    // Local graph handlers save their snapshot synchronously. An unmatched change came from elsewhere.
    if (historyIndex.value >= 0 && !isRestoring.value && !historyHeadMatchesLiveGraph()) rebaseGraphHistory()
    syncNodesAndEdges()
  },
  { immediate: true, deep: true, flush: 'post' }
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
    if (target.kind === 'plan') {
      uiStore.clearPendingNavTarget()
      nextTick(() => requestAnimationFrame(() => {
        if (branchesStore.activeBoardId === target.id) void fitBoardView()
      }))
      return
    }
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
.board-motion-controls {
  position: absolute;
  z-index: 4;
  inset-block-start: var(--space-4);
  inset-inline-start: 50%;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
  transform: translateX(-50%);
  border: var(--ui-border);
  border-radius: var(--radius-full);
  background: var(--color-surface-1);
}

.board-motion-controls__caption {
  color: var(--color-text-secondary);
  font-size: var(--text-sm);
  white-space: nowrap;
}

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
  /* Keep keyboard focus from scrolling the board and its toolbar. Vue Flow pans by transform. */
  overflow: clip;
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
  stroke-width: 1.65;
  stroke-linecap: round;
  stroke-linejoin: round;
}

:deep(.vue-flow__node.dragging .board-node-card) {
  border-color: var(--color-text-muted);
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
    background: color-mix(in srgb, var(--color-success) 8%, var(--color-surface-1));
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
  color: var(--color-success);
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
