import { isTimiTaskOverdue, timiLocalMinute } from '~/utils/timiTaskDue'
import { isMobileViewportNow } from '~/utils/mobileViewport'
import { targetStarterBoard } from '~/utils/installStarterPlan'
import { starterBoardRequest } from '~/utils/starterPlan'
import { accountWorkspaceIntent, isAccountWorkspaceConfirmation } from '~/shared/timiWorkspaceIntent'
import { normalizeTimiIconId, type TimiOptionIconId } from '~/shared/timiOptionIcons'
import { computed, ref, shallowRef } from 'vue'
import { timiAssistantText } from '~/shared/timiHistory'
import { MAX_TIMI_PLAN_STAGES, MAX_TIMI_PLAN_TASKS, MAX_TIMI_STAGE_TITLE, normalizeTimiPlanStages } from '~/shared/timiPlanLimits'
import { timiSyncGate, revertTimiDelta, type TimiSyncResult } from '~/shared/timiSyncGuard'
import { normalizeTimiInfoWidgets, type TimiInfoWidget } from '~/shared/timiNativeInfo'
import type { Edge, Node } from '@vue-flow/core'
import { useTasksStore } from '~/stores/tasks.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useRewardsStore } from '~/stores/rewards.store'
import { useNotificationsStore } from '~/stores/notifications.store'
import { useAuthStore } from '~/stores/auth.store'
import { useUserStore } from '~/stores/user.store'
import { getLocalDateKey } from '~/utils/analyticsMath'
import { buildWorkspaceSnapshot } from '~/utils/backup'
import { getBackendFetchOptions } from '~/utils/backend'
import { SHARED_EXPECTED_ACCOUNT_HEADER } from '~/shared/sharedAccountBinding'
import { useAutoLayout } from '~/composables/useAutoLayout'
import { planBranchLook, planStageLook, isBoardIcon, isHexColor } from '~/utils/planLook'
import { avoidStageOverlap, type StageFrame } from '~/utils/stageContinuation'
import { pluralRu } from '~/utils/pluralRu'
import { isArchivedTask } from '~/utils/taskArchive'
import { buildTimiPlanning, hasExistingTimiPlan, hasTimiChildTitleConflict, resolveTimiItem, timiProgression } from '~/utils/timiPlanning'
import { isReminderDateKey, isReminderTime } from '~/utils/reminderSchedule'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { useCalendarReminders } from '~/composables/useCalendarReminders'
import { useTimiDemoQuota, type TimiDemoQuota } from '~/composables/useTimiDemoQuota'
import { useTimiBoardActivity } from '~/composables/useTimiBoardActivity'
import type { Task, TaskType } from '~/types/task.types'
import type { BoardDoc, Branch, Milestone } from '~/types/branch.types'


export interface TimiOption {
  label: string
  icon?: string
}

export type TimiWidgetActionKind = 'complete' | 'snooze' | 'remove'

export interface TimiWidgetItem {
  icon?: string
  label: string
  value?: string
  hint?: string
  actions?: TimiWidgetActionKind[]
  parent?: number
}

export interface TimiWidget {
  kind: 'cards' | 'stats' | 'list'
  presentation?: 'sequence' | 'tree'
  title?: string
  items: TimiWidgetItem[]
}

export interface TimiActionReport {
  id: string
  kind: 'add' | 'archive' | 'remove' | 'complete' | 'update' | 'warn'
  text: string
  undoable?: boolean
  boardChange?: boolean
}

export type TimiSource = { title: string; url: string; imageUrl?: string; videoUrl?: string; poster?: string }

export function safeTimiSources(value: unknown): TimiSource[] {
  if (!Array.isArray(value)) return []
  const safeUrl = (raw: unknown) => {
    if (typeof raw !== 'string' || raw.length > 2048) return undefined
    try {
      const url = new URL(raw)
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined
    } catch { return undefined }
  }
  return value.slice(0, 6).flatMap((source): TimiSource[] => {
    const url = safeUrl(source?.url)
    if (!url || typeof source?.title !== 'string' || !source.title.trim()) return []
    return [{ title: source.title.trim().slice(0, 180), url, imageUrl: safeUrl(source.imageUrl), videoUrl: safeUrl(source.videoUrl), poster: safeUrl(source.poster) }]
  })
}

export interface TimiMessage {
  id: string
  role: 'agent' | 'user'
  text: string
  createdAt?: string
  question?: string | null
  options?: TimiOption[]
  actions?: TimiActionReport[]
  searched?: string
  sources?: TimiSource[]
  widget?: TimiWidget | null
  infoWidgets?: TimiInfoWidget[]
  planWidget?: TimiWidget | null
  receiptStatus?: 'verified' | 'pending' | 'unverifiable' | 'expired'
  liveWidget?: TimiLiveWidgetKind
  card?: TimiCard
  voice?: boolean
  photo?: boolean
  failed?: boolean
  queued?: boolean
}

const LIVE_WIDGETS = ['tasks', 'habits', 'calendar', 'stats', 'boards'] as const
export type TimiLiveWidgetKind = typeof LIVE_WIDGETS[number]
export type TimiVoiceGrant = { text: string; grant: string }
type VoiceReply = (reply: TimiVoiceGrant | null) => void
type StarterSend = { boardId: string; signal?: AbortSignal; result: (saved: boolean) => void }
type SendOptions = { card?: TimiCard; voice?: boolean; onVoiceReply?: VoiceReply; existingId?: string; starter?: StarterSend; directCardPlan?: boolean }
type ChatResponse = {
  chatId?: string
  failed?: boolean
  demoQuota?: TimiDemoQuota
  reply: {
    message: string
    question?: string | null
    options?: TimiOption[]
    actions?: TimiAction[]
    widget?: TimiWidget | null
    infoWidgets?: unknown
    liveWidget?: TimiLiveWidgetKind
  }
  persisted?: boolean
  actionReceipt?: { requestId: string; status: 'pending' }
  voiceActionsAuthorized?: boolean
  searched?: string | null
  sources?: TimiSource[]
  memory?: string[]
  speech?: TimiVoiceGrant | null
}

function planWidgetFromActions(actions: readonly TimiAction[]): TimiWidget | null {
  const plan = actions.find(action => action.kind === 'createBoardPlan')?.payload
  if (!plan) return null
  const stages = normalizeTimiPlanStages(plan.stages)
  if (!stages) return null
  const rawStages = plan.stages as Array<{ icon?: unknown }>
  const items = stages.map((stage, index): TimiWidgetItem => ({
    label: stage.title,
    icon: typeof rawStages[index]?.icon === 'string' ? normalizeTimiIconId(rawStages[index].icon) ?? undefined : undefined,
    parent: stage.parent,
    hint: [stage.description, ...stage.tasks.map(task => '• ' + task)].filter(Boolean).join('\n'),
  }))
  // Read-only, fully retained outline; not an assertion that the plan was applied.
  return { kind: 'cards', presentation: 'tree', title: 'Этапы плана (' + items.length + ')', items }
}

function answerMessage(id: string, { reply, searched, sources, failed }: ChatResponse): TimiMessage {
  if (!reply.message?.trim() && !reply.question?.trim()) throw new Error('Empty Timi response')
  if (failed) return { id, role: 'agent', text: reply.message, failed: true }
  const liveWidget = reply.liveWidget && LIVE_WIDGETS.includes(reply.liveWidget) ? reply.liveWidget : undefined
  return {
    id, role: 'agent', text: reply.message, question: reply.question, options: reply.options ?? [],
    searched: searched || undefined, sources: safeTimiSources(sources), widget: liveWidget ? null : reply.widget ?? null,
    infoWidgets: normalizeTimiInfoWidgets(reply.infoWidgets), planWidget: reply.question ? null : planWidgetFromActions(reply.actions ?? []), liveWidget,
  }
}

function conversationHistory(list: TimiMessage[], existingId?: string) {
  return list.filter(message => !message.queued && !message.failed && message.id !== existingId)
    .slice(-20).map(message => ({
      role: message.role === 'agent' ? 'assistant' : 'user',
      ...(message.role === 'user' && message.createdAt ? { createdAt: message.createdAt } : {}),
      text: message.role === 'agent'
        ? timiAssistantText(message.text, message.question, message.options)
        : message.text.slice(0, 2000),
    }))
}

export interface TimiChat {
  id: string
  serverId?: string
  title?: string
  loadFailed?: boolean
  messages: TimiMessage[]
}

export type TimiStatus = 'idle' | 'typing' | 'error'

export const TIMI_ERROR_TEXT = 'Ответ не сложился. Повторите попытку или напишите позже.'
export const TIMI_UNAVAILABLE_TEXT = 'Модель сейчас недоступна. Повторите запрос позже.'

export const TIMI_TASK_CAPTION = {
  one: 'задача',
  few: 'задачи',
  many: 'задач',
} as const

export const TIMI_DAY_PHRASES = [
  'Спросите Тими, с чего начать сегодня',
  'Расскажите Тими о задаче — он разложит её по шагам',
  'Спросите Тими, когда лучше выделить время на привычки',
  'Спросите Тими, что можно перенести на завтра',
  'Спросите Тими, что осталось до следующего этапа',
  'Подведите итоги недели вместе с Тими',
  'Спросите Тими, как начать сложную задачу',
  'Попросите Тими упростить большой план',
  'Спросите Тими, у каких задач скоро истечёт срок',
  'Перечислите дела, и Тими составит список задач',
] as const

export function dayOfYear(date: Date): number {
  const startOfYear = new Date(date.getFullYear(), 0, 1)
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  return Math.round((midnight.getTime() - startOfYear.getTime()) / 86400000) + 1
}

export function timiPhraseOfDay(now: Date = new Date()): string {
  return TIMI_DAY_PHRASES[dayOfYear(now) % TIMI_DAY_PHRASES.length]
}

const chats = ref<TimiChat[]>([{ id: 'chat-1', messages: [] }])
interface TimiCard {
  id: string
  kind: 'task' | 'milestone' | 'branch'
  title: string
  description?: string
  boardId: string
}

const pendingCard = shallowRef<TimiCard | null>(null)
const cardOpener = shallowRef<HTMLButtonElement | null>(null)
const activeChatId = ref('chat-1')
const status = ref<TimiStatus>('idle')
const draft = ref('')
let historyState = { loading: false, loaded: false }

type TimiPhase = 'context' | 'request' | 'model' | 'search' | 'sources' | 'plan' | 'tools' | 'apply'
const phase = ref<TimiPhase>('context')
const progressPresentation = shallowRef<{ phase: TimiPhase; label?: string; icon?: TimiOptionIconId } | null>(null)
const progressLabel = computed(() => {
  if (status.value === 'typing' && progressPresentation.value?.phase === phase.value && progressPresentation.value.label) return progressPresentation.value.label
  switch (phase.value) {
    case 'context': return 'Уточняю контекст…'
    case 'search': return 'Ищу информацию…'
    case 'sources': return 'Проверяю источники…'
    case 'plan': return 'Составляю план…'
    case 'tools': return 'Проверяю данные…'
    case 'apply': return 'Вношу изменения…'
    case 'model': return 'Анализирую…'
    default: return 'Уточняю контекст…'
  }
})
const progressIconId = computed(() => status.value === 'typing' && progressPresentation.value?.phase === phase.value ? progressPresentation.value.icon : undefined)

// The server exposes only actual work phases, never internal reasoning or prompt text.
function trackProgress(controller: AbortController, owner: string) {
  progressPresentation.value = null
  const requestId = globalThis.crypto?.randomUUID?.()
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  async function poll() {
    if (stopped || controller.signal.aborted || abortController !== controller || !cloudContextReady(owner)) return
    try {
      const response = await $fetch<{ phase: TimiPhase | null; label?: string; icon?: string }>('/api/ai/progress', {
        query: { requestId }, headers: timiAccountHeaders(owner), retry: 0, timeout: 5000, signal: controller.signal,
      })
      if (!stopped && !controller.signal.aborted && abortController === controller && response.phase &&
          ['context', 'model', 'search', 'sources', 'plan', 'tools'].includes(response.phase)) {
        phase.value = response.phase
        const label = typeof response.label === 'string' && response.label.length <= 80 && /^[\p{L}][\p{L} ,\-–—…]{4,79}$/u.test(response.label) ? response.label : undefined
        progressPresentation.value = { phase: response.phase, label, icon: label ? normalizeTimiIconId(response.icon) : undefined }
      }
    } catch { /* The main reply is independent of progress polling. */ }
    if (!stopped && !controller.signal.aborted) timer = setTimeout(poll, 1200)
  }
  if (requestId && import.meta.client) timer = setTimeout(poll, 700)
  return { requestId, stop() { stopped = true; clearTimeout(timer); if (abortController === controller) progressPresentation.value = null } }
}
const queued = ref<Array<{ id: string; text: string; boardId: string; card?: TimiCard }>>([])
const regeneratingId = ref<string | null>(null)
const regenerationError = ref<{ id: string; text: string } | null>(null)
let abortController: AbortController | null = null

const pendingChoices = ref<{ chatId: string; messageId: string; boardId: string } | null>(null)
const pendingWidgetReminders = new Set<string>()

const buildingPlan = ref(false)
const appliedActions = ref<TimiActionReport[]>([])

type TimiTaskBoardLink = {
  taskId: string
  boardId: string
  branchId?: string
  direct?: boolean
  milestoneIds?: string[]
  snapshotOnly?: boolean
}

type TimiUndoRecord =
  | { type: 'restoreTasks'; boardId: string; ids: string[]; links: TimiTaskBoardLink[] }
  | { type: 'restoreBoard'; board: BoardDoc; index: number; wasActive: boolean; fallbackBoardId: string }
  | { type: 'restoreMilestone'; boardId: string; branchId: string; milestone: Milestone; index: number; orderIds: string[]; edges: Edge[] }
  | { type: 'deleteCreatedBoard'; boardId: string; taskIds: string[] }
  | {
      type: 'restoreBoardGraph'
      boardId: string
      branches: Branch[]
      edges: Edge[]
      createdTaskIds: string[]
      taskUpdates: Array<{ id: string; previous: Task }>
    }
  | { type: 'restoreBoardPair'; graph: Array<{ boardId: string; branches: Branch[]; edges: Edge[] }> }
  | { type: 'deleteTasks'; ids: string[] }
  | { type: 'reopenTask'; id: string }
  | {
      type: 'undoHabit'
      id: string
      previousCompletedAt?: number
      at: number
      gain: number
      dateKey: string
    }
  | { type: 'updateTask'; id: string; previous: Record<string, unknown> }
  | { type: 'updateBoard'; id: string; name: string }
  | { type: 'updateMilestone'; boardId: string; id: string; previous: Partial<Milestone> }

let actionSeq = 1
const undoRegistry = new Map<string, TimiUndoRecord>()
const undoFingerprints = new Map<string, string>()
const handledRequests = new Set<string>()
function clearUndo() {
  undoRegistry.clear()
  undoFingerprints.clear()
}

// A snapshot undo must never replace unrelated newer edits. Ignore volatile
// sync metadata, but guard the exact entities and links the reversal touches.
function undoFingerprint(record: TimiUndoRecord): string {
  const boards = useBranchesStore()
  const tasks = useTasksStore()
  const task = (id: string) => ({
    task: tasks.tasks.find(row => row.id === id) ?? null,
    deleted: tasks.deletedTasks.find(row => row.id === id) ?? null,
    links: boards.getTaskBoardLinks(id),
  })
  const board = (id: string) => {
    const row = boards.boards.find(item => item.id === id)
    if (!row) return null
    return { name: row.name, shared: row.shared, role: row.role,
      branches: id === boards.activeBoardId ? boards.branches : row.branches,
      edges: id === boards.activeBoardId ? boards.edges : row.edges,
      tasks: row.tasks?.map(item => item.id) }
  }
  switch (record.type) {
    case 'restoreTasks': return JSON.stringify(record.ids.map(task))
    case 'restoreBoard': return JSON.stringify(board(record.board.id))
    case 'deleteCreatedBoard': return JSON.stringify([board(record.boardId), record.taskIds.map(task)])
    case 'restoreBoardPair': return JSON.stringify(record.graph.map(row => board(row.boardId)))
    case 'restoreBoardGraph': return JSON.stringify([board(record.boardId), [...record.createdTaskIds, ...record.taskUpdates.map(row => row.id)].map(task)])
    case 'restoreMilestone': {
      const target = record.boardId === boards.activeBoardId ? boards.branches : boards.boards.find(item => item.id === record.boardId)?.branches
      const branch = target?.find(item => item.id === record.branchId)
      return JSON.stringify([Boolean(branch), branch?.milestones.find(row => row.id === record.milestone.id) ?? null])
    }
    case 'deleteTasks': return JSON.stringify(record.ids.map(task))
    case 'reopenTask':
    case 'undoHabit': return JSON.stringify(task(record.id))
    case 'updateTask': {
      const current = tasks.tasks.find(row => row.id === record.id)
      return JSON.stringify(current ? Object.keys(record.previous).map(key => (current as unknown as Record<string, unknown>)[key] ?? null) : null)
    }
    case 'updateBoard': return JSON.stringify(boards.boards.find(item => item.id === record.id)?.name ?? null)
    case 'updateMilestone': {
      const target = record.boardId === boards.activeBoardId ? boards.branches : boards.boards.find(item => item.id === record.boardId)?.branches
      const current = target?.flatMap(row => row.milestones).find(row => row.id === record.id)
      return JSON.stringify(current ? Object.keys(record.previous).map(key => (current as unknown as Record<string, unknown>)[key] ?? null) : null)
    }
  }
}

type TimiReportDraft = Omit<TimiActionReport, 'id'> & { id?: string }

function pushReport(
  applied: TimiReportDraft[],
  kind: TimiActionReport['kind'],
  text: string,
  undo?: TimiUndoRecord,
): void {
  const id = `timi-action-${actionSeq++}`
  if (undo) undoRegistry.set(id, undo)
  applied.push({ id, kind, text, undoable: Boolean(undo) })
}

function cloneJson(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value))
}

