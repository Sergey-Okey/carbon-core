import { useBranchesStore } from '~/stores/branches.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { useNotificationsStore } from '~/stores/notifications.store'
import { useRewardsStore } from '~/stores/rewards.store'
import { useSettingsStore } from '~/stores/settings.store'
import { useTagsStore } from '~/stores/tags.store'
import { useTasksStore } from '~/stores/tasks.store'
import { DEFAULT_ANALYTICS_WIDGET_ORDER, useUIStore } from '~/stores/ui.store'
import { useUserStore } from '~/stores/user.store'
import { ACCENT_COLORS } from '~/utils/accentColors'

type PersistableStore = {
  $persist?: () => void
}

function persistableStores(): PersistableStore[] {
  return [
    useTasksStore(),
    useCalendarEventsStore(),
    useBranchesStore(),
    useRewardsStore(),
    useTagsStore(),
    useUserStore(),
    useNotificationsStore(),
    useUIStore(),
    useSettingsStore(),
  ]
}


export function emptyWorkspaceStores(
  options: { includePrefs?: boolean; keepInbox?: boolean; foreignWorkspace?: boolean } = {},
) {
  if (!import.meta.client) return

  useTasksStore().$patch({
    tasks: [],
    calendarEvents: [],
    deletedTasks: [],
    completedTasksHistory: [],
    completionLog: [],
    ...(options.foreignWorkspace ? { purgedTaskIds: [] } : {}),
  })
  // Only after verified foreign-workspace recovery: identifiers and local reminder
  // links from the archived account must not become metadata of the current account.
  useCalendarEventsStore().$patch({ events: [], ...(options.foreignWorkspace ? { calendarReminderLinks: [] } : {}) })
  useRewardsStore().$patch({ rewards: [] })
  useTagsStore().$patch({ tags: [] })

  const userStore = useUserStore()
  userStore.$patch({
    leaguePoints: 0,
    completedTasksCount: 0,
  })

  const branchesStore = useBranchesStore()
  branchesStore.$patch({
    boards: [],
    activeBoardId: '',
    branches: [],
    lastTouchedBranchId: '',
  })
  branchesStore.resetBoards()
  branchesStore.replaceEdges([])

  if (!options.keepInbox) useNotificationsStore().clearLocalInbox()

  if (options.includePrefs) {
    useUIStore().$patch({
      activeNav: 'board',
      sidebarCollapsed: true,
      analyticsWidgetOrder: [...DEFAULT_ANALYTICS_WIDGET_ORDER],
      analyticsRangeDays: 14,
    })
    const settingsStore = useSettingsStore()
    settingsStore.$patch({
      theme: 'dark',
      themeMode: 'dark',
      lightThemeFrom: '08:00',
      darkThemeFrom: '20:00',
      accentColor: ACCENT_COLORS[0].value,
      uiDensity: 'comfortable',
      appBackgroundMode: 'default',
      customBackgroundImage: '',
      backgroundIntensity: 'normal',
      animationsEnabled: true,
      animationSpeed: 1,
      soundEnabled: true,
      hapticsEnabled: true,
      notificationsEnabled: true,
      toastDuration: 4,
      showSettingsStats: false,
      showTopStats: true,
      confirmDangerActions: true,
      autoBackup: true,
      lastBackupDate: null,
      boardConfirmEdgeDelete: true,
      boardConfirmBranchDelete: true,
      boardLayoutDensity: 'compact',
      boardColumns: 4,
      boardShowNodeTypes: true,
    })
    settingsStore.applyRuntimeSettings()
  }
}

export function persistWorkspaceStores() {
  if (!import.meta.client) return

  for (const store of persistableStores()) {
    store.$persist?.()
  }
}
