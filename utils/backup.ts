import type { Edge } from '@vue-flow/core'
import { useAuthStore } from '~/stores/auth.store'
import { useCalendarEventsStore } from '~/stores/calendarEvents.store'
import { persistentUIState } from '~/stores/ui.store'
import {
  ACCESS_DATA_KEYS,
  accessAwareStorage,
} from '~/utils/accessStorage'
import { persistWorkspaceStores } from '~/utils/emptyWorkspace'
import { shouldPersistPersonalTask } from '~/shared/sharedBoardSyncPolicy'

export const AUTO_BACKUP_KEY = 'carbon-autobackup-latest'

export const BACKUP_IMPORT_FLAG = 'cof-backup-import'

export interface BackupPayload {
  version: 1
  exportedAt: string
  data: Record<string, unknown>
  
  workspace?: WorkspaceSnapshot
}

export type WorkspaceSnapshot = {
  user?: Record<string, unknown>
  tasks?: Record<string, unknown>
  calendarEvents?: Record<string, unknown>
  branches?: Record<string, unknown>
  rewards?: Record<string, unknown>
  tags?: Record<string, unknown>
  ui?: Record<string, unknown>
  settings?: Record<string, unknown>
}


export const ACCOUNT_BACKUP_KEYS = [
  'carbon-users',
  'carbon-auth',
  'carbon-onboarding',
] as const


export const WORKSPACE_BACKUP_KEYS = [...ACCESS_DATA_KEYS] as const

export const STORAGE_KEYS = [
  ...ACCOUNT_BACKUP_KEYS,
  ...WORKSPACE_BACKUP_KEYS,
] as const

type StorageKey = (typeof STORAGE_KEYS)[number]

function isWorkspaceKey(key: string): key is (typeof WORKSPACE_BACKUP_KEYS)[number] {
  return (WORKSPACE_BACKUP_KEYS as readonly string[]).includes(key)
}

function safeParse(raw: string | null, fallback: unknown) {
  if (!raw) return fallback

  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function readStoredValue(key: StorageKey): unknown {
  if (!import.meta.client) return null
  const raw = isWorkspaceKey(key)
    ? accessAwareStorage.getItem(key)
    : localStorage.getItem(key)
  const value = safeParse(raw, null)
  const ui = key === 'carbon-ui' ? asRecord(value) : null
  return ui ? persistentUIState(ui) : value
}

function writeStoredValue(key: StorageKey, value: unknown) {
  if (!import.meta.client) return

  if (value === null || value === undefined) {
    if (isWorkspaceKey(key)) accessAwareStorage.removeItem(key)
    else localStorage.removeItem(key)
    return
  }

  const ui = key === 'carbon-ui' ? asRecord(value) : null
  const serialized = JSON.stringify(ui ? persistentUIState(ui) : value)
  if (isWorkspaceKey(key)) accessAwareStorage.setItem(key, serialized)
  else localStorage.setItem(key, serialized)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}


function isBackupPayload(value: unknown): value is BackupPayload {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<BackupPayload>
  const hasData = !!candidate.data && typeof candidate.data === 'object'
  const hasWorkspace = !!candidate.workspace && typeof candidate.workspace === 'object'
  return (
    candidate.version === 1 &&
    typeof candidate.exportedAt === 'string' &&
    (hasData || hasWorkspace)
  )
}


export function buildWorkspaceSnapshot(options: { persist?: boolean } = {}): WorkspaceSnapshot {
  if (!import.meta.client) return {}

  migrateLegacyCalendarEvents()
  const branchesStore = useBranchesStore()
  branchesStore.flushActiveBoard()
  if (options.persist !== false) persistWorkspaceStores()

  const tasksState = useTasksStore().$state

  return {
    user: { ...useUserStore().$state } as Record<string, unknown>,
    tasks: {
      ...tasksState,
    } as Record<string, unknown>,
    calendarEvents: {
      ...useCalendarEventsStore().$state,
    } as Record<string, unknown>,
    branches: {
      ...branchesStore.$state,
      edges: [...branchesStore.edges],
    } as Record<string, unknown>,
    rewards: { ...useRewardsStore().$state } as Record<string, unknown>,
    tags: { ...useTagsStore().$state } as Record<string, unknown>,
    ui: persistentUIState(useUIStore().$state),
    settings: { ...useSettingsStore().$state } as Record<string, unknown>,
  }
}

export function migrateLegacyCalendarEvents() {
  if (!import.meta.client) return
  const tasksStore = useTasksStore()
  if (!tasksStore.calendarEvents.length) return

  const calendarEventsStore = useCalendarEventsStore()
  calendarEventsStore.mergeLegacyEvents(tasksStore.calendarEvents)
  tasksStore.$patch({ calendarEvents: [] })
}

export function buildCloudWorkspaceSnapshot(options: { persist?: boolean } = {}): WorkspaceSnapshot {
  const workspace = buildWorkspaceSnapshot(options)
  const branches = useBranchesStore()
  const sharedTaskIds = new Set<string>()
  const personalTaskIds = new Set<string>()
  for (const board of branches.boards) {
    const linkedIds = board.shared ? sharedTaskIds : personalTaskIds
    for (const branch of board.branches || []) {
      for (const taskId of branch.directTaskIds || []) linkedIds.add(taskId)
      for (const taskId of branch.taskIds || []) linkedIds.add(taskId)
      for (const milestone of branch.milestones || []) {
        for (const taskId of milestone.taskIds || []) linkedIds.add(taskId)
      }
    }
  }
  const tasks = workspace.tasks
  if (tasks) {
    workspace.tasks = {
      ...tasks,
      tasks: Array.isArray(tasks.tasks)
        ? tasks.tasks.filter(task => shouldPersistPersonalTask(task, sharedTaskIds, personalTaskIds))
        : [],
      deletedTasks: Array.isArray(tasks.deletedTasks)
        ? tasks.deletedTasks.filter(task => shouldPersistPersonalTask(task, sharedTaskIds, personalTaskIds))
        : [],
    }
  }
  return workspace
}


export function buildBackupPayload(): BackupPayload {
  if (!import.meta.client) {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {},
      workspace: {},
    }
  }

  const workspace = buildWorkspaceSnapshot()
  const data = Object.fromEntries(
    STORAGE_KEYS.map((key) => [key, readStoredValue(key)])
  )

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
    workspace,
  }
}

