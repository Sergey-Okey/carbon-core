import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { accessAwareStorage } from '~/utils/accessStorage'

export type NavSection = 'board' | 'tasks' | 'shop' | 'friends' | 'analytics' | 'settings'

export type NavTarget =
  | { kind: 'task'; id: string }
  | { kind: 'branch'; id: string }
  | { kind: 'milestone'; id: string }

export const ANALYTICS_WIDGET_IDS = [
  'activity',
  'hours',
  'focus',
  'categories',
  'radar',
  'habits',
  'habitToday',
  'habitWeek',
  'habitMix',
  'habitTrend',
  'habitTop',
  'heatmap',
  'tags',
] as const

export type AnalyticsWidgetId = (typeof ANALYTICS_WIDGET_IDS)[number]

export const DEFAULT_ANALYTICS_WIDGET_ORDER: AnalyticsWidgetId[] = [...ANALYTICS_WIDGET_IDS]

export const FOCUS_WIDGET_IDS = ['session', 'today', 'mode', 'stats'] as const

export type FocusWidgetId = (typeof FOCUS_WIDGET_IDS)[number]

export const DEFAULT_FOCUS_WIDGET_ORDER: FocusWidgetId[] = [...FOCUS_WIDGET_IDS]

export type AgentPanelSize = { w: number; h: number }

// Коридор размера принадлежит компоненту: он считается из токенов и высоты окна,
// а на 1080p+ верхняя граница больше любого статического числа. Стор при гидрации
// отбрасывает только мусор — иначе молча терял бы растянутую панель.
function normalizeAgentPanelSize(size: unknown): AgentPanelSize | null {
  if (!size || typeof size !== 'object') return null
  const { w, h } = size as Partial<AgentPanelSize>
  if (typeof w !== 'number' || typeof h !== 'number') return null
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null
  return { w: Math.round(w), h: Math.round(h) }
}

function normalizeAnalyticsWidgetOrder(order: unknown): AnalyticsWidgetId[] {
  const allowed = new Set<string>(ANALYTICS_WIDGET_IDS)
  const incoming = Array.isArray(order)
    ? order.filter((id): id is AnalyticsWidgetId => typeof id === 'string' && allowed.has(id))
    : []
  const unique = [...new Set(incoming)]
  for (const id of ANALYTICS_WIDGET_IDS) {
    if (!unique.includes(id)) unique.push(id)
  }
  return unique
}

function normalizeFocusWidgetOrder(order: unknown): FocusWidgetId[] {
  const allowed = new Set<string>(FOCUS_WIDGET_IDS)
  const incoming = Array.isArray(order)
    ? order.filter((id): id is FocusWidgetId => typeof id === 'string' && allowed.has(id))
    : []
  const unique = [...new Set(incoming)]
  for (const id of FOCUS_WIDGET_IDS) {
    if (!unique.includes(id)) unique.push(id)
  }
  return unique
}