function captureActionWorkspace() {
  const boards = useBranchesStore()
  const tasks = useTasksStore()
  const user = useUserStore()
  const rewards = useRewardsStore()
  boards.flushActiveBoard()
  return {
    boards: cloneJson(boards.$state) as typeof boards.$state,
    tasks: cloneJson(tasks.$state) as typeof tasks.$state,
    user: cloneJson(user.$state) as typeof user.$state,
    rewards: cloneJson(rewards.$state) as typeof rewards.$state,
  }
}
function rollbackRejectedTimiWrite(before: ReturnType<typeof captureActionWorkspace>, after: ReturnType<typeof captureActionWorkspace>) {
  const current = captureActionWorkspace()
  const next = revertTimiDelta(before, after, current)
  const selected = next.boards.boards.find(board => board.id === next.boards.activeBoardId) ?? next.boards.boards[0]
  if (selected) {
    next.boards.activeBoardId = selected.id
    next.boards.branches = selected.branches
    next.boards.edges = selected.edges as typeof next.boards.edges
  }
  useBranchesStore().$patch(state => Object.assign(state, next.boards))
  useTasksStore().$patch(state => Object.assign(state, next.tasks))
  useUserStore().$patch(state => Object.assign(state, next.user))
  useRewardsStore().$patch(state => Object.assign(state, next.rewards))
  clearUndo()
}

const PLAN_REQUEST_RE = /(план|планир|стратег|дорожн|roadmap|как достич|как добить|цел[ьи])/i

const activeChat = computed(
  () => chats.value.find((chat) => chat.id === activeChatId.value) ?? chats.value[0],
)
const messages = computed(() => activeChat.value.messages)

let nextId = 1

function setActiveMessages(next: TimiMessage[]) {
  chats.value = chats.value.map((chat) =>
    chat.id === activeChatId.value ? { ...chat, messages: next } : chat,
  )
}

function pushMessage(role: TimiMessage['role'], text: string, extra: Partial<TimiMessage> = {}) {
  const id = `timi-${nextId++}`
  appendMessage({ id, role, text, createdAt: new Date().toISOString(), ...extra })
  return id
}

// Keep queued turns at the end so each answer follows its own question.
function appendMessage(message: TimiMessage) {
  const list = [...messages.value]
  const index = message.queued ? -1 : list.findIndex(entry => entry.queued)
  list.splice(index < 0 ? list.length : index, 0, message)
  setActiveMessages(list)
}

const MEMORY_PREFIX = 'cof-timi-memory'
const MEMORY_LIMIT = 20

function memoryKey(owner: string): string {
  return `${MEMORY_PREFIX}:${owner}`
}

function readMemory(owner: string): string[] {
  if (!import.meta.client) return []
  try {
    const raw = localStorage.getItem(memoryKey(owner))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string').slice(0, MEMORY_LIMIT)
      : []
  } catch {
    return []
  }
}

const memory = ref<string[]>([])
let memoryOwner = ''

function persistMemory() {
  if (!import.meta.client || !memoryOwner) return
  try {
    localStorage.setItem(memoryKey(memoryOwner), JSON.stringify(memory.value.slice(0, MEMORY_LIMIT)))
  } catch {
    // Local storage can be unavailable in private browsing; the active session still works.
  }
}

function bindOwner(owner: string) {
  if (owner === memoryOwner) return
  useTimiBoardActivity().clear()
  abortController?.abort()
  regeneratingId.value = null
  regenerationError.value = null
  queued.value = []
  pendingChoices.value = null
  clearUndo()
  appliedActions.value = []
  pendingCard.value = null
  cardOpener.value = null
  handledRequests.clear()
  memoryOwner = owner
  historyState = { loading: false, loaded: false }
  draft.value = ''
  memory.value = readMemory(owner)
  chats.value = [{ id: 'chat-1', messages: [] }]
  activeChatId.value = 'chat-1'
  buildingPlan.value = false
  status.value = 'idle'
}

function currentOwner(): string {
  try {
    return useAuthStore().currentUser?.id ?? 'guest'
  } catch {
    return 'guest'
  }
}

const TIMI_SESSION_RETRY = 'Не удалось подтвердить аккаунт. Обновите страницу для сверки с облаком и повторите запрос.'
function cloudContextReady(owner = currentOwner()) {
  const auth = useAuthStore()
  return currentOwner() === owner && memoryOwner === owner && (owner === 'guest' || auth.authMode !== 'cloud' || auth.cloudSessionStatus === 'verified')
}
function timiAccountHeaders(owner: string) {
  return owner !== 'guest' && useAuthStore().authMode === 'cloud' ? { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } : undefined
}
function warnTimiSession() {
  useNotificationsStore().warning(TIMI_SESSION_RETRY)
}
function accountContextError(error: unknown) {
  const e = error as { statusCode?: number; status?: number; data?: { reason?: string; data?: { reason?: string } } } | undefined
  return (e?.statusCode ?? e?.status) === 401 || (e?.data?.data ?? e?.data)?.reason === 'account-mismatch'
}