export function saveAutoBackup() {
  if (!import.meta.client) return null
  const payload = buildBackupPayload()
  localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(payload))
  return payload
}

export function readAutoBackup(): BackupPayload | null {
  if (!import.meta.client) return null
  const parsed = safeParse(localStorage.getItem(AUTO_BACKUP_KEY), null)
  return isBackupPayload(parsed) ? parsed : null
}


export function hydrateStoresFromWorkspace(
  workspace: WorkspaceSnapshot | null | undefined,
  expectedUserId?: string
) {
  if (!import.meta.client || !workspace) return false
  if (expectedUserId && useAuthStore().currentUser?.id !== expectedUserId) return false

  if (workspace.tasks) {
    const tasks = workspace.tasks
    useTasksStore().$patch({
      tasks: Array.isArray(tasks.tasks) ? tasks.tasks : [],
      calendarEvents: [],
      deletedTasks: Array.isArray(tasks.deletedTasks) ? tasks.deletedTasks : [],
      completedTasksHistory: Array.isArray(tasks.completedTasksHistory)
        ? tasks.completedTasksHistory
        : [],
      completionLog: Array.isArray(tasks.completionLog) ? tasks.completionLog : [],
    })
  }
  if (workspace.calendarEvents) {
    useCalendarEventsStore().replaceEvents(workspace.calendarEvents.events)
  } else if (workspace.tasks && Array.isArray(workspace.tasks.calendarEvents)) {
    useCalendarEventsStore().replaceEvents(workspace.tasks.calendarEvents)
  } else if (workspace.tasks) {
    useCalendarEventsStore().replaceEvents([])
  }

  if (workspace.branches) {
    const branches = workspace.branches
    const branchesStore = useBranchesStore()
    branchesStore.$patch({
      boards: Array.isArray(branches.boards) ? branches.boards : [],
      activeBoardId:
        typeof branches.activeBoardId === 'string' ? branches.activeBoardId : '',
      branches: Array.isArray(branches.branches) ? branches.branches : [],
      lastTouchedBranchId:
        typeof branches.lastTouchedBranchId === 'string'
          ? branches.lastTouchedBranchId
          : '',
    })
    branchesStore.replaceEdges(
      Array.isArray(branches.edges) ? (branches.edges as Edge[]) : []
    )
    branchesStore.hydrateBoardsAfterSync()
  }

  if (workspace.rewards) {
    useRewardsStore().$patch({
      rewards: Array.isArray(workspace.rewards.rewards) ? workspace.rewards.rewards : [],
    })
  }

  if (workspace.tags) {
    useTagsStore().$patch({
      tags: Array.isArray(workspace.tags.tags) ? workspace.tags.tags : [],
    })
    useTagsStore().normalizeTags(useTasksStore().tasks)
  }

  if (workspace.user) useUserStore().$patch(workspace.user)
  if (workspace.ui) useUIStore().restoreState(workspace.ui)

  if (workspace.settings) {
    const settingsStore = useSettingsStore()
    settingsStore.$patch(workspace.settings)
    settingsStore.applyRuntimeSettings()
  }

  persistWorkspaceStores()
  return true
}


