import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { accessAwareStorage } from '~/utils/accessStorage'

export type NavSection = 'board' | 'tasks' | 'shop' | 'friends' | 'analytics' | 'settings'

export const TRANSIENT_UI_KEYS = ['showAiAgent', 'mobileMenuHidden', 'pendingNavTarget', 'sidebarHovered']

export function persistentUIState(state: object): Record<string, unknown> {
  const persisted = { ...state } as Record<string, unknown>
  for (const key of TRANSIENT_UI_KEYS) delete persisted[key]
  return persisted
}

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
    const mobileMenuHidden = ref(false)

    let initialNavigationResolved = false
    let navigationRequested = false

    function setActiveNav(section: NavSection) {
      navigationRequested = true
      activeNav.value = section
    }

    function resolveInitialNavigation(initialPath: string, currentPath: string, isMobile: boolean) {
      if (initialNavigationResolved) return
      initialNavigationResolved = true
      if (!isMobile || initialPath !== '/' || currentPath !== '/') return
      if (navigationRequested || pendingNavTarget.value) return
      activeNav.value = 'board'
      mobileMenuHidden.value = false
    }

    function restoreState(state: Record<string, unknown>): void {
      const restored = persistentUIState(state)
      // A deliberate in-session route must not be replaced by a late snapshot.
      if (navigationRequested) delete restored.activeNav
      useUIStore().$patch(restored)
    }

    function setMobileMenuHidden(value: boolean) {
      mobileMenuHidden.value = value
    }

    function openAiAgent() {
      showAiAgent.value = true
    }

    function closeAiAgent() {
      showAiAgent.value = false
    }

    function navigateToTarget(target: NavTarget) {
      navigationRequested = true
      pendingNavTarget.value = target
      if (target.kind === 'task') {
        activeNav.value = 'tasks'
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
      mobileMenuHidden,
      showLabels,
      panelWidth,
      setActiveNav,
      resolveInitialNavigation,
      restoreState,
      setMobileMenuHidden,
      openAiAgent,
      closeAiAgent,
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
          omit: TRANSIENT_UI_KEYS,
          afterHydrate: (ctx) => {
            const store = ctx.store as ReturnType<typeof useUIStore>
            store.showAiAgent = false
            store.mobileMenuHidden = false
            store.pendingNavTarget = null
            store.sidebarHovered = false
            store.analyticsWidgetOrder = normalizeAnalyticsWidgetOrder(store.analyticsWidgetOrder)
            store.focusWidgetOrder = normalizeFocusWidgetOrder(store.focusWidgetOrder)
            if (![7, 14, 30].includes(store.analyticsRangeDays)) {
              store.analyticsRangeDays = 14
            }
          },
        }
      : undefined,
  }
)