function formatLocalStamp(value: number): string {
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function buildTimiSnapshot(activeBoardOnly = false, accountOnly = false, selectedTaskId?: string, selectedCard?: Pick<TimiCard, 'id' | 'kind' | 'boardId'>) {
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const today = getLocalDateKey(new Date())
  const activeBoard = branches.boards.find((board) => board.id === branches.activeBoardId)
  const selectedFirst = (boardId: string | undefined, kind: 'branch' | 'milestone', id: string) =>
    Number(Boolean(selectedCard && selectedCard.boardId === boardId && selectedCard.kind === kind && selectedCard.id === id))
  const visibleBoards = (activeBoardOnly || accountOnly
    ? (activeBoard ? [activeBoard] : [])
    : activeBoard
      ? [activeBoard, ...branches.boards.filter(board => board.id !== activeBoard.id)]
      : branches.boards || []).slice(0, 30)
  const allBoardGraphs = (branches.boards || []).map((board) => ({
    board,
    branches: board.id === activeBoard?.id ? branches.branches : (board.branches || []),
    edges: board.id === activeBoard?.id ? branches.edges : ((board.edges || []) as Edge[]),
  }))
  const boardGraphs = visibleBoards.map(board => allBoardGraphs.find(graph => graph.board.id === board.id)).filter(
    (graph): graph is NonNullable<typeof graph> => Boolean(graph),
  )
  const boardIdsByTask = new Map<string, string[]>()
  for (const graph of allBoardGraphs) {
    const ids = new Set<string>((graph.board.shared ? graph.board.tasks || [] : []).filter(task => task.type !== 'HABIT').map(task => task.id))
    for (const branch of graph.branches) {
      for (const id of [...(branch.taskIds || []), ...(branch.directTaskIds || [])]) ids.add(id)
      for (const stage of branch.milestones || []) for (const id of stage.taskIds || []) ids.add(id)
    }
    for (const id of ids) {
      const current = boardIdsByTask.get(id) || []
      current.push(graph.board.id)
      boardIdsByTask.set(id, current)
    }
  }
  const taskIds = activeBoardOnly ? new Set(branches.getActiveBoardTaskIds({ strict: true })) : null
  const selectedStandalone = selectedTaskId && !boardIdsByTask.has(selectedTaskId) && tasks.tasks.some(task => task.id === selectedTaskId && task.type.startsWith('TASK_') && !task.sharedBoardIds?.length)
  if (selectedStandalone && selectedTaskId) taskIds?.add(selectedTaskId)
  const eligible = tasks.tasks.filter(task => !accountOnly || !task.sharedBoardIds?.length)
  const planningTasks = taskIds
    ? eligible.filter(task => task.type === 'HABIT' || taskIds.has(task.id))
    : eligible
  const now = new Date()
  const personalTasks = accountOnly ? eligible.filter(task => task.type.startsWith('TASK_')) : []
  const personalHabits = accountOnly ? eligible.filter(task => task.type === 'HABIT') : []
  const nowLocal = timiLocalMinute(now)
  let timezone: string | null
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || null
  } catch {
    timezone = null
  }
  const planning = buildTimiPlanning(
    planningTasks, branches.branches, branches.edges, useCalendarEventsStore().events, nowLocal,
  )
  const stageIdsByTask = new Map<string, string[]>()
  for (const graph of boardGraphs) {
    for (const branch of graph.branches) {
      for (const stage of branch.milestones || []) {
        for (const taskId of stage.taskIds || []) {
          const ids = stageIdsByTask.get(taskId) || []
          ids.push(stage.id)
          stageIdsByTask.set(taskId, ids)
        }
      }
    }
  }
  const relevantTaskRecords = eligible.filter(task =>
    task.type.startsWith('TASK_') && (
      !activeBoardOnly ||
      (boardIdsByTask.get(task.id) || []).includes(activeBoard?.id || '') ||
      (branches.boards.length === 1 && !boardIdsByTask.has(task.id)) ||
      (selectedStandalone && task.id === selectedTaskId)
    ),
  )
  const workspaceTasks = relevantTaskRecords
    .slice(0, 200)
    .map(task => {
      const linkedBoardIds = boardIdsByTask.get(task.id) || []
      const legacyBoardIds = linkedBoardIds.length
        ? linkedBoardIds
        : branches.boards.length === 1 && activeBoard
          ? [activeBoard.id]
          : []
      return {
        id: task.id,
        updatedAt: task.updatedAt,
        title: task.title.slice(0, 160),
        type: task.type,
        done: Boolean(task.done),
        archived: Boolean(task.archivedAt),
        due: task.targetDate || undefined,
        time: task.targetTime || undefined,
        onBoard: legacyBoardIds.length > 0,
        boardIds: legacyBoardIds.slice(0, 30),
        stageIds: (stageIdsByTask.get(task.id) || []).slice(0, 10),
      }
    })
  const snapshot = {
    activeBoard: activeBoard ? { id: activeBoard.id, name: activeBoard.name } : null,
    ...(activeBoardOnly ? { activeBoardOnly: true as const } : {}),
    ...(accountOnly ? { accountOnly: true as const } : {}),
    mobile: isMobileViewportNow(),
    activeBoardBranches: (branches.branches || []).map((branch) => ({
      id: branch.id,
      name: branch.displayName.slice(0, 100),
    })).sort((a, b) => selectedFirst(activeBoard?.id, 'branch', b.id) - selectedFirst(activeBoard?.id, 'branch', a.id)).slice(0, 40),
    nowLocal,
    timezone,
    readOnly: !accountOnly && (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy'),
    ...planning,
    tasks: workspaceTasks,
    ...(accountOnly ? {
      tasks: personalTasks.slice(0, 40).map(task => ({
        id: task.id, updatedAt: task.updatedAt, title: task.title.slice(0, 160), type: task.type, done: task.done,
        archived: Boolean(task.archivedAt), due: task.targetDate, time: task.targetTime,
        boardIds: undefined, stageIds: undefined, onBoard: undefined,
      })),
      habits: personalHabits.slice(0, 20).map(task => ({ id: task.id, title: task.title.slice(0, 120) })),
      deletedTasks: tasks.deletedTasks.filter(task => !task.sharedBoardIds?.length && (task.type.startsWith('TASK_') || task.type === 'HABIT')).slice(0, 20).map(task => ({ id: task.id, title: task.title.slice(0, 160), type: task.type })),
      planning: { ...planning.planning, partial: personalTasks.length > 40 || personalHabits.length > 20 },
    } : {}),
    reminders: useNotificationsStore().reminders.slice(0, 10).map((reminder) => ({
      id: reminder.id,
      text: reminder.text,
      at: formatLocalStamp(reminder.at),
      ...(reminder.at <= now.getTime() ? { overdue: true } : {}),
    })),
    friends: [] as string[],
    boards: boardGraphs.map(({ board, branches: graphBranches, edges: graphEdges }) => {
      const branchNodes = graphBranches.map(branch => ({
        id: branch.id,
        name: branch.displayName.slice(0, 100),
      })).sort((a, b) => selectedFirst(board.id, 'branch', b.id) - selectedFirst(board.id, 'branch', a.id)).slice(0, 40)
      const boardTasks = tasks.tasks.filter(task =>
        task.type.startsWith('TASK_') && (boardIdsByTask.get(task.id) || []).includes(board.id),
      )
      const totalStages = graphBranches.reduce((sum, branch) => sum + (branch.milestones || []).length, 0)
      const stages = graphBranches.flatMap(branch =>
        (branch.milestones || []).map(milestone => ({
          id: milestone.id,
          title: milestone.name.slice(0, MAX_TIMI_STAGE_TITLE),
          branchId: branch.id,
          branch: branch.displayName.slice(0, 80),
          taskIds: (milestone.taskIds || []).slice(0, 40),
          status: milestone.achieved ? 'completed' : milestone.status,
          tasks: (milestone.taskIds || []).length,
        })),
      ).sort((a, b) => selectedFirst(board.id, 'milestone', b.id) - selectedFirst(board.id, 'milestone', a.id) ||
        Number(b.status === 'active') - Number(a.status === 'active')).slice(0, 40)
      return {
        id: board.id,
        revision: board.revision, updatedAt: board.updatedAt,
        name: board.name,
        branches: graphBranches.length,
        branchNodes,
        role: board.role ?? (board.shared ? undefined : 'owner'),
        shared: Boolean(board.shared),
        taskIds: [...boardIdsByTask.entries()].filter(([, ids]) => ids.includes(board.id)).map(([id]) => id).slice(0, MAX_TIMI_PLAN_TASKS),
        totalTasks: boardTasks.filter(task => !task.archivedAt).length,
        openTasks: boardTasks.filter(task => !task.done && !task.archivedAt).length,
        overdueTasks: boardTasks.filter(task => !task.done && !task.archivedAt && isTimiTaskOverdue(task.targetDate, task.targetTime, nowLocal)).length,
        completedTasks: boardTasks.filter(task => task.done && !task.archivedAt).length,
        archivedTasks: boardTasks.filter(task => Boolean(task.archivedAt)).length,
        branchesPartial: graphBranches.length > 40,
        stagesPartial: totalStages > 40,
        partial: graphBranches.length > 40 || totalStages > 40 || graphEdges.length > 80 ||
          graphBranches.some(branch => (branch.milestones || []).some(stage => (stage.taskIds || []).length > 40)) ||
          [...boardIdsByTask.values()].filter(ids => ids.includes(board.id)).length > MAX_TIMI_PLAN_TASKS,
        dependencies: graphEdges
          .filter(edge => stages.some(stage => stage.id === edge.source) && stages.some(stage => stage.id === edge.target))
          .map(edge => [edge.source, edge.target] as [string, string])
          .slice(0, 80),
        dependenciesPartial: graphEdges.length > 80,
        stages,
      }
    }),
    boardsPartial: !activeBoardOnly && !accountOnly && branches.boards.length > visibleBoards.length,
    tasksPartial: accountOnly ? personalTasks.length > 40 : relevantTaskRecords.length > 200 || [...boardIdsByTask.values()].some(ids => ids.length > 30) || [...stageIdsByTask.values()].some(ids => ids.length > 10),
    stats: {
      doneToday: tasks.completionLog.filter(
        (entry) => getLocalDateKey(new Date(entry.at)) === today,
      ).length,
    },
  }
  // Keep the all-board context below the server's bounded 100k-character limit. When trimming,
  // mark the affected collections partial so the server refuses ambiguous name-based writes.
  const snapshotSize = () => {
    let bytes = 0
    for (const char of JSON.stringify(snapshot)) {
      const point = char.codePointAt(0)!
      bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4
    }
    return bytes
  }
  let trimPass = 0
  while (snapshotSize() > 86_000 && trimPass < 16) {
    const taskRows = snapshot.tasks || []
    let changed = false
    snapshot.boards = snapshot.boards.map(board => {
        const stageRows = board.stages || []
        const branchRows = board.branchNodes || []
        const boardTaskIds = board.taskIds || []
        const dependencyRows = board.dependencies || []
        const nextStages = stageRows.length > 8 ? Math.max(8, Math.floor(stageRows.length * 0.75)) : stageRows.length
        const nextBranches = branchRows.length > 8 ? Math.max(8, Math.floor(branchRows.length * 0.75)) : branchRows.length
        const nextTaskIds = boardTaskIds.length > 10 ? Math.max(10, Math.floor(boardTaskIds.length * 0.75)) : boardTaskIds.length
        const nextDependencies = dependencyRows.length > 10 ? Math.max(10, Math.floor(dependencyRows.length * 0.75)) : dependencyRows.length
        if (nextStages < stageRows.length || nextBranches < branchRows.length || nextTaskIds < boardTaskIds.length || nextDependencies < dependencyRows.length) changed = true
        return {
          ...board,
          stages: stageRows.slice(0, nextStages),
          branchNodes: branchRows.slice(0, nextBranches),
          taskIds: boardTaskIds.slice(0, nextTaskIds),
          dependencies: dependencyRows.slice(0, nextDependencies),
          stagesPartial: Boolean(board.stagesPartial || nextStages < stageRows.length),
          branchesPartial: Boolean(board.branchesPartial || nextBranches < branchRows.length),
          dependenciesPartial: Boolean(board.dependenciesPartial || nextDependencies < dependencyRows.length),
          partial: Boolean(board.partial || nextStages < stageRows.length || nextBranches < branchRows.length || nextTaskIds < boardTaskIds.length || nextDependencies < dependencyRows.length),
        }
      })
    if (!changed && taskRows.length > 40) {
      const nextLength = Math.max(40, Math.floor(taskRows.length * 0.75))
      snapshot.tasks = taskRows.slice(0, nextLength)
      snapshot.tasksPartial = true
      changed = true
    } else if (!changed && taskRows.length > 10) {
      snapshot.tasks = taskRows.slice(0, Math.max(10, Math.floor(taskRows.length * 0.5)))
      snapshot.tasksPartial = true
      changed = true
    }
    if (!changed && snapshot.boards.length > 1) {
      snapshot.boards = snapshot.boards.slice(0, Math.max(1, Math.floor(snapshot.boards.length * 0.75)))
      snapshot.boardsPartial = true
      changed = true
    }
    if (!changed) break
    trimPass += 1
  }
  return snapshot
}

interface TimiAction {
  kind: string
  payload: Record<string, unknown>
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

const BULK_DELETABLE_TYPES: TaskType[] = ['TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR', 'HABIT']

async function refreshTaskReminder(task: Task, reports?: TimiReportDraft[]) {
  const { syncTaskReminder } = useCalendarReminders()
  try {
    await syncTaskReminder(task.id)
  } catch {
    if (reports) pushReport(reports, 'warn', 'Не удалось обновить напоминание. Проверьте время в календаре.')
  }
}

const SCOPED_BOARD_CHANGES = new Set([
  'createTask', 'completeTask', 'archiveTask', 'updateTask', 'deleteTask', 'deleteTasks',
  'updateBoard', 'createBoardPlan', 'linkStages', 'advancePlan', 'addStageTasks',
  'updateMilestone', 'moveMilestone', 'deleteMilestone', 'createMilestone',
  'createBranch', 'updateBranch', 'deleteBranch', 'moveBranchToBoard', 'decorateBranch', 'decorateBoard',
])

const VISIBLE_BOARD_CHANGES = new Set([
  ...SCOPED_BOARD_CHANGES, 'createBoard', 'deleteBoard', 'updateBranch', 'moveBranchToBoard',
])

/** Fingerprint the currently bound board graph before and after a scoped mutation. */
function activeBoardFingerprint(branches: ReturnType<typeof useBranchesStore>, tasks: ReturnType<typeof useTasksStore>): string | null {
  try {
    const board = branches.getActiveBoard()
    if (!board) return ''
    const linked = new Set<string>()
    for (const branch of branches.branches) {
      for (const id of [...branch.taskIds, ...(branch.directTaskIds || [])]) linked.add(id)
      for (const stage of branch.milestones) for (const id of stage.taskIds) linked.add(id)
    }
    return JSON.stringify([
      board.id, board.name, board.icon, board.markerColor,
      branches.branches,
      branches.edges.map(edge => [edge.id, edge.source, edge.target, edge.sourceHandle, edge.targetHandle, edge.type, edge.data]),
      tasks.tasks.filter(task => linked.has(task.id)).map(task =>
        [task.id, task.title, task.done, task.type, task.archivedAt, task.targetDate, task.targetTime]),
    ])
  } catch {
    // Unexpected graph data must never prevent an authorised action.
    return null
  }
}

type ReceiptStatus = NonNullable<TimiMessage['receiptStatus']>
async function verifyActionReceipt(requestId: string, controller: AbortController, owner: string, chatId: string, expectedCount: number): Promise<ReceiptStatus> {
  const valid = () => !controller.signal.aborted && cloudContextReady(owner) && activeChatId.value === chatId
  for (let attempt = 0; attempt < 3 && valid(); attempt++) {
    // The existing application sync is asynchronous. Do not retry the write,
    // just ask the server whether the specific authorised effects now exist.
    if (attempt) await new Promise(resolve => setTimeout(resolve, 700))
    if (!valid()) break
    try {
      const result = await $fetch<{ status?: ReceiptStatus; verifiedCount?: number; total?: number }>('/api/ai/receipt', {
        method: 'POST', body: { requestId }, headers: timiAccountHeaders(owner), signal: controller.signal, retry: 0, timeout: 5000,
      })
      if (valid() && result.status === 'verified') return result.total === expectedCount && result.verifiedCount === expectedCount && expectedCount > 0 ? 'verified' : 'unverifiable'
      if (valid() && result.status && ['unverifiable','expired'].includes(result.status)) return result.status
    } catch { /* No server confirmation: the local action remains local only. */ }
  }
  return 'pending'
}

async function applyActions(
  actions: TimiAction[] | undefined,
  mobileWorkspace: boolean,
  boardId: string,
  accountOnly = false,
  activeBoardOnly = false,
  reminderEffects?: Task[],
): Promise<TimiActionReport[]> {
  clearUndo()
  if (!actions?.length) return []
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const applied: TimiReportDraft[] = []

  // Reject the whole bundle: follow-up actions may depend on switching boards.
  if (mobileWorkspace && actions.some(action => action.kind === 'createBoard' || action.kind === 'deleteBoard')) {
    return [{ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Создание и удаление досок доступно только на компьютере.' }]
  }

  // A local batch can be rolled back safely before any external side effect.
  // Cloud sharing and reminder creation require independent confirmed turns.
  const requiresRemote = actions.some(action => action.kind === 'createReminder' ||
    action.kind === 'createBoard' && (action.payload?.shared === true ||
      Array.isArray(action.payload?.collaborators) && action.payload.collaborators.length > 0))
  if (requiresRemote && actions.length > 1) {
    return [{ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Облачные действия выполняются отдельно. Пакет не применён.' }]
  }
  const transactional = !requiresRemote && (actions.length > 1 || actions.some(action => ['createBoardPlan','createMilestone','deleteTasks','addStageTasks','advancePlan','moveBranchToBoard'].includes(action.kind)))
  const user = useUserStore()
  const rewards = useRewardsStore()
  branches.flushActiveBoard()
  const previous = transactional ? {
    board: cloneJson(branches.$state) as typeof branches.$state,
    tasks: cloneJson(tasks.$state) as typeof tasks.$state,
    user: cloneJson(user.$state) as typeof user.$state,
    rewards: cloneJson(rewards.$state) as typeof rewards.$state,
  } : null
  const deferredReminders: Task[] = []
  const controller = abortController
  const owner = currentOwner()
  const expectedBoard = boardId
  const rollback = () => {
    if (!previous || owner !== currentOwner()) return
    branches.$patch(state => Object.assign(state, previous.board))
    tasks.$patch(state => Object.assign(state, previous.tasks))
    user.$patch(state => Object.assign(state, previous.user))
    rewards.$patch(state => Object.assign(state, previous.rewards))
    clearUndo()
  }
  const boardActivity = useTimiBoardActivity().begin(controller?.signal)
  try {
  for (const action of actions) {
    if (controller?.signal.aborted || owner !== currentOwner()) break
    const before = applied.length
    const payload = action.payload || {}
    const boardIdsBeforeAction = new Set(branches.boards.map(board => board.id))
    const taskIdsBeforeAction = new Set(tasks.tasks.map(task => task.id))
    const originalActionBoardId = branches.activeBoardId
    const actionBoardId = str(payload.boardId) || (['updateBoard','deleteBoard'].includes(action.kind) ? str(payload.id) : '') || expectedBoard
    const targetTaskId = str(payload.id)
    const accountHabitAction = action.kind === 'completeTask' &&
      tasks.tasks.some(task => task.id === targetTaskId && task.type === 'HABIT')
    const standaloneTaskAction = ['updateTask', 'completeTask', 'deleteTask', 'archiveTask'].includes(action.kind) &&
      !accountHabitAction && !str(payload.boardId) &&
      tasks.tasks.some(task => task.id === targetTaskId && task.type.startsWith('TASK_')) &&
      branches.getTaskBoardIds(targetTaskId).length === 0
    const namedBoardPlan = action.kind === 'createBoardPlan' && str(payload.name) && !str(payload.boardId) && !mobileWorkspace
    const boardScopedAction = !accountOnly && SCOPED_BOARD_CHANGES.has(action.kind) &&
      !accountHabitAction && !standaloneTaskAction && action.kind !== 'deleteTasks' &&
      action.kind !== 'createBoard' && action.kind !== 'deleteBoard' && !namedBoardPlan
    try {
    if (activeBoardOnly && (['deleteTasks','createBoard','deleteBoard','moveBranchToBoard','resetAnalytics'].includes(action.kind) || (action.kind === 'updateBoard' && str(payload.id) !== expectedBoard))) {
      pushReport(applied, 'warn', 'Действие выходит за границы выбранной карточки.')
      continue
    }
    if (boardScopedAction) {
      if (activeBoardOnly && actionBoardId !== expectedBoard) {
        pushReport(applied, 'warn', 'Выбранная карточка относится к другой доске.')
        continue
      }
      const targetBoard = branches.boards.find(item => item.id === actionBoardId)
      if (!targetBoard || targetBoard.role === 'viewer' || targetBoard.role === 'copy' ||
          (targetBoard.shared && !['owner', 'editor', 'member'].includes(targetBoard.role ?? ''))) {
        pushReport(applied, 'warn', 'Не удалось выбрать доску или у вас нет прав на её изменение.')
        continue
      }
      if (actionBoardId !== branches.activeBoardId) branches.setActiveBoard(actionBoardId, { claimLegacy: false })
    }
    const graphBefore = boardScopedAction
      ? { branches: cloneJson(branches.branches) as Branch[], edges: cloneJson(branches.edges) as Edge[] }
      : null
    const tasksBefore = boardScopedAction
      ? new Map(tasks.tasks.map(task => [task.id, cloneJson(task) as Task]))
      : null
    const visualBefore = VISIBLE_BOARD_CHANGES.has(action.kind) ? activeBoardFingerprint(branches, tasks) : null
    const activeBoard = branches.getActiveBoard()
    if (boardScopedAction &&
      (!activeBoard || activeBoard.role === 'viewer' || activeBoard.role === 'copy')) {
      pushReport(applied, 'warn', 'У выбранной доски нет прав на изменение.')
      continue
    }
    const scopedIds = new Set([
      ...branches.getActiveBoardTaskIds({ strict: true }),
      ...(activeBoard?.tasks || []).map(task => task.id),
    ])
    const bulkTaskIds = action.kind === 'deleteTasks' && Array.isArray(payload.ids)
      ? new Set(payload.ids.filter((id): id is string => typeof id === 'string'))
      : new Set<string>()
    const actionTasks = tasks.tasks.filter(task => (!accountOnly || !task.sharedBoardIds?.length) && (accountOnly || task.type === 'HABIT' || scopedIds.has(task.id) ||
      task.id === targetTaskId && standaloneTaskAction || bulkTaskIds.has(task.id)))
    const taskEditableAcrossBoards = (taskId: string, allowStandalone = false, requireTargetBoard = true) => {
      if (!tasks.canEditTask(taskId)) return false
      const memberships = branches.getTaskBoardIds(taskId)
      if (!memberships.length) {
        const legacySingleBoardTask = branches.boards.length === 1 &&
          actionBoardId === branches.activeBoardId &&
          branches.getActiveBoardTaskIds({ strict: true }).includes(taskId)
        return (allowStandalone || legacySingleBoardTask) && tasks.tasks.some(task => task.id === taskId)
      }
      return (!requireTargetBoard || memberships.includes(actionBoardId)) && memberships.every(boardId => {
        const board = branches.boards.find(item => item.id === boardId)
        return Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
          (!board!.shared || ['owner', 'editor', 'member'].includes(board!.role ?? ''))
      })
    }
    if (['updateTask', 'completeTask', 'deleteTask', 'archiveTask'].includes(action.kind) &&
        !accountHabitAction && !taskEditableAcrossBoards(str(payload.id), standaloneTaskAction || accountOnly, !accountOnly)) {
      pushReport(applied, 'warn', 'Задача больше не доступна для изменения на всех связанных досках.')
      continue
    }
    if (action.kind === 'advancePlan' &&
        actionTasks.some(task => task.type.startsWith('TASK_') && scopedIds.has(task.id) && !taskEditableAcrossBoards(task.id))) {
      pushReport(applied, 'warn', 'Этап содержит задачи на досках, где нет прав на изменение.')
      continue
    }
    if (accountOnly && !['createTask', 'createHabit', 'updateTask', 'completeTask', 'archiveTask', 'deleteTask', 'deleteTasks', 'resetAnalytics', 'restoreTask', 'unarchiveTask', 'reopenTask'].includes(action.kind)) {
      pushReport(applied, 'warn', 'Запрос касается личных данных, не доски.')
      continue
    }
    if (action.kind === 'createTask' || action.kind === 'updateTask') {
      if ((payload.dueDate && !isReminderDateKey(payload.dueDate)) ||
          (payload.dueTime && !isReminderTime(payload.dueTime))) {
        pushReport(applied, 'warn', 'Проверьте дату и время задачи.')
        continue
      }
    }
    switch (action.kind) {
      case 'createTask': {
        const title = str(payload.title)
        if (!title) break
        const type = (str(payload.type) || 'TASK_DAY') as TaskType
        if (!type.startsWith('TASK_')) { pushReport(applied, 'warn', 'Не добавил задачу: выбран неверный тип.'); break }
        const archived = payload.archived === true || !tasks.canAddTask(type)
        const dueTime = str(payload.dueTime)
        if (dueTime && (!payload.dueDate || type !== 'TASK_DAY')) {
          pushReport(applied, 'warn', 'Для точного времени укажите дату задачи на день.')
          break
        }
        const created = tasks.addTask({
          title,
          type,
          tagIds: [],
          targetDate: str(payload.dueDate) || undefined,
          targetTime: dueTime || undefined,
          archivedAt: archived ? Date.now() : undefined,
        })
        if (created) {
          const period = {TASK_DAY:'день',TASK_WEEK:'неделю',TASK_MONTH:'месяц',TASK_YEAR:'год'}[type as 'TASK_DAY' | 'TASK_WEEK' | 'TASK_MONTH' | 'TASK_YEAR']
          const schedule = ` (на ${period}${created.targetDate ? `, до ${created.targetDate}` : ''}${created.targetTime ? ` в ${created.targetTime}` : ''})`
          if (!accountOnly) branches.linkTaskToActiveBoard(created.id)
          pushReport(
            applied,
            archived ? 'archive' : 'add',
            archived
              ? `Добавил в архив «${created.title}»${schedule}`
              : `Добавил задачу «${created.title}»${schedule}`,
            { type: 'deleteTasks', ids: [created.id] },
          )
          if (dueTime && !archived) deferredReminders.push(created)
        } else pushReport(applied, 'warn', `Не добавил «${title}»: лимит задач на период`)
        break
      }
      case 'completeTask': {
        const id = str(payload.id)
        const title = str(payload.title).toLowerCase()
        const task = id
          ? actionTasks.find((item) => item.id === id)
          : resolveTimiItem(actionTasks.filter(item => !item.done && !item.archivedAt), title, item => item.title)
        if (!task || task.done || task.archivedAt) {
          pushReport(applied, 'warn', 'Уточните открытую задачу. Не удалось однозначно выбрать её для завершения.')
          break
        }
        const wasHabit = task.type === 'HABIT'
        const wasDone = task.done
        const previousCompletedAt = task.lastCompletedAt
        const userStore = useUserStore()
        const pointsBefore = userStore.leaguePoints
        tasks.completeTask(task.id)
        let undo: TimiUndoRecord | undefined
        if (wasHabit) {
          const at = task.lastCompletedAt
          if (at && at !== previousCompletedAt) {
            undo = {
              type: 'undoHabit',
              id: task.id,
              previousCompletedAt,
              at,
              gain: userStore.leaguePoints - pointsBefore,
              dateKey: getLocalDateKey(new Date(at)),
            }
          }
        } else if (!wasDone && task.done) {
          undo = { type: 'reopenTask', id: task.id }
        }
        if (!undo) {
          pushReport(applied, 'warn', 'Статус задачи не изменился.')
          break
        }
        pushReport(applied, 'complete', `Отметил «${task.title}»`, undo)
        if (task.type !== 'HABIT') deferredReminders.push(task)
        break
      }
      case 'createHabit': {
        const title = str(payload.title)
        if (!title) break
        if (payload.frequency && payload.frequency !== 'daily') { pushReport(applied, 'warn', 'Пока доступны только ежедневные привычки.'); break }
        const habit = tasks.addTask({ title, type: 'HABIT', tagIds: [] })
        if (habit) pushReport(applied, 'add', `Добавил ежедневную привычку «${habit.title}»`, { type: 'deleteTasks', ids: [habit.id] })
        else pushReport(applied, 'warn', `Не добавил привычку «${title}»: лимит`)
        break
      }
      case 'updateTask': {
        const id = str(payload.id)
        const title = str(payload.title).toLowerCase()
        const task = id
          ? actionTasks.find((item) => item.id === id)
          : resolveTimiItem(actionTasks.filter(item => !item.done && !item.archivedAt), title, item => item.title)
        if (!task) {
          pushReport(applied, 'warn', 'Уточните задачу. Не удалось однозначно выбрать её для изменения.')
          break
        }
        const newTitle = str(payload.newTitle)
        const type = str(payload.type).toUpperCase()
        if (type && (task.type === 'HABIT' || !type.startsWith('TASK_'))) { pushReport(applied, 'warn', 'Не меняю привычку на задачу или наоборот.'); break }
        const dueDate = str(payload.dueDate)
        const dueTime = str(payload.dueTime)
        if (dueTime && (!(dueDate || task.targetDate) || (type || task.type) !== 'TASK_DAY')) {
          pushReport(applied, 'warn', 'Для точного времени укажите дату задачи на день.')
          break
        }
        if (type && type !== task.type && !tasks.canChangeTaskType(task.id, type as TaskType)) {
          pushReport(applied, 'warn', 'В этом периоде уже нет свободных мест для задачи.')
          break
        }
        const updates: Record<string, unknown> = {}
        if (dueTime) updates.targetTime = dueTime
        else if (type && type !== 'TASK_DAY' && task.targetTime) updates.targetTime = undefined
        if (newTitle) updates.title = newTitle
        if (type) updates.type = type
        if (dueDate) updates.targetDate = dueDate
        if (!Object.keys(updates).length) break
        const previous: Record<string, unknown> = {}
        for (const key of Object.keys(updates)) {
          previous[key] = (task as unknown as Record<string, unknown>)[key]
        }
        if (!tasks.updateTask(task.id, updates as never)) {
          pushReport(applied, 'warn', 'Задача больше недоступна для изменения.')
          break
        }
        pushReport(applied, 'update', `Обновил «${newTitle || task.title}»`, {
          type: 'updateTask',
          id: task.id,
          previous,
        })
        if (task.targetTime || previous.targetTime) deferredReminders.push(task)
        break
      }
      case 'updateBoard': {
        const id = str(payload.id)
        const name = str(payload.name)
        if (!id || !name) break
        const board = branches.boards.find((item) => item.id === id)
        if (!board) break
        if (board.role === 'viewer' || board.role === 'copy' || (board.shared && !['owner', 'editor'].includes(board.role ?? ''))) {
          applied.push({ kind: 'warn', text: `Доска «${board.name}» открыта только для просмотра` })
          break
        }
        if (board.name === name) break
        const previous = board.name
        branches.updateBoard(id, { name })
        pushReport(applied, 'update', `Переименовал доску «${previous}» в «${name}»`, {
          type: 'updateBoard',
          id,
          name: previous,
        })
        break
      }
      case 'updateMilestone': {
        const id = str(payload.id)
        const name = str(payload.name)
        const description = str(payload.description)
        const taskIds = Array.isArray(payload.taskIds)
          ? payload.taskIds.map((value) => str(value)).filter(id => id && actionTasks.some(task => task.id === id))
          : []
        const rawStatus = str(payload.status)
        const status = ['pending', 'active', 'completed'].includes(rawStatus)
          ? (rawStatus as Milestone['status'])
          : null
        if (!id || (!name && !description && !taskIds.length && !status)) break
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не обновляю: доска открыта только для просмотра' })
          break
        }
        let current: Milestone | null = null
        for (const branch of branches.branches) {
          const milestone = branch.milestones.find((item) => item.id === id)
          if (milestone) {
            current = milestone
            break
          }
        }
        if (!current) break
        const previous = current.name
        const updates: Partial<Milestone> = {}
        if (name) updates.name = name
        if (description) updates.description = description
        if (taskIds.length) {
          updates.taskIds = [...new Set([...(current.taskIds || []), ...taskIds])]
        }
        if (status) updates.status = status
        const previousFields: Partial<Milestone> = {}
        if (name) previousFields.name = current.name
        if (description) previousFields.description = current.description
        if (taskIds.length) previousFields.taskIds = [...(current.taskIds || [])]
        if (status) previousFields.status = current.status
        branches.updateMilestone(id, updates)
        const undo: TimiUndoRecord = { type: 'updateMilestone', boardId: branches.activeBoardId, id, previous: previousFields }
        if (name && name !== previous) {
          pushReport(applied, 'update', `Переименовал этап «${previous}» в «${name}»`, undo)
        } else if (description) {
          pushReport(applied, 'update', `Обновил описание этапа «${previous}»`, undo)
        } else if (status) {
          const statusLabel =
            status === 'completed' ? 'завершён' : status === 'active' ? 'активен' : 'ожидает'
          pushReport(applied, 'update', `Этап «${previous}» теперь ${statusLabel}`, undo)
        } else {
          pushReport(
            applied,
            'update',
            `Привязал задач к этапу «${previous}»: ${taskIds.length}`,
            undo,
          )
        }
        break
      }
      case 'moveMilestone': {
        const id = str(payload.id)
        const branchName = str(payload.branch)
        if (!id || !branchName) break
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не переношу: доска открыта только для просмотра' })
          break
        }
        let milestone: Milestone | null = null
        for (const branch of branches.branches) {
          const found = branch.milestones.find((item) => item.id === id)
          if (found) {
            milestone = found
            break
          }
        }
        if (!milestone) break
        const target = branches.branches.find((item) =>
          item.id === branchName || item.displayName.toLocaleLowerCase() === branchName.toLocaleLowerCase(),
        )
        if (!target) {
          applied.push({ kind: 'warn', text: `Не нашёл ветку «${branchName}» на выбранной доске` })
          break
        }
        const currentBranch = branches.branches.find((item) =>
          item.milestones.some((entry) => entry.id === id),
        )
        if (currentBranch?.id === target.id) {
          applied.push({ kind: 'warn', text: `Этап уже в ветке «${branchName}»` })
          break
        }
        branches.moveMilestoneToBranch(id, target.id)
        applied.push({ kind: 'update', text: `Перенёс этап «${milestone.name}» в ветку «${target.displayName}»` })
        break
      }
      case 'restoreTask': {
        const task = accountOnly && tasks.deletedTasks.find(item => item.id === str(payload.id) && !item.sharedBoardIds?.length)
        if (!task) break
        const restored=tasks.restoreTask(task.id)
        if (restored) {
          pushReport(applied, 'add', `Восстановил из корзины «${restored.title}»`)
          deferredReminders.push(restored)
        }
        else pushReport(applied, 'warn', 'Не удалось восстановить: лимит задач.')
        break
      }
      case 'unarchiveTask': {
        const task=accountOnly && actionTasks.find(item=>item.id===str(payload.id) && item.archivedAt)
        if (!task) break
        const type=str(payload.type) as TaskType
        const restored=tasks.unarchiveTask(task.id, type || undefined)
        if (restored) { pushReport(applied,'update',`Вернул из архива «${restored.title}»`); deferredReminders.push(restored) }
        else pushReport(applied,'warn','Не удалось вернуть из архива: лимит задач.')
        break
      }
      case 'reopenTask': {
        const task=accountOnly && actionTasks.find(item=>item.id===str(payload.id) && item.done)
        if (!task) break
        const restored=tasks.reopenTask(task.id)
        if (restored) { pushReport(applied,'update',`Вернул в работу «${restored.title}»`); deferredReminders.push(restored) }
        else pushReport(applied,'warn','Не удалось вернуть задачу в работу: лимит.')
        break
      }
      case 'archiveTask': {
        const id = str(payload.id)
        const task = actionTasks.find(item => item.id === id)
        if (!task || task.done || task.archivedAt || !task.type.startsWith('TASK_')) {
          pushReport(applied, 'warn', 'Задача уже закрыта, в архиве или недоступна.')
          break
        }
        tasks.archiveTask(task.id)
        if (!task.archivedAt) break
        pushReport(applied, 'archive', `Перенёс в архив «${task.title}»`, { type: 'updateTask', id, previous: { archivedAt: undefined } })
        deferredReminders.push(task)
        break
      }
      case 'deleteTask': {
        const id = str(payload.id)
        if (!id) break
        const task = actionTasks.find((item) => item.id === id)
        if (!task) break
        const links = branches.getTaskBoardLinks(task.id).map(link => ({ ...link, taskId: task.id }))
        tasks.deleteTask(task.id)
        if (tasks.tasks.some(item => item.id === task.id)) { pushReport(applied, 'warn', 'Не удалось удалить задачу или привычку.'); break }
        deferredReminders.push(task)
        pushReport(applied, 'remove', `Удалил «${task.title}»`, {
          type: 'restoreTasks', boardId: branches.activeBoardId, ids: [task.id], links,
        })
        break
      }
      case 'deleteTasks': {
        const except = Array.isArray(payload.exceptTypes)
          ? new Set(
              payload.exceptTypes.filter(
                (item): item is TaskType =>
                  typeof item === 'string' &&
                  (BULK_DELETABLE_TYPES as string[]).includes(item),
              ),
            )
          : null
        const excepted: Set<string> = except ?? new Set(['HABIT'])
        const includeArchived = payload.includeArchived === true
        const approvedIds = Array.isArray(payload.ids) ? new Set(payload.ids.filter(id => typeof id === 'string')) : null
        if (!approvedIds?.size) break
        const deletedIds: string[] = []
        const deletedLinks: TimiTaskBoardLink[] = []
        for (const task of [...actionTasks]) {
          if (!approvedIds.has(task.id)) continue
          if (task.done || excepted.has(task.type)) continue
          if (!includeArchived && isArchivedTask(task)) continue
          if (!taskEditableAcrossBoards(task.id, true, false)) continue
          const links = branches.getTaskBoardLinks(task.id).map(link => ({ ...link, taskId: task.id }))
          if (!tasks.deleteTask(task.id)) continue
          deferredReminders.push(task)
          deletedLinks.push(...links)
          deletedIds.push(task.id)
        }
        if (deletedIds.length !== approvedIds.size) { pushReport(applied, 'warn', 'Часть выбранных задач недоступна.'); break }
        if (!deletedIds.length) break
        const caption = pluralRu(
          deletedIds.length,
          TIMI_TASK_CAPTION.one,
          TIMI_TASK_CAPTION.few,
          TIMI_TASK_CAPTION.many,
        )
        pushReport(
          applied,
          'remove',
          !mobileWorkspace && except && except.size === 1 && except.has('HABIT')
            ? `Удалил всё, кроме привычек (${deletedIds.length} ${caption})`
            : `Удалил ${deletedIds.length} ${caption} — можно вернуть`,
          { type: 'restoreTasks', boardId: branches.activeBoardId, ids: [...deletedIds], links: deletedLinks },
        )
        break
      }
      case 'deleteBoard': {
        const id = str(payload.id)
        if (!id) break
        const board = branches.boards.find((item) => item.id === id)
        if (!board) break
        if (board.shared || (board.role && board.role !== 'owner')) {
          applied.push({
            kind: 'warn',
            text: `Общую доску «${board.name}» не удаляю — это только вручную`,
          })
          break
        }
        if (branches.boards.length <= 1) {
          applied.push({ kind: 'warn', text: 'Не удаляю последнюю доску' })
          break
        }
        branches.flushActiveBoard()
        const previousBoard = cloneJson(board) as BoardDoc
        const boardIndex = branches.boards.findIndex((item) => item.id === id)
        const wasActive = branches.activeBoardId === id
        if (!branches.deleteBoard(id)) {
          pushReport(applied, 'warn', `Не удалось удалить доску «${board.name}»`)
          break
        }
        pushReport(applied, 'remove', `Удалил доску «${board.name}» — можно вернуть`, {
          type: 'restoreBoard',
          board: previousBoard,
          index: boardIndex,
          wasActive,
          fallbackBoardId: branches.activeBoardId,
        })
        break
      }
      case 'updateBranch': {
        const branch = branches.branches.find(item => item.id === str(payload.id) && !item.detached)
        const name = str(payload.name)
        if (!branch || !name || branches.getActiveBoard()?.role === 'viewer' || branches.getActiveBoard()?.role === 'copy') break
        const previous = branch.displayName
        branches.updateBranch(branch.id, { displayName: name })
        if (branch.displayName === name && previous !== name) pushReport(applied, 'update', `Переименовал ветку «${previous}» в «${name}»`)
        break
      }
      case 'moveBranchToBoard': {
        const source = branches.getActiveBoard()
        const target = branches.boards.find(item => item.id === str(payload.targetBoardId))
        const branch = branches.branches.find(item => item.id === str(payload.id) && !item.detached)
        if (activeBoardOnly || !source || !target || !branch || source.shared || target.shared ||
          (source.role && source.role !== 'owner') || (target.role && target.role !== 'owner')) break
        const graph = [
          { boardId: source.id, branches: cloneJson(branches.branches) as Branch[], edges: cloneJson(branches.edges) as Edge[] },
          { boardId: target.id, branches: cloneJson(target.branches) as Branch[], edges: cloneJson(target.edges) as Edge[] },
        ]
        if (branches.moveBranchToBoard(branch.id, target.id)) pushReport(applied, 'update', `Перенёс ветку «${branch.displayName}» со связанными этапами на доску «${target.name}»`, { type: 'restoreBoardPair', graph })
        break
      }
      case 'deleteBranch': {
        const branch = branches.branches.find(item => item.id === str(payload.id) && !item.detached)
        if (!branch || branches.getActiveBoard()?.role === 'viewer' || branches.getActiveBoard()?.role === 'copy') break
        const hasStages = branch.milestones.length > 0
        branches.deleteBranch(branch.id)
        if (!branches.branches.some(item => item.id === branch.id && !item.detached))
          pushReport(applied, 'remove', hasStages ? `Отсоединил ветку «${branch.displayName}», этапы сохранены` : `Удалил ветку «${branch.displayName}»`)
        break
      }
      case 'deleteMilestone': {
        const id = str(payload.id)
        if (!id) break
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не удаляю этап: доска открыта только для просмотра' })
          break
        }
        let milestoneName = ''
        let branchForUndo: Branch | null = null
        for (const branch of branches.branches) {
          const milestone = branch.milestones.find((item) => item.id === id)
          if (milestone) {
            milestoneName = milestone.name
            branchForUndo = branch
            break
          }
        }
        if (!milestoneName || !branchForUndo) {
          for (const board of branches.boards) {
            for (const branch of board.branches || []) {
              const milestone = (branch.milestones || []).find((item) => item.id === id)
              if (!milestone) continue
              pushReport(
                applied,
                'warn',
                `Этап «${milestone.name}» на доске «${board.name}» — открой её, чтобы удалить`,
              )
              break
            }
            if (applied.some((item) => item.text.includes('открой её'))) break
          }
          break
        }
        const milestoneIndex = branchForUndo.milestones.findIndex((item) => item.id === id)
        const previousMilestone = cloneJson(branchForUndo.milestones[milestoneIndex]) as Milestone
        const previousDeletes = [...undoRegistry.values()].filter(
          (record): record is Extract<TimiUndoRecord, { type: 'restoreMilestone' }> => record.type === 'restoreMilestone',
        )
        const orderIds = previousDeletes.find(
          (record) => record.branchId === branchForUndo.id && record.orderIds.includes(id),
        )?.orderIds ?? branchForUndo.milestones.map((item) => item.id)
        const connectedEdges = [...branches.edges, ...previousDeletes.flatMap((record) => record.edges)]
          .filter((edge) => edge.source === id || edge.target === id)
        const removedEdges = cloneJson(
          [...new Map(connectedEdges.map((edge) => [edge.id, edge])).values()],
        ) as Edge[]
        branches.deleteMilestone(id)
        pushReport(applied, 'remove', `Удалил этап «${milestoneName}» — можно вернуть`, {
          type: 'restoreMilestone',
          boardId: branches.activeBoardId,
          branchId: branchForUndo.id,
          milestone: previousMilestone,
          index: orderIds.indexOf(id),
          orderIds,
          edges: removedEdges,
        })
        break
      }
      case 'resetAnalytics': {
        if (activeBoardOnly) { pushReport(applied, 'warn', 'Сброс аналитики требует отдельного запроса для аккаунта.'); break }
        const reset = tasks.resetCompletionStats(true)
        const restarted = reset.tasks + reset.habits
        const caption = pluralRu(
          restarted,
          TIMI_TASK_CAPTION.one,
          TIMI_TASK_CAPTION.few,
          TIMI_TASK_CAPTION.many,
        )
        applied.push({
          kind: 'complete',
          text: restarted
            ? `Обнулил аналитику и уровни: в работу вернулось ${restarted} ${caption}`
            : 'Обнулил аналитику и уровни',
        })
        break
      }
      case 'createBoard': {
        const name = str(payload.name)
        if (!name) break
        if (branches.boards.some(board => board.name.toLocaleLowerCase() === name.trim().slice(0, 48).toLocaleLowerCase())) {
          pushReport(applied, 'warn', `Доска «${name}» уже существует.`)
          break
        }
        const createdBoard = branches.addBoard({ name }, { claimUnlinked: false })
        if (!createdBoard) {
          pushReport(applied, 'warn', 'Достигнут лимит досок. Следующие действия не применены.')
          return applied.map(row => ({ ...row, id: row.id ?? `timi-action-${actionSeq++}` }))
        }
        applied.push({ kind: 'add', text: `Создал доску «${name}»` })
        const collaborators = Array.isArray(payload.collaborators) ? payload.collaborators.filter((item): item is string => typeof item === 'string').slice(0, 5) : []
        if (payload.shared === true || collaborators.length) {
          const shared = await useSharedBoardSync().shareBoard(createdBoard.id, { silent: true })
          if (!shared) { pushReport(applied, 'warn', 'Доска создана, но общий доступ не открыт.'); break }
          pushReport(applied, 'update', 'Общий доступ открыт.')
          if (collaborators.length) {
            const api = useFriends()
            await api.refresh({ silent: true })
            for (const collaborator of collaborators) {
              const matches = api.friends.value.filter(entry => entry.user.name.trim().toLowerCase() === collaborator.trim().toLowerCase())
              if (matches.length !== 1) { pushReport(applied, 'warn', `Не удалось однозначно найти друга «${collaborator}».`); continue }
              if (owner !== currentOwner() || controller?.signal.aborted) break
              const ok = await api.inviteToBoard(createdBoard.id, matches[0]!.user.id)
              pushReport(applied, ok ? 'add' : 'warn', ok ? `Приглашение отправлено: ${collaborator}` : `Не удалось пригласить: ${collaborator}`)
            }
          }
        }
        break
      }
      case 'linkStages': {
        const fromQuery = str(payload.from)
        const toQuery = str(payload.to)
        if (!fromQuery || !toQuery) break
        const allStages = branches.branches.flatMap(item => item.milestones)
        const findStage = (query: string) => resolveTimiItem(allStages, query, item => item.name)
        const fromStage = findStage(fromQuery)
        const toStage = findStage(toQuery)
        if (!fromStage || !toStage) {
          applied.push({
            kind: 'warn',
            text: `Уточните названия этапов для связи: «${fromQuery}» → «${toQuery}»`,
          })
          break
        }
        const linked = branches.connectNodes(fromStage.id, toStage.id)
        if (!linked.ok) {
          applied.push({ kind: 'warn', text: linked.reason || 'Не удалось соединить этапы' })
          break
        }
        applied.push({
          kind: 'update',
          text: `Связал этап «${fromStage.name}» → «${toStage.name}»`,
        })
        break
      }
      case 'advancePlan': {
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не двигаю план: доска открыта только для просмотра' })
          break
        }
        const stages: Milestone[] = branches.branches.flatMap((branch) => branch.milestones)
        if (!stages.length) {
          applied.push({ kind: 'warn', text: 'На выбранной доске пока нет этапов' })
          break
        }
        const step = timiProgression(branches.branches, branches.edges)
        if ('reason' in step) {
          pushReport(applied, 'warn', step.reason === 'blocked'
            ? 'Сначала завершите связанные этапы.'
            : 'Есть несколько вариантов. Уточните, какой этап завершить и какой начать.')
          break
        }
        const { current, next } = step
        if (current) branches.updateMilestone(current.id, { status: 'completed' })
        if (next) {
          branches.updateMilestone(next.id, { status: 'active' })
          for (const id of next.taskIds || []) {
            const task = tasks.tasks.find(item => item.id === id)
            if (task?.archivedAt && tasks.canAddTask(task.type)) tasks.unarchiveTask(task.id)
          }
        }
        applied.push({
          kind: 'update',
          text: current
            ? next
              ? `Закрыл этап «${current.name}». Следующий шаг — «${next.name}»`
              : step.left ? `Закрыл этап «${current.name}». Выберите следующую ветку.`
                : `Закрыл этап «${current.name}». Все этапы плана пройдены`
            : next
              ? `Следующий шаг — «${next.name}»`
              : 'Все этапы уже закрыты',
        })
        break
      }
      case 'addStageTasks': {
        const stageQuery = str(payload.stage) || str(payload.id)
        const tasksRaw = Array.isArray(payload.tasks)
          ? payload.tasks.map((value) => str(value)).filter(Boolean).slice(0, 8)
          : []
        if (!stageQuery || !tasksRaw.length) break
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не добавляю задачи: доска открыта только для просмотра' })
          break
        }
        const target = resolveTimiItem(
          branches.branches.flatMap(item => item.milestones), stageQuery, item => item.name,
        )
        if (!target) {
          applied.push({ kind: 'warn', text: `Уточните этап «${stageQuery}»` })
          break
        }
        const currentMilestone = target
        const createdIds: string[] = []
        const known = new Set(tasks.tasks.filter(task => target.taskIds.includes(task.id))
          .map(task => task.title.trim().toLowerCase()))
        for (const title of tasksRaw) {
          if (known.has(title.toLowerCase())) continue
          known.add(title.toLowerCase())
          const task = tasks.addTask({ title, type: 'TASK_WEEK' as TaskType, tagIds: [], archivedAt: target.status !== 'active' || !tasks.canAddTask('TASK_WEEK' as TaskType) ? Date.now() : undefined })
          if (task) createdIds.push(task.id)
        }
        if (!createdIds.length) {
          pushReport(applied, 'warn', 'Новые задачи не добавлены. Проверьте повторы и лимит задач на неделю.')
          break
        }
        const nextTaskIds = [...new Set([...(currentMilestone.taskIds || []), ...createdIds])]
        branches.updateMilestone(currentMilestone.id, { taskIds: nextTaskIds })
        applied.push({
          kind: 'add',
          text:
            createdIds.length === tasksRaw.length
              ? `Разбил этап «${currentMilestone.name}» на ${createdIds.length} задач`
              : `Добавил ${createdIds.length} из ${tasksRaw.length} задач к этапу «${currentMilestone.name}»`,
        })
        break
      }
      case 'decorateBranch': {
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не оформляю ветку: доска открыта только для просмотра' })
          break
        }
        const query = str(payload.branch)
        const branch = query
          ? resolveTimiItem(branches.branches, query, item => item.displayName)
          : branches.branches.length === 1 ? branches.branches[0] : undefined
        if (!branch) {
          applied.push({ kind: 'warn', text: 'Уточните, какую ветку оформить' })
          break
        }
        const index = Math.max(0, branches.branches.indexOf(branch))
        const auto = planBranchLook(index)
        const color = str(payload.color)
        const icon = str(payload.icon)
        const markerColor = isHexColor(color) ? color : auto.markerColor
        const nextIcon = icon && isBoardIcon(icon) ? icon : auto.icon
        branches.updateBranch(branch.id, { markerColor, icon: nextIcon })
        applied.push({
          kind: 'update',
          text: `Оформил ветку «${branch.displayName}»: цвет ${markerColor}, иконка ${nextIcon}`,
        })
        break
      }
      case 'decorateBoard': {
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        if (activeBoard?.role === 'viewer' || activeBoard?.role === 'copy') {
          applied.push({ kind: 'warn', text: 'Не оформляю: доска открыта только для просмотра' })
          break
        }
        const stages: Array<{ id: string; title: string }> = []
        branches.branches.forEach((branch) => {
          branch.milestones.forEach((milestone) => {
            stages.push({ id: milestone.id, title: milestone.name })
          })
        })
        if (!stages.length) break
        stages.forEach((stage, index) => {
          const look = planStageLook(stage.title, index)
          branches.updateMilestone(stage.id, {
            icon: look.icon,
            markerColor: look.markerColor,
          })
        })
        applied.push({
          kind: 'update',
          text: `Оформил ${stages.length} этапов по порядку`,
        })
        break
      }
      case 'createBoardPlan': {
        const planStages = normalizeTimiPlanStages(payload.stages)
        if (!planStages) {
          pushReport(applied, 'warn', 'План не применён: ожидается корректное дерево из 1–' + MAX_TIMI_PLAN_STAGES + ' этапов с задачами и связями.')
          break
        }

        const sourceStageId = str(payload.sourceStageId)
        const sourceBranchId = str(payload.sourceBranchId)
        const sourceBranch = sourceStageId ? branches.branches.find(branch => branch.milestones.some(stage => stage.id === sourceStageId))
          : sourceBranchId ? branches.branches.find(branch => branch.id === sourceBranchId && !branch.detached) : undefined
        const sourceStage = sourceBranch?.milestones.find(stage => stage.id === sourceStageId)
        if ((sourceStageId && sourceBranchId) || (sourceStageId && !sourceStage) || (sourceBranchId && !sourceBranch)) {
          pushReport(applied, 'warn', 'Исходный этап больше недоступен. План не изменён.')
          break
        }
        const anchorId = sourceStage?.id || sourceBranch?.id
        const anchorPosition = sourceStage?.position || sourceBranch?.position
        const occupied: StageFrame[] = anchorId ? branches.branches.flatMap(branch => [
          ...(branch.detached ? [] : [{ id: branch.id, ...(branch.position ?? { x: 100, y: 100 }), width: 240, height: 142 }]),
          ...branch.milestones.map(stage => ({ id: stage.id, ...stage.position, width: 220, height: 142 })),
        ]) : []
        const boardName = anchorId ? '' : str(payload.name)
        if (!boardName && !branches.boards.some(board => board.id === branches.activeBoardId)) {
          pushReport(applied, 'warn', 'План остался в чате: выберите активную доску для записи.')
          break
        }
        const existingPlan = !boardName && (anchorId
          ? hasTimiChildTitleConflict(branches.branches, branches.edges, anchorId, planStages.filter(stage => stage.parent === undefined).map(stage => stage.title))
          : hasExistingTimiPlan(branches.branches, planStages.map(stage => stage.title)))
        if (existingPlan) {
          pushReport(applied, 'warn', anchorId ? 'У выбранной карточки уже есть такой этап. План не применён: риск дубликатов.' : 'Такой план уже есть на текущей доске. Повторно этапы не создаю.')
          break
        }
        if (boardName && !str(payload.boardId) && !mobileWorkspace) {
          const createdBoard = branches.addBoard({ name: boardName }, { claimUnlinked: false })
          if (!createdBoard) {
            applied.push({ kind: 'warn', text: 'Не создаю план: уже максимум досок' })
            break
          }
        }
        const activeBoard = branches.boards.find((item) => item.id === branches.activeBoardId)
        // A self-contained branch leaves the previous stages and graph intact.
        const existingBottom = Math.max(0, ...branches.branches.flatMap(branch => [
          branch.position?.y ?? 0, ...branch.milestones.map(stage => stage.position?.y ?? 0),
        ]))
        const hadExistingNodes = branches.branches.length > 0
        const planBranch = sourceBranch ?? branches.addBranch(boardName || str(payload.planLabel) || planStages[0]?.title || activeBoard?.name || 'Цель', 'target')
        const branchIndex = Math.max(0, branches.branches.indexOf(planBranch))
        const branchLook = planBranchLook(branchIndex)
        if (!anchorId) branches.updateBranch(planBranch.id, {
          icon: branchLook.icon,
          markerColor: branchLook.markerColor,
        })

        const milestones = planStages.map((stage) =>
          branches.addMilestoneWithoutEdge(planBranch.id, stage.title),
        )
        const expectedLinks = new Set<string>()
        let missingLinks = 0
        milestones.forEach((milestone, index) => {
          const parent = planStages[index].parent
          const parentId =
            parent !== undefined ? milestones[parent].id : (anchorId || planBranch.id)
          expectedLinks.add(parentId + ':' + milestone.id)
          if (!branches.connectNodes(parentId, milestone.id).ok) missingLinks += 1
        })

        let planTaskCount = 0
        const expectedTaskIds = new Map<string, string[]>()
        const horizon = str(payload.horizon).toUpperCase()
        const planType = (['DAY', 'WEEK', 'MONTH', 'YEAR'].includes(horizon) ? 'TASK_' + horizon : 'TASK_WEEK') as TaskType
        milestones.forEach((milestone, index) => {
          const stage = planStages[index]
          const updates: Partial<Milestone> = {}
          const look = planStageLook(stage.title, index)
          updates.icon = look.icon
          updates.markerColor = look.markerColor
          if (stage.description) updates.description = stage.description
          if (stage.tasks.length) {
            const taskIds: string[] = []
            for (const title of stage.tasks) {
              const task = tasks.addTask({
                title,
                type: planType,
                tagIds: [],
                archivedAt: index !== 0 || !tasks.canAddTask(planType) ? Date.now() : undefined,
              })
              if (task) {
                taskIds.push(task.id)
                planTaskCount += 1
              }
            }
            expectedTaskIds.set(milestone.id, taskIds)
            if (taskIds.length) updates.taskIds = taskIds
          }
          if (Object.keys(updates).length) branches.updateMilestone(milestone.id, updates)
        })
        if (milestones.length) {
          branches.updateMilestone(milestones[0].id, { status: 'active' })
        }

        {
          const layout = useAutoLayout()
          const planNodes: Node[] = [
            {
              id: anchorId || planBranch.id,
              type: sourceStage ? 'milestone-node' : 'branch-node',
              position: { ...(sourceStage?.position || planBranch.position || { x: 100, y: 100 }) },
              data: { type: sourceStage ? 'milestone' : 'branch', branchId: planBranch.id },
            },
            ...milestones.map((milestone) => ({
              id: milestone.id,
              type: 'milestone-node',
              position: { ...milestone.position },
              data: { type: 'milestone', branchId: planBranch.id },
            })),
          ]
          const planIds = new Set(planNodes.map((node) => node.id))
          const planEdges = (branches.edges as Edge[]).filter(
            (edge) => planIds.has(edge.source) && planIds.has(edge.target),
          )
          const laidOut = layout.applyNetworkLayout(planNodes, planEdges, 'LR', {
            nodeSep: 36,
            edgeGap: 96,
            componentGap: 56,
            marginX: 40,
            marginY: 40,
            snapGrid: 4,
          })
          const offsetY = hadExistingNodes ? existingBottom + 420 : 0
          const rootPosition = laidOut.nodes.find(node => node.id === anchorId)?.position
          laidOut.nodes.forEach((node) => {
            if (anchorId && node.id === anchorId) return
            let position = { x: node.position.x, y: node.position.y + offsetY }
            if (anchorId && anchorPosition && rootPosition) {
              const frame = avoidStageOverlap({
                id: node.id, x: anchorPosition.x + node.position.x - rootPosition.x,
                y: anchorPosition.y + node.position.y - rootPosition.y,
                width: 220, height: 142,
              }, occupied)
              occupied.push(frame)
              position = { x: frame.x, y: frame.y }
            }
            if (node.type === 'branch-node') branches.updateBranchPosition(node.id, position)
            else branches.updateMilestonePosition(node.id, position)
          })
          branches.replaceEdges([...branches.edges.filter(edge => !planIds.has(edge.source) || !planIds.has(edge.target)), ...laidOut.edges])
        }

        // Verify materialized graph, not just return values from add helpers.
        // Any omitted edge/task/stage or malformed layout rejects the whole
        // transactional plan, preserving the previous board without partial rows.
        const actualBranch = branches.branches.find(branch => branch.id === planBranch.id)
        const actualStages = actualBranch?.milestones.filter(stage => milestones.some(item => item.id === stage.id)) ?? []
        const actualIds = new Set([anchorId || planBranch.id, ...milestones.map(stage => stage.id)])
        const actualLinks = branches.edges.filter(edge => actualIds.has(edge.source) && actualIds.has(edge.target))
          .map(edge => edge.source + ':' + edge.target)
        const actualPositions = [sourceStage?.position || actualBranch?.position, ...actualStages.map(stage => stage.position)]
        const positionsOK = actualPositions.every(position => position && Number.isFinite(position.x) && Number.isFinite(position.y)) &&
          new Set(actualPositions.map(position => position && position.x + ':' + position.y)).size === milestones.length + 1
        const tasksOK = actualStages.every((stage, index) => {
          const expected = expectedTaskIds.get(stage.id)
          return !!expected && expected.length === stage.taskIds.length && expected.every((id, taskIndex) =>
            stage.taskIds.includes(id) && tasks.tasks.some(task => task.id === id && task.title === planStages[index]?.tasks[taskIndex]))
        })
        if (!actualBranch || actualStages.length !== planStages.length ||
            actualStages.some((stage, index) => stage.id !== milestones[index]?.id || stage.name !== planStages[index]?.title || stage.description !== (planStages[index]?.description ?? '')) ||
            actualLinks.length !== expectedLinks.size || new Set(actualLinks).size !== expectedLinks.size ||
            !actualLinks.every(link => expectedLinks.has(link)) || !positionsOK || !tasksOK) {
          pushReport(applied, 'warn', 'Не удалось сохранить полную структуру плана. Изменения отменены.')
          break
        }
        const boardLabel = (mobileWorkspace ? activeBoard?.name : boardName || activeBoard?.name) || 'доска'
        applied.push({
          kind: 'add',
          text: `Нарисовал план «${boardLabel}»: ${milestones.length} этапов${
            planTaskCount ? `, ${planTaskCount} задач` : ''
          }`,
        })
        const requestedTasks = planStages.reduce((total, stage) => total + stage.tasks.length, 0)
        if (planTaskCount < requestedTasks) pushReport(applied, 'warn', `Не добавлено задач: ${requestedTasks - planTaskCount}. Проверьте лимиты и архив.`)
        if (missingLinks) pushReport(applied, 'warn', `Не созданы связи между этапами: ${missingLinks}.`)
        break
      }
      case 'createBranch': {
        const title = str(payload.title)
        if (!title) break
        branches.addBranch(title, 'target')
        applied.push({ kind: 'add', text: `Добавил ветку «${title}»` })
        break
      }
      case 'createMilestone': {
        const title = str(payload.title)
        if (!title) break
        const branchName = str(payload.branch)
        const sourceStageId = str(payload.sourceStageId)
        const sourceBranchId = str(payload.sourceBranchId)
        const sourceBranch = sourceStageId ? branches.branches.find(item => item.milestones.some(stage => stage.id === sourceStageId))
          : sourceBranchId ? branches.branches.find(item => item.id === sourceBranchId && !item.detached) : undefined
        const anchor = sourceBranch?.milestones.find(stage => stage.id === sourceStageId)
        if ((sourceStageId && sourceBranchId) || (sourceStageId && !anchor) || (sourceBranchId && !sourceBranch)) { pushReport(applied, 'warn', 'Исходная карточка больше недоступна.'); break }
        const sourceId = anchor?.id || sourceBranch?.id
        const sourcePosition = anchor?.position || sourceBranch?.position
        if (sourceId && hasTimiChildTitleConflict(branches.branches, branches.edges, sourceId, [title])) {
          pushReport(applied, 'warn', 'У выбранной карточки уже есть дочерний этап с таким названием. Повторно этап не создаю.')
          break
        }
        const branch = sourceBranch ?? (branchName
          ? resolveTimiItem(branches.branches, branchName, item => item.displayName)
          : branches.branches.length === 1 ? branches.branches[0] : undefined)
        if (!branch && (branchName || branches.branches.length > 1)) {
          pushReport(applied, 'warn', 'Уточните ветку для нового этапа.')
          break
        }
        const ownerBranch = branch ?? branches.addBranch('Этапы', 'target')
        const position = sourcePosition ? avoidStageOverlap({ x: sourcePosition.x + 300, y: sourcePosition.y, width: 220, height: 142 },
          branches.branches.flatMap(item => [
            ...(item.detached ? [] : [{ ...(item.position ?? { x: 100, y: 100 }), width: 240, height: 142 }]),
            ...item.milestones.map(stage => ({ ...stage.position, width: 220, height: 142 })),
          ])) : undefined
        const stage = sourceId ? branches.createMilestoneFromSource(sourceId, { name: title, position: position && { x: position.x, y: position.y } }) : branches.addMilestone(ownerBranch.id, title)
        if (!stage) { pushReport(applied, 'warn', 'Новый этап не создан.'); break }
        const titles = Array.isArray(payload.tasks) ? [...new Set(payload.tasks.map(value => str(value)).filter(Boolean))].slice(0, 8) : []
        const taskIds: string[] = []
        for (const taskTitle of titles) {
          const task = tasks.addTask({ title: taskTitle, type: 'TASK_WEEK', tagIds: [],
            archivedAt: !tasks.canAddTask('TASK_WEEK') ? Date.now() : undefined })
          if (task) taskIds.push(task.id)
        }
        if (taskIds.length) branches.updateMilestone(stage.id, { taskIds })
        if (taskIds.length !== titles.length) pushReport(applied, 'warn', 'Не все задачи этапа удалось создать.')
        applied.push({ kind: 'add', text: `Добавил этап «${title}»${titles.length ? `, задач: ${taskIds.length} из ${titles.length}` : ''}` })
        break
      }
      case 'createReminder': {
        const text = str(payload.text)
        const at = str(payload.at)
        if (!text || !at) break
        const due = new Date(at)
        if (Number.isNaN(due.getTime()) || formatLocalStamp(due.getTime()) !== at) {
          applied.push({ kind: 'warn', text: 'Не понял время напоминания — назовите дату и час' })
          break
        }
        if (due.getTime() <= Date.now()) {
          applied.push({ kind: 'warn', text: 'Это время уже прошло — назовите будущее' })
          break
        }
        const reminder = await (async () => {
          const notifications = useNotificationsStore()
          if (notifications.isCloudMode()) {
            try {
              await $fetch('/api/reminders', {
                method: 'POST',
                body: { text, at: due.toISOString() },
                ...getBackendFetchOptions(),
                headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner },
              })
              return currentOwner() === owner ? { remote: true } : null
            } catch (error) {
              const response = error as { statusCode?: number; status?: number; response?: { status?: number } }
              const status = Number(response?.statusCode ?? response?.status ?? response?.response?.status)
              if (currentOwner() !== owner || [401, 403, 409].includes(status)) return null
              // A local reminder is the fallback when cloud scheduling is unavailable, not when identity changed.
            }
          }
          if (currentOwner() !== owner) return null
          const local = notifications.scheduleReminder({ text, at: due.getTime() })
          return local ? { remote: false } : null
        })()
        if (!reminder) {
          applied.push({ kind: 'warn', text: 'Не получилось поставить напоминание' })
          break
        }
        const when = new Intl.DateTimeFormat('ru-RU', {
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
        }).format(due)
        const localOnly = !reminder.remote && useNotificationsStore().isCloudMode()
        applied.push({ kind: 'add', text: `Напомню ${when}: «${text}»${localOnly ? ' (только на этом устройстве)' : ''}` })
        break
      }
      case 'createReward': {
        const title = str(payload.title)
        if (!title) break
        const rewards = useRewardsStore()
        rewards.addReward({ title })
        applied.push({ kind: 'add', text: `Добавил награду «${title}»` })
        break
      }
      default:
        break
    }
    if (['createBoardPlan', 'createBoard', 'deleteBoard', 'createBranch', 'createMilestone', 'deleteMilestone', 'moveMilestone', 'linkStages', 'advancePlan', 'addStageTasks', 'updateMilestone', 'decorateBoard', 'decorateBranch', 'updateBoard', 'updateBranch'].includes(action.kind)) {
      for (const row of applied.slice(before)) if (row.kind !== 'warn') row.boardChange = true
    }
    if (visualBefore !== null && applied.slice(before).some(row => row.kind !== 'warn') &&
        !controller?.signal.aborted && owner === currentOwner()) {
      const visualAfter = activeBoardFingerprint(branches, tasks)
      if (visualAfter !== null && visualBefore !== visualAfter) {
        boardActivity.markApplied(branches.activeBoardId)
      }
    }
    if (applied.length === before) {
      pushReport(applied, 'warn', 'Изменение не применено. Проверьте выбранную карточку и параметры.')
    }
    if (graphBefore && tasksBefore && applied.length > before && action.kind !== 'moveBranchToBoard') {
      const report = applied.slice(before).reverse().find(row => row.kind !== 'warn')
      if (report && (!report.id || !undoRegistry.has(report.id))) {
        const undoId = report.id || `timi-action-${actionSeq++}`
        report.id = undoId
        const createdTaskIds = tasks.tasks.filter(task => !tasksBefore.has(task.id)).map(task => task.id)
        const taskUpdates = tasks.tasks
          .filter(task => tasksBefore.has(task.id) && JSON.stringify(tasksBefore.get(task.id)) !== JSON.stringify(task))
          .map(task => ({ id: task.id, previous: tasksBefore.get(task.id)! }))
        undoRegistry.set(undoId, {
          type: 'restoreBoardGraph',
          boardId: actionBoardId,
          branches: graphBefore.branches,
          edges: graphBefore.edges,
          createdTaskIds,
          taskUpdates,
        })
        report.undoable = true
      }
    }
    if ((action.kind === 'createBoard' || action.kind === 'createBoardPlan') && !boardScopedAction) {
      const createdBoard = branches.boards.find(board => !boardIdsBeforeAction.has(board.id))
      const collaborators = Array.isArray(payload.collaborators) ? payload.collaborators : []
      const sharedCreation = action.kind === 'createBoard' && (payload.shared === true || collaborators.length > 0)
      const report = applied.slice(before).reverse().find(row => row.kind !== 'warn')
      if (createdBoard && !sharedCreation && report && (!report.id || !undoRegistry.has(report.id))) {
        const undoId = report.id || `timi-action-${actionSeq++}`
        report.id = undoId
        undoRegistry.set(undoId, {
          type: 'deleteCreatedBoard',
          boardId: createdBoard.id,
          taskIds: tasks.tasks.filter(task => !taskIdsBeforeAction.has(task.id)).map(task => task.id),
        })
        report.undoable = true
      }
    }
    } finally {
      if (boardScopedAction && originalActionBoardId && branches.activeBoardId !== originalActionBoardId) {
        branches.setActiveBoard(originalActionBoardId, { claimLegacy: false })
      }
      for (const row of applied.slice(before)) {
        const record = row.id && undoRegistry.get(row.id)
        if (row.id && record) undoFingerprints.set(row.id, undoFingerprint(record))
      }
    }
  }

  if (transactional && (controller?.signal.aborted || applied.some(row => row.kind === 'warn'))) {
    rollback()
    boardActivity.cancel()
    return [{ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Пакет отменён: не удалось выполнить все действия. Изменения не применены.' }, ...applied.filter(row => row.kind === 'warn').map(row => ({ ...row, id: row.id ?? `timi-action-${actionSeq++}` }))]
  }
  if (reminderEffects) reminderEffects.push(...deferredReminders)
  else for (const task of deferredReminders) void refreshTaskReminder(task)
  return applied.map((row) => ({
    ...row,
    id: row.id ?? `timi-action-${actionSeq++}`,
  }))
  } catch (error) {
    rollback()
    boardActivity.cancel()
    throw error
  } finally {
    boardActivity.finish()
  }
}

function undoAppliedAction(id: string) {
  const record = undoRegistry.get(id)
  if (!record) return
  // A denied permission leaves the original action receipt untouched; never
  // delete newly linked task data from a board whose edit role was revoked.
  if (record.type === 'deleteTasks' && record.ids.some(taskId =>
    useBranchesStore().getTaskBoardLinks(taskId).some(({ boardId }) => {
      const current = useBranchesStore().boards.find(board => board.id === boardId)
      return !current || current.role === 'viewer' || current.role === 'copy' ||
        (current.shared && !['owner', 'editor', 'member'].includes(current.role ?? ''))
    }))) return
  if (undoFingerprints.get(id) !== undoFingerprint(record)) {
    const reject = (row: TimiActionReport) => row.id === id ? { ...row, undoable: false, text: row.text + ' (отмена недоступна: данные изменились)' } : row
    appliedActions.value = appliedActions.value.map(reject)
    setActiveMessages(messages.value.map(message => message.actions ? { ...message, actions: message.actions.map(reject) } : message))
    undoRegistry.delete(id)
    undoFingerprints.delete(id)
    return
  }
  undoRegistry.delete(id)
  const tasks = useTasksStore()
  const branches = useBranchesStore()
  const canEditBoard = (boardId: string) => {
    const board = branches.boards.find(item => item.id === boardId)
    return Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
      (!board!.shared || ['owner', 'editor', 'member'].includes(board!.role ?? ''))
  }
  const canRenameBoard = (boardId: string) => {
    const board = branches.boards.find(item => item.id === boardId)
    return Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
      (!board!.shared || ['owner', 'editor'].includes(board!.role ?? ''))
  }
  const canMutateTaskAcrossBoards = (taskId: string) =>
    tasks.canEditTask(taskId) && branches.getTaskBoardLinks(taskId).every(link => canEditBoard(link.boardId))
  switch (record.type) {
    case 'restoreTasks': {
      const linksEditable = record.links.every(link => {
        const board = branches.boards.find(item => item.id === link.boardId)
        return Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
          (!board!.shared || ['owner', 'editor', 'member'].includes(board!.role ?? ''))
      })
      if (!linksEditable || !branches.canRestoreTaskBoardLinks(record.links)) {
        undoRegistry.set(id, record)
        return
      }
      for (const taskId of record.ids) {
        if (!tasks.tasks.some(task => task.id === taskId) && !tasks.restoreTask(taskId, { restoreLinks: false })) {
          undoRegistry.set(id, record)
          return
        }
        const links = record.links
          .filter(link => link.taskId === taskId)
          .map(({ taskId: _taskId, ...link }) => link)
        if (!branches.restoreTaskBoardLinks(taskId, links)) {
          undoRegistry.set(id, record)
          return
        }
        const task = tasks.tasks.find(item => item.id === taskId)
        if (task) void refreshTaskReminder(task)
      }
      break
    }
    case 'restoreBoard': {
      if (branches.boards.some((board) => board.id === record.board.id)) break
      if (!branches.canAddBoard()) {
        undoRegistry.set(id, record)
        return
      }
      branches.flushActiveBoard()
      const boards = [...branches.boards]
      boards.splice(record.index, 0, cloneJson(record.board) as BoardDoc)
      branches.replaceBoardsFromSync(boards)
      if (record.wasActive && branches.activeBoardId === record.fallbackBoardId) {
        branches.setActiveBoard(record.board.id)
      }
      break
    }
    case 'deleteCreatedBoard': {
      const board = branches.boards.find(item => item.id === record.boardId)
      if (board && (!canEditBoard(board.id) || board.shared || branches.boards.length <= 1)) {
        undoRegistry.set(id, record)
        return
      }
      if (record.taskIds.some(taskId => !canMutateTaskAcrossBoards(taskId))) {
        undoRegistry.set(id, record)
        return
      }
      for (const taskId of record.taskIds) {
        if (tasks.tasks.some(task => task.id === taskId)) tasks.deleteTask(taskId)
      }
      if (board && !branches.deleteBoard(record.boardId)) {
        undoRegistry.set(id, record)
        return
      }
      break
    }
    case 'restoreBoardPair': {
      if (record.graph.some(row => !canEditBoard(row.boardId))) {
        undoRegistry.set(id, record)
        return
      }
      const previous = cloneJson(branches.$state) as typeof branches.$state
      try {
        if (!record.graph.every(row => branches.restoreBoardGraph(row.boardId, row))) throw new Error('board restore refused')
      } catch {
        branches.$patch(state => Object.assign(state, previous))
        undoRegistry.set(id, record)
        return
      }
      break
    }
    case 'restoreBoardGraph': {
      const targetBoard = branches.boards.find(board => board.id === record.boardId)
      if (!targetBoard || !canEditBoard(targetBoard.id)) {
        undoRegistry.set(id, record)
        return
      }
      if ([...record.createdTaskIds, ...record.taskUpdates.map(update => update.id)]
        .some(taskId => !canMutateTaskAcrossBoards(taskId))) {
        undoRegistry.set(id, record)
        return
      }
      for (const taskId of record.createdTaskIds) {
        if (tasks.tasks.some(task => task.id === taskId)) tasks.deleteTask(taskId)
      }
      for (const update of record.taskUpdates) {
        if (tasks.tasks.some(task => task.id === update.id)) tasks.updateTask(update.id, update.previous)
      }
      if (!branches.restoreBoardGraph(record.boardId, { branches: record.branches, edges: record.edges })) {
        undoRegistry.set(id, record)
        return
      }
      break
    }
    case 'restoreMilestone': {
      if (!canEditBoard(record.boardId)) { undoRegistry.set(id, record); return }
      const restored = branches.withBoardContext(record.boardId, () => {
        const branch = branches.branches.find((item) => item.id === record.branchId)
        if (!branch || branch.milestones.some((item) => item.id === record.milestone.id)) return false
        const milestones = [...branch.milestones]
        const nextId = record.orderIds.slice(record.index + 1)
          .find((nodeId) => milestones.some((item) => item.id === nodeId))
        const previousId = record.orderIds.slice(0, record.index).reverse()
          .find((nodeId) => milestones.some((item) => item.id === nodeId))
        const restoreIndex = nextId
          ? milestones.findIndex((item) => item.id === nextId)
          : previousId
            ? milestones.findIndex((item) => item.id === previousId) + 1
            : Math.min(record.index, milestones.length)
        milestones.splice(restoreIndex, 0, cloneJson(record.milestone) as Milestone)
        branches.updateBranch(record.branchId, { milestones })
        for (const edge of record.edges) branches.addEdge(cloneJson(edge) as Edge)
        return true
      })
      if (!restored) {
        undoRegistry.set(id, record)
        return
      }
      break
    }
    case 'deleteTasks':
      if (record.ids.some(taskId => !canMutateTaskAcrossBoards(taskId))) {
        undoRegistry.set(id, record)
        return
      }
      for (const taskId of record.ids) {
        tasks.deleteTask(taskId)
        void useCalendarReminders().cancelTaskReminders(taskId).catch(() => {})
      }
      break
    case 'reopenTask':
      if (!canMutateTaskAcrossBoards(record.id) || !tasks.reopenTask(record.id)) {
        undoRegistry.set(id, record)
        return
      }
      for (const task of tasks.tasks) {
        if (task.id === record.id && task.targetTime) void refreshTaskReminder(task)
      }
      break
    case 'undoHabit': {
      if (!canMutateTaskAcrossBoards(record.id)) { undoRegistry.set(id, record); return }
      const userStore = useUserStore()
      tasks.updateTask(record.id, { lastCompletedAt: record.previousCompletedAt })
      tasks.replaceCompletionLog(
        tasks.completionLog.filter(
          (entry) => !(entry.taskId === record.id && entry.at === record.at),
        ),
      )
      const historyEntry = tasks.completedTasksHistory.find((item) => item.date === record.dateKey)
      if (historyEntry) {
        historyEntry.count = Math.max(0, historyEntry.count - 1)
        if (historyEntry.count === 0) {
          tasks.completedTasksHistory = tasks.completedTasksHistory.filter(
            (item) => item.date !== record.dateKey,
          )
        }
      }
      userStore.decrementCompletedTasks(1)
      userStore.reduceLeaguePoints(record.gain)
      break
    }
    case 'updateTask': {
      const task = tasks.tasks.find(item => item.id === record.id)
      if (!task || !canMutateTaskAcrossBoards(record.id)) {
        undoRegistry.set(id, record)
        return
      }
      if (task.archivedAt && Object.hasOwn(record.previous, 'archivedAt') && !record.previous.archivedAt && !tasks.canAddTask(task.type)) {
        undoRegistry.set(id, record)
        return
      }
      tasks.updateTask(record.id, record.previous as never)
      for (const task of tasks.tasks) {
        if (task.id === record.id) void refreshTaskReminder(task)
      }
      break
    }
    case 'updateBoard':
      if (!canRenameBoard(record.id)) {
        undoRegistry.set(id, record)
        return
      }
      branches.updateBoard(record.id, { name: record.name })
      break
    case 'updateMilestone':
      if (!canEditBoard(record.boardId) || !branches.withBoardContext(record.boardId, () => {
        if (!branches.branches.some(branch => branch.milestones.some(item => item.id === record.id))) return false
        branches.updateMilestone(record.id, record.previous)
        return true
      })) {
        undoRegistry.set(id, record)
        return
      }
      break
  }
  undoFingerprints.delete(id)
  appliedActions.value = appliedActions.value.filter((row) => row.id !== id)
  setActiveMessages(messages.value.map(message => message.actions?.some(row => row.id === id)
    ? { ...message, actions: message.actions.filter(row => row.id !== id) } : message))
}

export const TIMI_ERROR_TOPIC = 'Не удалось получить ответ'

export function timiErrorLine(): string { return TIMI_ERROR_TEXT }

function errorText(error: unknown): string {
  if (accountContextError(error)) return TIMI_SESSION_RETRY
  const statusCode =
    (error as { statusCode?: number })?.statusCode ?? (error as { status?: number })?.status ?? 0
  const body = (error as { data?: { code?: string; data?: { code?: string } } })?.data
  if ((body?.data ?? body)?.code === 'TIMI_SEARCH_UNAVAILABLE') return 'Не удалось проверить актуальные сведения. Повтори попытку.'
  if (statusCode === 503) return TIMI_UNAVAILABLE_TEXT
  if (statusCode === 429) return 'Слишком часто. Подожди минуту и повтори.'
  return timiErrorLine()
}

export function useTimiThinking() {
  return computed(() => status.value === 'typing');
}

export function useTimi() {
  bindOwner(currentOwner())
  const demo = useTimiDemoQuota()
  const pendingOptions = computed(() => {
    const source = pendingChoices.value
    const last = messages.value.at(-1)
    if (!source || !last || demo.exhausted.value || status.value === 'typing' || pendingCard.value ||
        source.chatId !== activeChatId.value || source.messageId !== last.id ||
        source.boardId !== useBranchesStore().activeBoardId) return []
    return last.options ?? []
  })

  function canSend() {
    // Guests have no background queue: only the server knows whether a turn used the last request.
    if (!cloudContextReady() || demo.exhausted.value) return false
    if (demo.limited.value) return status.value !== 'typing'
    return currentOwner() !== 'guest'
  }

  function askAboutCard(card: TimiCard, opener: HTMLButtonElement) {
    const ui = useUIStore()
    pendingCard.value = card
    cardOpener.value = opener
    pendingChoices.value = null
    if (isMobileViewportNow()) ui.setActiveNav('board')
    else ui.openAiAgent()
  }

  // One-click plan actions use the same guarded executor as chat, without opening the chat panel.
  async function continueCardPlan(card: TimiCard) {
    if (!cloudContextReady()) { warnTimiSession(); return }
    const board = useBranchesStore().getActiveBoard()
    if (!board || board.id !== card.boardId || board.shared || (board.role && board.role !== 'owner') || status.value === 'typing' || !canSend()) return
    const object = card.kind === 'branch' ? 'ветку' : card.kind === 'task' ? 'задачу' : 'этап'
    await send('Продолжи выбранную ' + object + ': построй подробное дерево ближайших этапов с конкретными задачами прямо на текущей доске. Сохрани существующие этапы и связи; новые привяжи к выбранной карточке.', { card, directCardPlan: true })
    const answer = messages.value.at(-1)
    if (useBranchesStore().activeBoardId !== card.boardId) return
    if (!appliedActions.value.some(action => action.kind !== 'warn')) useNotificationsStore().warning('Тими не удалось построить продолжение. Ответ доступен в чате.')
    else if (useAuthStore().authMode === 'cloud' && answer?.receiptStatus !== 'verified') useNotificationsStore().warning('План пока не подтверждён сервером. Проверьте синхронизацию.')
    else useNotificationsStore().success('Тими продолжил план')
  }

  async function send(text: string, options: SendOptions = {}) {
    const owner = currentOwner()
    if (!cloudContextReady(owner)) { warnTimiSession(); return }
    if (!canSend() || (demo.limited.value && options.voice)) return
    const updateQuota = demo.captureSession()
    const trimmed = text.trim().slice(0, 2000)
    if (!trimmed) {
      status.value = 'error'
      return
    }

    const branches = useBranchesStore()
    const starter = options.starter
    const starterMatches = () => !starter || (!!targetStarterBoard(branches, starter.boardId) && !starter.signal?.aborted)
    const directMatches = () => {
      if (!options.directCardPlan) return true
      const board = branches.getActiveBoard()
      const selected = options.card
      if (!selected || !board || board.id !== selected.boardId || board.shared || (board.role && board.role !== 'owner')) return false
      if (selected.kind === 'task') return useTasksStore().tasks.some(task => task.id === selected.id && task.type.startsWith('TASK_') && !task.sharedBoardIds?.length) &&
        branches.getTaskBoardIds(selected.id).every(id => id === selected.boardId)
      return selected.kind === 'branch' ? branches.branches.some(branch => branch.id === selected.id && !branch.detached)
        : branches.branches.some(branch => branch.milestones.some(stage => stage.id === selected.id))
    }
    const directActionMatches = (actions: TimiAction[]) => {
      if (!options.directCardPlan) return true
      const card = options.card
      const action = actions?.[0]
      if (!card || actions?.length !== 1 || !action || !['createBoardPlan', 'createMilestone'].includes(action.kind) ||
          action.payload.boardId !== card.boardId || action.payload.name) return false
      let stageId = '', branchId = ''
      if (card.kind === 'milestone') stageId = card.id
      else if (card.kind === 'branch') branchId = card.id
      else {
        const linked = branches.branches.flatMap(branch => branch.milestones).filter(stage => stage.taskIds.includes(card.id))
        if (linked.length > 1) return false
        stageId = linked[0]?.id || ''
      }
      return str(action.payload.sourceStageId) === stageId && str(action.payload.sourceBranchId) === branchId
    }
    if (!starterMatches() || !directMatches()) return
    if (status.value === 'typing') {
      if (options.voice || options.existingId || starter || options.directCardPlan) return
      const id = pushMessage('user', trimmed, { queued: true, card: options.card })
      queued.value = [...queued.value, { id, text: trimmed, card: options.card, boardId: branches.activeBoardId }]
      return
    }

    useTimiBoardActivity().clear()
    regenerationError.value = null
    pendingChoices.value = null
    appliedActions.value = []
    const previous = starter || options.directCardPlan ? [] : messages.value.filter(entry => !entry.queued && entry.id !== options.existingId)
    const last = previous.at(-1)
    // Keep an explicit card for the answer to a clarification, not for unrelated turns.
    const followup = last?.role === 'agent' && (last.question || last.options?.length)
      ? previous.at(-2)?.card : undefined
    const card = options.card ?? (followup?.boardId === branches.activeBoardId ? followup : undefined)
    if (card && card.boardId !== branches.activeBoardId) {
      pushMessage('agent', 'Доска изменилась. Уточните, где продолжить работу.', { failed: true })
      return
    }
    const mobileWorkspace = import.meta.client && isMobileViewportNow()
    const priorUser = last?.role === 'agent' ? previous.at(-2)?.text ?? '' : ''
    const priorAssistant = last?.role === 'agent' ? timiAssistantText(last.text, last.question, last.options) : ''
    const accountOnly = !starter && !card && (Boolean(accountWorkspaceIntent(trimmed, !branches.getActiveBoard())) || isAccountWorkspaceConfirmation(trimmed, priorUser, priorAssistant))
    const activeBoardOnly = !accountOnly && Boolean(card || starter)
    const boardId = branches.activeBoardId
    const requestBoards = new Map(branches.boards.map(board => [board.id, JSON.stringify([board.role, board.shared, board.name, board.id === branches.activeBoardId ? branches.branches : board.branches, board.id === branches.activeBoardId ? branches.edges : board.edges])]))
    const requestTasks = new Map(useTasksStore().tasks.map(task => [task.id, JSON.stringify(task)]))
    const snapshot = {
      ...buildTimiSnapshot(activeBoardOnly, accountOnly, card?.kind === 'task' ? card.id : undefined, card),
      ...(card ? { selectedCard: card } : {}),
    }
    const chatId = activeChatId.value
    const sourceChat = chats.value.find((chat) => chat.id === chatId)
    const history = conversationHistory(previous)
    if (!options.existingId) pushMessage('user', trimmed, { card, voice: options.voice })
    else {
      const source = messages.value.find(item => item.id === options.existingId)
      if (source) {
        if (card) source.card = card
        // Explicit retry/edit can resubmit a turn that was skipped in the queue.
        if (source.failed) source.failed = false
      }
    }
    phase.value = 'context'
    status.value = 'typing'
    buildingPlan.value = PLAN_REQUEST_RE.test(trimmed)

    const controller = new AbortController()
    abortController = controller
    let starterApplying = false
    const cancelStarter = () => { if (!starterApplying) controller.abort() }
    starter?.signal?.addEventListener('abort', cancelStarter, { once: true })
    if (starter?.signal?.aborted) cancelStarter()
    if (!starter && useNotificationsStore().isCloudMode()) {
      // These optional lookups must not serially delay a response or outlive a cancellation.
      const options = { ...getBackendFetchOptions(), headers: timiAccountHeaders(owner), signal: controller.signal, timeout: 5000, retry: 0 }
      await Promise.all([
        $fetch<{ reminders: Array<{ id: string; text: string; at: string }> }>(
          '/api/reminders', { ...options, headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner } },
        ).then(remote => {
          snapshot.reminders = remote.reminders.slice(0, 20).map(reminder => ({
            id: reminder.id,
            text: reminder.text.slice(0, 160),
            at: formatLocalStamp(new Date(reminder.at).getTime()),
            ...(new Date(reminder.at).getTime() <= Date.now() ? { overdue: true } : {}),
          }))
        }).catch(() => { /* Keep locally known reminders if the optional lookup fails. */ }),
        $fetch<{ friends: Array<{ user: { name: string } }> }>(
          '/api/friends', options,
        ).then(friends => {
          snapshot.friends = friends.friends
            .map(item => item.user?.name?.trim())
            .filter((name): name is string => Boolean(name))
            .slice(0, 20)
        }).catch(() => { snapshot.friends = [] }),
      ])
    }

    try {
      // Optional context lookups can outlive a session or change of board.
      if (controller.signal.aborted || currentOwner() !== owner || !updateQuota() || !starterMatches() || !directMatches()) return
      if (!cloudContextReady(owner)) throw new Error(TIMI_SESSION_RETRY)
      phase.value = 'request'
      const progress = trackProgress(controller, owner)
      const response = await $fetch<ChatResponse>('/api/ai/act', {
        method: 'POST',
        headers: timiAccountHeaders(owner),
        retry: 0,
        body: {
          chatId: sourceChat?.serverId ?? chatId,
          requestId: progress.requestId,
          presentation: 'cof-web-v1',
          text: trimmed,
          snapshot,
          history,
          ...(options.voice ? { inputMode: 'voice' } : {}),
        },
        signal: controller.signal,
      }).finally(progress.stop)

      if (controller.signal.aborted || currentOwner() !== owner) return
      if (!cloudContextReady(owner)) throw new Error(TIMI_SESSION_RETRY)

      if (!updateQuota(response.demoQuota)) return
      const target = chats.value.find((chat) => chat.id === chatId)
      if (!target) {
        buildingPlan.value = false
        status.value = 'idle'
        return
      }
      if (response.persisted && response.chatId) target.serverId = response.chatId
      if (chatId !== activeChatId.value || currentOwner() !== memoryOwner) return
      if (card && !branches.boards.some(board => board.id === card.boardId)) {
        pushMessage('agent', 'Карточка больше не принадлежит доступной доске. Выберите объект заново.')
        return
      }
      const messageId = `timi-${nextId++}`
      const answer = answerMessage(messageId, response)
      if (answer.failed) {
        appendMessage(answer)
        status.value = 'error'
        return
      }
      const starterAction = response.reply.actions?.[0]
      const validStarterReply = !starter || (starterMatches() && response.reply.actions?.length === 1 &&
        starterAction?.kind === 'createBoardPlan' && starterAction.payload.boardId === starter.boardId &&
        !starterAction.payload.name && !starterAction.payload.sourceStageId && !starterAction.payload.sourceBranchId)
      const canApply = validStarterReply && directMatches() && directActionMatches(response.reply.actions ?? []) && (!options.voice || response.voiceActionsAuthorized === true) && !response.reply.question && response.reply.actions?.length
      if (canApply) phase.value = 'apply'
      // The response may arrive after a user manually edits a target. Refuse
      // stale writes without redirecting them to the currently selected board.
      const selectedTaskChanged = card?.kind === 'task' && requestTasks.get(card.id) !== JSON.stringify(useTasksStore().tasks.find(task => task.id === card.id))
      const stale = selectedTaskChanged || response.reply.actions?.some(action => {
        const payload = action.payload ?? {}
        const targetId = str(payload.boardId) || (['updateBoard','deleteBoard'].includes(action.kind) ? str(payload.id) : '') || boardId
        const current = branches.boards.find(board => board.id === targetId)
        const fingerprint = current && JSON.stringify([current.role,current.shared,current.name,current.id === branches.activeBoardId ? branches.branches : current.branches,current.id === branches.activeBoardId ? branches.edges : current.edges])
        const ids = ['completeTask','updateTask','archiveTask','deleteTask','unarchiveTask','reopenTask'].includes(action.kind) ? [str(payload.id)] :
          action.kind === 'deleteTasks' && Array.isArray(payload.ids) ? payload.ids.filter((id): id is string => typeof id === 'string') : []
        const targetBoardChanged = action.kind === 'moveBranchToBoard' && (() => {
          const destination = branches.boards.find(board => board.id === str(payload.targetBoardId))
          if (!destination) return true
          const hash = JSON.stringify([destination.role,destination.shared,destination.name,destination.id === branches.activeBoardId ? branches.branches : destination.branches,destination.id === branches.activeBoardId ? branches.edges : destination.edges])
          return requestBoards.get(destination.id) !== hash
        })()
        const taskChanged = ids.filter(Boolean).some(id => {
          const task = useTasksStore().tasks.find(row => row.id === id)
          return !task || requestTasks.get(id) !== JSON.stringify(task)
        })
        return targetBoardChanged || taskChanged || (!accountOnly && (SCOPED_BOARD_CHANGES.has(action.kind) || action.kind === 'deleteBoard') && action.kind !== 'deleteTasks' &&
          Boolean(targetId) && requestBoards.get(targetId) !== fingerprint)
      })
      const key = progress.requestId ? memoryOwner + ':' + progress.requestId : null
      const replay = key !== null && handledRequests.has(key)
      if (canApply && key) {
        handledRequests.add(key)
        if (handledRequests.size > 256) handledRequests.delete(handledRequests.values().next().value!)
      }
      const actionOwner = currentOwner()
      const receiptRequestId = response.actionReceipt?.status === 'pending' &&
        response.actionReceipt.requestId === progress.requestId ? response.actionReceipt.requestId : undefined
      const cloudAccount = useAuthStore().authMode === 'cloud'
      const external = response.reply.actions?.some(action => action.kind === 'createReminder' ||
        action.kind === 'createBoard' && (action.payload?.shared === true ||
          Array.isArray(action.payload?.collaborators) && action.payload.collaborators.length > 0))
      const sharedMutation = receiptRequestId && response.reply.actions?.some(action => {
        const payload = action.payload ?? {}
        const sharedBoard = (id: string) => branches.boards.some(board => board.id === id && board.shared)
        const target = str(payload.boardId) || (['updateBoard','deleteBoard'].includes(action.kind) ? str(payload.id) : '') || boardId
        if (!accountOnly && (SCOPED_BOARD_CHANGES.has(action.kind) || action.kind === 'deleteBoard') && sharedBoard(target)) return true
        if (action.kind === 'moveBranchToBoard' && sharedBoard(str(payload.targetBoardId))) return true
        const ids = ['updateTask','completeTask','archiveTask','deleteTask','unarchiveTask','reopenTask','restoreTask'].includes(action.kind)
          ? [str(payload.id)] : action.kind === 'deleteTasks' && Array.isArray(payload.ids)
            ? payload.ids.filter((id): id is string => typeof id === 'string') : []
        return ids.some(id => useTasksStore().tasks.some(task => task.id === id && task.sharedBoardIds?.length) ||
          useTasksStore().deletedTasks.some(task => task.id === id && task.sharedBoardIds?.length) || branches.getTaskBoardIds(id).some(sharedBoard))
      })
      const syncBlocked = Boolean(canApply && (timiSyncGate.active(actionOwner) ||
        (cloudAccount && !receiptRequestId) || (receiptRequestId && (external || sharedMutation))))
      const tagged = Boolean(canApply && !replay && !stale && !syncBlocked && receiptRequestId &&
        timiSyncGate.begin(actionOwner, receiptRequestId))
      const allowed = Boolean(canApply && !replay && !stale && !syncBlocked && (!receiptRequestId || tagged))
      const localBefore = tagged ? captureActionWorkspace() : null
      const reminderEffects: Task[] = []
      let applied: TimiActionReport[] = []
      let syncResult: TimiSyncResult | undefined
      let baseFingerprint: string | undefined
      let mutationStarted = false
      try {
        if (tagged && receiptRequestId && localBefore) {
          baseFingerprint = await timiSyncGate.prepare(actionOwner, receiptRequestId)
          if (!baseFingerprint || timiSyncGate.requestId(actionOwner) !== receiptRequestId || controller.signal.aborted || currentOwner() !== actionOwner ||
              JSON.stringify(localBefore) !== JSON.stringify(captureActionWorkspace())) {
            timiSyncGate.cancel(actionOwner, receiptRequestId)
            applied = [{ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Не удалось зафиксировать актуальное состояние перед изменением. Повторите запрос.' }]
          }
        }
        if (allowed && starterMatches() && directMatches() && (!tagged || (baseFingerprint && !applied.length))) {
          starterApplying = true
          mutationStarted = true
          applied = await applyActions(response.reply.actions, mobileWorkspace, boardId, accountOnly, activeBoardOnly, tagged ? reminderEffects : undefined)
        }
        else if (canApply && !applied.length) applied = [{ id: `timi-action-${actionSeq++}`, kind: 'warn',
          text: stale ? 'Данные изменились во время запроса. Повторите действие.' : replay ? 'Этот запрос уже обработан.' :
            'Облачное изменение не разрешено: сначала завершите синхронизацию.' }]
      } catch (error) {
        if (tagged && receiptRequestId && localBefore && currentOwner() === actionOwner) {
          if (mutationStarted) rollbackRejectedTimiWrite(localBefore, captureActionWorkspace())
          timiSyncGate.cancel(actionOwner, receiptRequestId)
        }
        throw error
      }
      let localApplied = applied.some(row => row.kind !== 'warn')
      let receiptStatus: ReceiptStatus | undefined
      if (tagged && receiptRequestId && localBefore && baseFingerprint && timiSyncGate.active(actionOwner)) {
        if (currentOwner() === actionOwner) {
          const localAfter = captureActionWorkspace()
          if (!localApplied || controller.signal.aborted) {
            rollbackRejectedTimiWrite(localBefore, localAfter)
            timiSyncGate.cancel(actionOwner, receiptRequestId)
            localApplied = false
          } else {
            syncResult = await timiSyncGate.publish(actionOwner, receiptRequestId, baseFingerprint)
            if (syncResult === 'conflict' && currentOwner() === actionOwner) {
              rollbackRejectedTimiWrite(localBefore, localAfter)
              localApplied = false
              applied = [{ id: `timi-action-${actionSeq++}`, kind: 'warn',
                text: 'Конфликт синхронизации: безопасные изменения Тими отменены; более новые правки сохранены в локальном черновике. Синхронизация приостановлена.' }]
            } else if (syncResult === 'persisted' || syncResult === 'persisted-paused') {
              if (currentOwner() === actionOwner) {
                for (const task of reminderEffects) void refreshTaskReminder(task)
                receiptStatus = await verifyActionReceipt(receiptRequestId, controller, actionOwner, chatId, response.reply.actions?.length ?? 0)
              }
            } else receiptStatus = 'pending'
            if (syncResult !== 'persisted' && currentOwner() === actionOwner) {
              // Preserve local-only conflict drafts across an account switch as
              // well as in Pinia. Never include sign-in data or account records.
              try {
                const backup = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), data: {}, workspace: buildWorkspaceSnapshot() })
                localStorage.setItem('cof-timi-conflict-backup:' + actionOwner + ':' + receiptRequestId, backup)
              } catch { /* The guarded in-memory workspace remains available. */ }
            }
          }
        } else timiSyncGate.block(actionOwner, receiptRequestId)
      }
      const rejectedCardPlan = !canApply && Boolean((starter || options.directCardPlan) && response.reply.actions?.length)
      if (rejectedCardPlan && !applied.length) {
        applied = [{ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Выбранная карточка изменилась или ответ вышел за пределы запроса. Ничего не изменено.' }]
      }
      if (canApply && !localApplied && !applied.some(row => row.kind === 'warn')) {
        applied.push({ id: `timi-action-${actionSeq++}`, kind: 'warn', text: 'Изменения не применены. Доска не изменилась.' })
      }
      if (controller.signal.aborted || chatId !== activeChatId.value || currentOwner() !== memoryOwner) return
      const resultAnswer = canApply ? {
        ...answer,
        receiptStatus,
        text: syncResult === 'conflict'
          ? 'Конфликт синхронизации. Действия Тими не сохранены; локальные правки сохранены для сверки.'
          : syncResult === 'persisted-paused'
            ? 'Запрос сохранён, но требуется сверка с облаком перед продолжением синхронизации.'
            : localApplied
              ? receiptStatus === 'verified'
                ? 'Изменения сохранены и проверены на сервере.'
                : syncResult === 'unavailable'
                  ? 'Сохранение на сервере не подтверждено. Локальный черновик сохранён, синхронизация приостановлена.'
                  : 'Изменения применены на этом устройстве. Сохранение на сервере пока не подтверждено.'
              : 'Действия не выполнены.',
      } : rejectedCardPlan ? { ...answer, text: 'Действия не выполнены. Проверьте выбранную карточку и повторите запрос.' } : answer
      appliedActions.value = applied
      appendMessage({ ...resultAnswer, actions: applied })

      if (answer.options?.length && chatId === activeChatId.value) {
        pendingChoices.value = {
          chatId,
          messageId,
          boardId,
        }
      }

      if (Array.isArray(response.memory)) {
        memory.value = response.memory.slice(0, MEMORY_LIMIT)
        persistMemory()
      }
      buildingPlan.value = false
      status.value = 'idle'
      starter?.result(Boolean(localApplied && (!cloudAccount || receiptStatus === 'verified')))
      if (options.voice) {
        // The model's pre-application speech grant cannot confirm real writes.
        try { options.onVoiceReply?.(canApply ? null : response.speech ?? null) } catch { /* Playback is optional. */ }
      }
    } catch (error) {
      if (!controller.signal.aborted && chatId === activeChatId.value && currentOwner() === memoryOwner) {
        type ErrorPayload = { code?: string; demoQuota?: TimiDemoQuota }
        const body = (error as { data?: ErrorPayload & { data?: ErrorPayload } })?.data
        const detail = body?.data ?? body
        if (!updateQuota(detail?.demoQuota)) return
        if (detail?.code === 'TIMI_DEMO_LIMIT') return
        pushMessage('agent', !cloudContextReady(owner) ? TIMI_SESSION_RETRY : errorText(error), { failed: true })
        status.value = 'error'
      }
    } finally {
      starter?.signal?.removeEventListener('abort', cancelStarter)
      if (abortController === controller) {
        abortController = null
        buildingPlan.value = false
        if (status.value === 'typing') status.value = 'idle'
        if (status.value !== 'error') void flushQueued()
      }
    }
  }

  // An empty-board goal uses the same validated, receipt-backed graph write as chat.
  async function sendStarterPlan(goal: string, boardId: string, signal?: AbortSignal): Promise<boolean> {
    const board = targetStarterBoard(useBranchesStore(), boardId)
    if (!board || signal?.aborted) return false
    let saved = false
    await send(starterBoardRequest(goal, board).text, { starter: { boardId, signal, result: value => { saved = value } } })
    return saved
  }

  async function flushQueued() {
    if (status.value === 'typing' || demo.isDemo.value || !canSend()) return
    // Reject each stale queued turn without blocking the remaining queue. A
    // prompt that was never sent must not become context for a different board.
    while (queued.value.length) {
      const next = queued.value[0]
      queued.value = queued.value.slice(1)
      const boardChanged = next.boardId !== useBranchesStore().activeBoardId
      setActiveMessages(
        messages.value.map((message) =>
          message.id === next.id ? { ...message, queued: false, ...(boardChanged ? { failed: true } : {}) } : message,
        ),
      )
      if (boardChanged) {
        pushMessage('agent', 'Доска изменилась. Уточните, где продолжить работу.', { failed: true })
        continue
      }
      await send(next.text, { existingId: next.id, card: next.card })
      return
    }
  }

  function cancel() {
    useTimiBoardActivity().clear()
    abortController?.abort()
    regeneratingId.value = null
    regenerationError.value = null
    buildingPlan.value = false
    status.value = 'idle'
  }

  function cancelQueued(messageId: string) {
    queued.value = queued.value.filter((item) => item.id !== messageId)
    setActiveMessages(messages.value.filter((message) => message.id !== messageId))
  }

  function askOption(option: string) {
    if (!cloudContextReady()) { warnTimiSession(); return }
    if (!canSend() || !pendingOptions.value.some(choice => choice.label === option)) return
    pendingChoices.value = null
    void send(option)
  }

  async function applyWidgetAction(
    messageId: string,
    index: number,
    action: TimiWidgetActionKind,
  ) {
    const message = messages.value.find((item) => item.id === messageId)
    const widget = message?.widget
    const item = widget?.items[index]
    if (!message || !widget || !item?.value || !item.actions?.includes(action)) return
    const reminderId = item.value
    const owner = currentOwner()
    const chatId = activeChatId.value
    if (!cloudContextReady(owner)) { warnTimiSession(); return }
    const requestKey = JSON.stringify([owner, reminderId])
    if (pendingWidgetReminders.has(requestKey)) return
    pendingWidgetReminders.add(requestKey)
    const notifications = useNotificationsStore()
    const stillCurrent = () => currentOwner() === owner && activeChatId.value === chatId &&
      messages.value.find(entry => entry.id === messageId) === message && message.widget === widget

    try {
      if (notifications.isCloudMode()) {
        try {
          await $fetch('/api/reminders/action', {
            method: 'POST',
            body: { id: reminderId, action },
            ...getBackendFetchOptions(),
            headers: { [SHARED_EXPECTED_ACCOUNT_HEADER]: owner },
            retry: 0,
          })
        } catch {
          if (stillCurrent()) notifications.warning('Не получилось обновить напоминание')
          return
        }
      } else {
        const reminder = notifications.reminders.find((entry) => entry.id === reminderId)
        if (!reminder) {
          notifications.warning('Напоминание уже неактивно')
          return
        }
        notifications.cancelReminder(reminder.id)
        if (action === 'snooze') {
          notifications.scheduleReminder({
            text: reminder.text,
            at: Date.now() + 10 * 60_000,
          })
        }
      }

      // Another reminder can finish first and shift indices. Only change the
      // exact original row, in the same conversation and account.
      if (!stillCurrent()) return
      const currentIndex = widget.items.indexOf(item)
      if (currentIndex < 0) return
      if (action === 'snooze') {
        item.hint = 'Отложено на 10 минут'
        notifications.info(`Отложил «${item.label}» на 10 минут`)
        return
      }
      widget.items.splice(currentIndex, 1)
      if (!widget.items.length) message.widget = null
      notifications.success(
        action === 'complete' ? `Отметил «${item.label}»` : `Удалил «${item.label}»`,
      )
    } finally {
      pendingWidgetReminders.delete(requestKey)
    }
  }

  async function analyzePhoto(image: string, rawText = ''): Promise<string | null> {
    const owner = currentOwner()
    if (!cloudContextReady(owner)) return TIMI_SESSION_RETRY
    if (currentOwner() === 'guest') return 'Для анализа фото войдите в аккаунт.'
    if (demo.limited.value) return 'Анализ фото доступен по подписке.'
    if (status.value === 'typing') return 'Дождитесь текущего ответа.'
    const text = rawText.trim().slice(0, 2000) || 'Проанализируй фото'
    const chatId = activeChatId.value
    const controller = new AbortController()
    abortController = controller
    const interrupted = () => controller.signal.aborted || chatId !== activeChatId.value || !cloudContextReady(owner)
    status.value = 'typing'
    phase.value = 'request'
    try {
      const request = { headers: timiAccountHeaders(owner), signal: controller.signal, retry: 0 }
      const capability = await $fetch<{ available?: boolean }>('/api/ai/vision', request)
      if (interrupted()) return 'Анализ остановлен.'
      if (!capability.available) return 'Анализ фото ещё не подключён на сервере.'
      const result = await $fetch<{ message: string }>('/api/ai/vision', {
        ...request, method: 'POST', body: { image, text },
      })
      if (interrupted()) return 'Анализ остановлен.'
      if (!result.message?.trim()) return 'Не удалось прочитать ответ Тими.'
      pendingChoices.value = null
      pushMessage('user', text + '\nФото', { photo: true })
      pushMessage('agent', result.message.trim(), { photo: true })
      return null
    } catch (error) {
      if (accountContextError(error) || !cloudContextReady(owner)) return TIMI_SESSION_RETRY
      return interrupted() ? 'Анализ остановлен.' : 'Не удалось проанализировать фото. Попробуйте ещё раз.'
    } finally {
      if (abortController === controller) {
        abortController = null
        status.value = 'idle'
        void flushQueued()
      }
    }
  }

  async function regenerateReply(answerId: string) {
    const owner = currentOwner()
    if (!cloudContextReady(owner)) { warnTimiSession(); return }
    if (status.value === 'typing' || demo.isDemo.value || !canSend()) return
    const list = messages.value
    const index = list.findIndex(entry => entry.id === answerId && entry.role === 'agent')
    const prompt = list[index - 1]
    if (index < 1 || list[index].failed || list[index].photo || prompt?.role !== 'user' || prompt.queued || prompt.photo || !prompt.text.trim()) return
    const boardId = useBranchesStore().activeBoardId
    if (prompt.card && prompt.card.boardId !== boardId) {
      regenerationError.value = { id: answerId, text: 'Доска изменилась. Уточните, где продолжить работу.' }
      return
    }
    const snapshot = {
      // Preserve the original card request's one-board/task scope. A read-only
      // refresh is not a request for information from every other board.
      ...buildTimiSnapshot(Boolean(prompt.card), false, prompt.card?.kind === 'task' ? prompt.card.id : undefined, prompt.card),
      ...(prompt.card ? { selectedCard: prompt.card } : {}),
    }
    const chatId = activeChatId.value
    const controller = new AbortController()
    abortController = controller
    status.value = 'typing'
    const updateQuota = demo.captureSession()
    const progress = trackProgress(controller, owner)
    regeneratingId.value = answerId
    regenerationError.value = null
    phase.value = 'request'
    try {
      const response = await $fetch<ChatResponse>('/api/ai/regenerate', {
        method: 'POST', headers: timiAccountHeaders(owner), signal: controller.signal,
        body: { requestId: progress.requestId, presentation: 'cof-web-v1', text: prompt.text.slice(0, 2000), snapshot, history: conversationHistory(list.slice(0, index - 1)) },
      }).finally(progress.stop)
      if (controller.signal.aborted || activeChatId.value !== chatId || currentOwner() !== owner) return
      if (!cloudContextReady(owner)) { regenerationError.value = { id: answerId, text: TIMI_SESSION_RETRY }; return }
      if (boardId !== useBranchesStore().activeBoardId) {
        regenerationError.value = { id: answerId, text: 'Доска изменилась. Уточните, где продолжить работу.' }
        return
      }
      if (!updateQuota(response.demoQuota)) return
      // Only replace the requested answer. Regeneration is a read-only
      // request, never evidence of new actions, and must not overwrite an
      // earlier receipt or its historical outline with speculative prose.
      const answer = answerMessage(answerId, { ...response, reply: { ...response.reply, actions: [] } })
      if (answer.failed) {
        regenerationError.value = { id: answerId, text: answer.text }
        return
      }
      setActiveMessages(messages.value.map(entry => entry.id === answerId ? {
        ...answer,
        createdAt: entry.createdAt,
        text: entry.actions?.length || entry.receiptStatus ? entry.text : answer.text,
        actions: entry.actions,
        receiptStatus: entry.receiptStatus,
        planWidget: entry.planWidget,
      } : entry))
      if (index === list.length - 1) {
        pendingChoices.value = answer.options?.length
          ? { chatId, messageId: answerId, boardId } : null
      }
    } catch (error) {
      if (controller.signal.aborted || activeChatId.value !== chatId || currentOwner() !== memoryOwner) return
      const payload = (error as { data?: { data?: { code?: string; demoQuota?: TimiDemoQuota } } })?.data?.data
      if (!updateQuota(payload?.demoQuota) || payload?.code === 'TIMI_DEMO_LIMIT') return
      const code = (error as { statusCode?: number })?.statusCode ?? (error as { status?: number })?.status
      regenerationError.value = {
        id: answerId,
        text: accountContextError(error) || !cloudContextReady(owner) ? TIMI_SESSION_RETRY : code === 404 || code === 405
          ? 'Обновление ответа пока недоступно.' : 'Не удалось обновить ответ. Прежний сохранён.',
      }
    } finally {
      if (abortController === controller) {
        abortController = null
        regeneratingId.value = null
        status.value = 'idle'
        void flushQueued()
      }
    }
  }

  async function editUserMessage(messageId: string, text: string) {
    if (!cloudContextReady()) { warnTimiSession(); return }
    const trimmed = text.trim()
    if (!trimmed || status.value === 'typing' || !canSend()) return
    const list = messages.value
    const index = list.findIndex(
      (message) => message.id === messageId && message.role === 'user',
    )
    if (index === -1 || list[index].photo || list[index].queued) return
    const { card, voice } = list[index]
    if (card && card.boardId !== useBranchesStore().activeBoardId) return

    queued.value = []
    setActiveMessages([
      ...list.slice(0, index),
      { ...list[index], text: trimmed, createdAt: new Date().toISOString() },
    ])
    await send(trimmed, { existingId: messageId, card, voice })
  }

  async function retryLast(onVoiceReply?: VoiceReply) {
    if (!cloudContextReady()) { warnTimiSession(); return }
    if (status.value === 'typing' || !canSend()) return
    const list = messages.value
    const answer = list.filter(message => !message.queued).at(-1)
    if (answer?.role === 'agent' && !answer.failed) return regenerateReply(answer.id)
    let index = -1
    for (let i = list.length - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user' && !list[i].queued) {
        index = i
        break
      }
    }
    if (index === -1 || list[index].photo) return

    const { id, text, voice, card } = list[index]
    setActiveMessages([...list.slice(0, index + 1), ...list.filter(message => message.queued)])
    await send(text, { existingId: id, card, voice, onVoiceReply })
  }

  function stopChat() {
    cancel()
    queued.value = []
    setActiveMessages(messages.value.filter(message => !message.queued))
  }

  // Clear the visible conversation and detach from its saved server history.
  // This is a new chat, not a deletion of prior cloud messages.
  function clear() {
    stopChat()
    historyState = { loading: false, loaded: true }
    const id = 'chat-' + (globalThis.crypto?.randomUUID?.() || String(Date.now()) + '-' + nextId++)
    chats.value = [{ id, messages: [] }]
    activeChatId.value = id
    pendingChoices.value = null
    appliedActions.value = []
    clearUndo()
    buildingPlan.value = false
    status.value = 'idle'
  }

  function dismissAppliedActions() {
    appliedActions.value = []
    clearUndo()
  }

  function historyBlocked() {
    return pendingCard.value !== null || status.value === 'typing'
  }

  async function loadHistory() {
    if (!import.meta.client) return
    bindOwner(currentOwner())
    const owner = currentOwner()
    if (!cloudContextReady(owner)) return
    if (demo.isDemo.value) return
    const state = historyState
    if (state.loading || historyBlocked()) return
    if (state.loaded) {
      if (activeChat.value.loadFailed && !messages.value.length) await loadMessagesFor(activeChatId.value)
      return
    }

    state.loading = true
    const initialChat = activeChat.value
    try {
      const response = await $fetch<{
        chats: Array<{ id: string; title: string; updatedAt: string }>
        persisted: boolean
      }>('/api/ai/chats', { headers: timiAccountHeaders(owner) })
      // The owner may have changed twice while this request was in flight.
      if (state !== historyState || !cloudContextReady(owner)) return
      if (historyBlocked() || !Array.isArray(response.chats)) return
      if (!response.persisted) {
        state.loaded = memoryOwner === 'guest'
        return
      }

      const latest = response.chats[0]
      state.loaded = true
      // Only the latest persisted conversation is shown. Historical records remain intact.
      if (!latest || activeChat.value.serverId || activeChat.value !== initialChat || messages.value.length) return
      if (draft.value) {
        initialChat.serverId = latest.id
        initialChat.title = latest.title
      } else {
        const restored: TimiChat = { id: latest.id, serverId: latest.id, title: latest.title, messages: [] }
        chats.value = [restored]
        activeChatId.value = restored.id
      }
      await loadMessagesFor(activeChatId.value)
    } catch {
      // Keep the current conversation when remote history cannot be loaded.
    } finally {
      state.loading = false
    }
  }

  async function loadMessagesFor(chatId: string) {
    const state = historyState
    const owner = currentOwner()
    const chat = chats.value.find((item) => item.id === chatId)
    if (!chat?.serverId || !cloudContextReady(owner)) return
    chat.loadFailed = false
    try {
      const response = await $fetch<{
        messages: Array<{
          role: 'user' | 'assistant'
          text: string
          createdAt?: string
          widget?: TimiWidget | null
          infoWidgets?: unknown
          liveWidget?: TimiLiveWidgetKind
          sources?: TimiSource[]
          searched?: string
        }>
      }>(`/api/ai/chats/${chat.serverId}`, { headers: timiAccountHeaders(owner) })
      if (historyState !== state || currentOwner() !== owner || activeChatId.value !== chatId || chat.messages.length) return
      if (!cloudContextReady(owner)) { chat.loadFailed = true; return }
      chat.messages = response.messages.map((row) => ({
        id: `timi-${nextId++}`,
        role: row.role === 'assistant' ? 'agent' : 'user',
        text: row.text,
        createdAt: row.createdAt && Number.isFinite(Date.parse(row.createdAt))
          ? new Date(row.createdAt).toISOString() : undefined,
        widget: row.widget ?? null,
        infoWidgets: row.role === 'assistant' ? normalizeTimiInfoWidgets(row.infoWidgets) : [],
        sources: safeTimiSources(row.sources),
        searched: row.searched,
        liveWidget: row.liveWidget && LIVE_WIDGETS.includes(row.liveWidget) ? row.liveWidget : undefined,
      }))
    } catch {
      chat.loadFailed = true
    }
  }

  return {
    chats: computed(() => chats.value),
    askAboutCard,
    continueCardPlan,
    pendingCard,
    cardOpener,
    activeChatId,
    draft,
    messages,
    status: computed(() => status.value),
    phase: computed(() => status.value === 'typing' ? phase.value : 'idle' as const),
    progressLabel,
    progressIconId,
    memory: computed(() => memory.value),
    buildingPlan: computed(() => buildingPlan.value),
    appliedActions: computed(() => appliedActions.value),
    undoAppliedAction,
    pendingOptions,
    send,
    sendStarterPlan,
    analyzePhoto,
    regenerateReply,
    regeneratingId,
    regenerationError,
    editUserMessage,
    applyWidgetAction,
    retryLast,
    cancel,
    cancelQueued,
    queued,
    askOption,
    clear,
    dismissAppliedActions,
    loadHistory,
  }
}

const DISCIPLINE_WINDOW_DAYS = 7
const DISCIPLINE_RED_MAX = 45

export function timiDisciplineRedMix(): number {
  const tasks = useTasksStore()
  const cutoff = Date.now() - DISCIPLINE_WINDOW_DAYS * 24 * 60 * 60 * 1000
  const recent = tasks.completionLog.filter((entry) => entry.at >= cutoff)
  const hasHabits = tasks.tasks.some((task) => task.type === 'HABIT' && !task.done)
  if (!hasHabits && recent.length === 0) return 0

  const habitDays = new Set(
    recent
      .filter((entry) => entry.type === 'HABIT')
      .map((entry) => getLocalDateKey(new Date(entry.at))),
  ).size
  const activeDays = new Set(recent.map((entry) => getLocalDateKey(new Date(entry.at)))).size

  const habitScore = hasHabits ? Math.min(1, habitDays / DISCIPLINE_WINDOW_DAYS) : 1
  const flowScore = Math.min(1, activeDays / DISCIPLINE_WINDOW_DAYS)
  const score = 0.6 * habitScore + 0.4 * flowScore
  return Math.round((1 - score) * DISCIPLINE_RED_MAX)
}