export function hydrateStoresFromBackupData(data: Record<string, unknown>) {
  if (!import.meta.client) return

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-tasks')) {
    const tasks = asRecord(data['carbon-tasks'])
    useTasksStore().$patch({
      tasks: Array.isArray(tasks?.tasks) ? tasks.tasks : [],
      calendarEvents: [],
      deletedTasks: Array.isArray(tasks?.deletedTasks) ? tasks.deletedTasks : [],
      completedTasksHistory: Array.isArray(tasks?.completedTasksHistory)
        ? tasks.completedTasksHistory
        : [],
      completionLog: Array.isArray(tasks?.completionLog) ? tasks.completionLog : [],
    })
    if (Array.isArray(tasks?.calendarEvents)) {
      useCalendarEventsStore().replaceEvents(tasks.calendarEvents)
    } else if (!Object.prototype.hasOwnProperty.call(data, 'carbon-calendar-events')) {
      useCalendarEventsStore().replaceEvents([])
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-calendar-events')) {
    const calendarEvents = asRecord(data['carbon-calendar-events'])
    useCalendarEventsStore().replaceEvents(calendarEvents?.events)
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-branches')) {
    const branches = asRecord(data['carbon-branches'])
    const branchesStore = useBranchesStore()
    branchesStore.$patch({
      boards: Array.isArray(branches?.boards) ? branches.boards : [],
      activeBoardId:
        typeof branches?.activeBoardId === 'string' ? branches.activeBoardId : '',
      branches: Array.isArray(branches?.branches) ? branches.branches : [],
      lastTouchedBranchId:
        typeof branches?.lastTouchedBranchId === 'string'
          ? branches.lastTouchedBranchId
          : '',
    })
    branchesStore.replaceEdges(
      Array.isArray(branches?.edges) ? (branches.edges as Edge[]) : []
    )
    branchesStore.hydrateBoardsAfterSync()
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-rewards')) {
    const rewards = asRecord(data['carbon-rewards'])
    useRewardsStore().$patch({
      rewards: Array.isArray(rewards?.rewards) ? rewards.rewards : [],
    })
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-tags')) {
    const tags = asRecord(data['carbon-tags'])
    useTagsStore().$patch({
      tags: Array.isArray(tags?.tags) ? tags.tags : [],
    })
    useTagsStore().normalizeTags(useTasksStore().tasks)
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-user')) {
    const user = asRecord(data['carbon-user'])
    if (user) useUserStore().$patch(user)
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-ui')) {
    const ui = asRecord(data['carbon-ui'])
    if (ui) useUIStore().restoreState(ui)
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-settings')) {
    const settings = asRecord(data['carbon-settings'])
    if (settings) {
      const settingsStore = useSettingsStore()
      settingsStore.$patch(settings)
      settingsStore.applyRuntimeSettings()
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'carbon-notifications')) {
    const notifications = asRecord(data['carbon-notifications'])
    if (notifications) useNotificationsStore().$patch(notifications)
  }

  persistWorkspaceStores()
}

export function restoreBackupPayload(payload: unknown) {
  if (!import.meta.client || !isBackupPayload(payload)) return false

  if (payload.workspace) {
    hydrateStoresFromWorkspace(payload.workspace)
  }

  if (payload.data) {
    for (const key of STORAGE_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(payload.data, key)) continue
      writeStoredValue(key, payload.data[key])
    }
    if (!payload.workspace) {
      hydrateStoresFromBackupData(payload.data)
    } else {
      persistWorkspaceStores()
    }
  }

  sessionStorage.setItem(BACKUP_IMPORT_FLAG, '1')
  return true
}

export function markBackupImportPending() {
  if (!import.meta.client) return
  sessionStorage.setItem(BACKUP_IMPORT_FLAG, '1')
}

export function consumeBackupImportFlag() {
  if (!import.meta.client) return false
  if (sessionStorage.getItem(BACKUP_IMPORT_FLAG) !== '1') return false
  sessionStorage.removeItem(BACKUP_IMPORT_FLAG)
  return true
}


export function workspaceFromBackupPayload(payload: BackupPayload): WorkspaceSnapshot | null {
  if (payload.workspace && Object.keys(payload.workspace).length) {
    return {
      ...payload.workspace,
      ...(payload.workspace.ui ? { ui: persistentUIState(payload.workspace.ui) } : {}),
    }
  }

  if (!payload.data) return null

  const workspace: WorkspaceSnapshot = {}
  const user = asRecord(payload.data['carbon-user'])
  const tasks = asRecord(payload.data['carbon-tasks'])
  const branches = asRecord(payload.data['carbon-branches'])
  const rewards = asRecord(payload.data['carbon-rewards'])
  const tags = asRecord(payload.data['carbon-tags'])
  const ui = asRecord(payload.data['carbon-ui'])
  const settings = asRecord(payload.data['carbon-settings'])

  if (user) workspace.user = user
  if (tasks) workspace.tasks = tasks
  if (branches) workspace.branches = branches
  if (rewards) workspace.rewards = rewards
  if (tags) workspace.tags = tags
  if (ui) workspace.ui = persistentUIState(ui)
  if (settings) workspace.settings = settings

  return Object.keys(workspace).length ? workspace : null
}