export const useUIStore = defineStore(
  'ui',
  () => {
    const activeNav = ref<NavSection>('board')
    const sidebarCollapsed = ref(true)
    const sidebarHovered = ref(false)
    const analyticsWidgetOrder = ref<AnalyticsWidgetId[]>([...DEFAULT_ANALYTICS_WIDGET_ORDER])
    const focusWidgetOrder = ref<FocusWidgetId[]>([...DEFAULT_FOCUS_WIDGET_ORDER])
    const analyticsRangeDays = ref<7 | 14 | 30>(14)
    const pendingNavTarget = ref<NavTarget | null>(null)
    const showAiAgent = ref(false)
    const aiDraft = ref('')
    const boardDock = ref<'composer' | 'nav'>('composer')
    const agentPanelSize = ref<AgentPanelSize | null>(null)

    function setActiveNav(section: NavSection) {
      activeNav.value = section
      if (section !== 'board') boardDock.value = 'composer'
    }

    function setBoardDock(mode: 'composer' | 'nav') {
      boardDock.value = mode
    }

    function toggleBoardDock() {
      boardDock.value = boardDock.value === 'composer' ? 'nav' : 'composer'
    }

    function openAiAgent(draft = '') {
      aiDraft.value = draft.trim()
      showAiAgent.value = true
    }

    function closeAiAgent() {
      showAiAgent.value = false
    }

    function consumeAiDraft() {
      const draft = aiDraft.value
      aiDraft.value = ''
      return draft
    }

    function setAgentPanelSize(size: AgentPanelSize | null) {
      agentPanelSize.value = normalizeAgentPanelSize(size)
    }

    function navigateToTarget(target: NavTarget) {
      pendingNavTarget.value = target
      if (target.kind === 'task') {
        activeNav.value = 'tasks'
        boardDock.value = 'composer'
      } else {
        activeNav.value = 'board'
      }
    }

    function clearPendingNavTarget() {
      pendingNavTarget.value = null
    }

    function toggleSidebar() {
      sidebarCollapsed.value = !sidebarCollapsed.value
    }

    function setSidebarHovered(value: boolean) {
      sidebarHovered.value = value
    }

    function setAnalyticsWidgetOrder(order: AnalyticsWidgetId[]) {
      analyticsWidgetOrder.value = normalizeAnalyticsWidgetOrder(order)
    }

    function swapAnalyticsWidgets(sourceId: AnalyticsWidgetId, targetId: AnalyticsWidgetId) {
      if (sourceId === targetId) return
      const next = [...analyticsWidgetOrder.value]
      const from = next.indexOf(sourceId)
      const to = next.indexOf(targetId)
      if (from < 0 || to < 0) return
      ;[next[from], next[to]] = [next[to], next[from]]
      analyticsWidgetOrder.value = next
    }

    function setFocusWidgetOrder(order: FocusWidgetId[]) {
      focusWidgetOrder.value = normalizeFocusWidgetOrder(order)
    }

    function swapFocusWidgets(sourceId: FocusWidgetId, targetId: FocusWidgetId) {
      if (sourceId === targetId) return
      const next = [...focusWidgetOrder.value]
      const from = next.indexOf(sourceId)
      const to = next.indexOf(targetId)
      if (from < 0 || to < 0) return
      ;[next[from], next[to]] = [next[to], next[from]]
      focusWidgetOrder.value = next
    }

    function setAnalyticsRangeDays(days: 7 | 14 | 30) {
      analyticsRangeDays.value = days
    }

    const showLabels = computed(
      () => !sidebarCollapsed.value || sidebarHovered.value
    )

    const panelWidth = computed(() => (sidebarCollapsed.value ? 72 : 240))

    return {
      activeNav,
      sidebarCollapsed,
      sidebarHovered,
      analyticsWidgetOrder,
      focusWidgetOrder,
      analyticsRangeDays,
      pendingNavTarget,
      showAiAgent,
      aiDraft,
      boardDock,
      agentPanelSize,
      showLabels,
      panelWidth,
      setActiveNav,
      setBoardDock,
      toggleBoardDock,
      openAiAgent,
      closeAiAgent,
      consumeAiDraft,
      setAgentPanelSize,
      navigateToTarget,
      clearPendingNavTarget,
      toggleSidebar,
      setSidebarHovered,
      setAnalyticsWidgetOrder,
      setFocusWidgetOrder,
      setAnalyticsRangeDays,
      swapAnalyticsWidgets,
      swapFocusWidgets,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-ui',
          storage: accessAwareStorage,
          omit: ['showAiAgent', 'aiDraft', 'boardDock'],
          afterHydrate: (ctx) => {
            const store = ctx.store as ReturnType<typeof useUIStore>
            store.analyticsWidgetOrder = normalizeAnalyticsWidgetOrder(store.analyticsWidgetOrder)
            store.focusWidgetOrder = normalizeFocusWidgetOrder(store.focusWidgetOrder)
            if (![7, 14, 30].includes(store.analyticsRangeDays)) {
              store.analyticsRangeDays = 14
            }
            store.agentPanelSize = normalizeAgentPanelSize(store.agentPanelSize)
          },
        }
      : undefined,
  }
)
