import { defineStore } from 'pinia'
import { ref } from 'vue'
import { v4 as uuidv4 } from 'uuid'
import type { CalendarEvent } from '~/types/calendarEvent.types'
import type { Task, TaskTag, TaskType } from '~/types/task.types'
import { accessAwareStorage } from '~/utils/accessStorage'
import {
  getLocalDateKey,
  mergeActivityCounts,
  mergeCompletionEvents,
} from '~/utils/analyticsMath'
import { useBranchesStore } from './branches.store'
import { useRewardsStore } from './rewards.store'
import { useTagsStore } from './tags.store'
import { useUserStore } from './user.store'
import { isArchivedTask } from '~/utils/taskArchive'
import {
  isReminderDateKey,
  isReminderTime,
  reminderCompletionDateKey,
} from '~/utils/reminderSchedule'

type NewTaskData = Omit<Task, 'id' | 'createdAt' | 'done'> & {
  id?: string
  createdAt?: number
}
export type DeletedTask = Task & { deletedAt: number }

export type CompletionLogEntry = {
  id: string
  at: number
  dateKey?: string
  taskId: string
  type: TaskType
  title: string
}

const COMPLETION_LOG_MAX_DAYS = 90
const COMPLETION_LOG_MAX = 3000
const HISTORY_MAX_DAYS = 90
const DELETED_TASK_TTL_MS = 3 * 24 * 60 * 60 * 1000
const COMPLETED_TASK_TTL_MS = 30 * 24 * 60 * 60 * 1000

function isStoredCalendarEvent(value: unknown): value is CalendarEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    isReminderDateKey(record.dateKey) &&
    (record.time === undefined || isReminderTime(record.time)) &&
    typeof record.createdAt === 'number' &&
    Number.isFinite(record.createdAt) &&
    typeof record.updatedAt === 'number' &&
    Number.isFinite(record.updatedAt)
  )
}

export const useTasksStore = defineStore(
  'tasks',
  () => {
    const tasks = ref<Task[]>([])
    const calendarEvents = ref<CalendarEvent[]>([])
    const deletedTasks = ref<DeletedTask[]>([])
    const completedTasksHistory = ref<{ date: string; count: number }[]>([])

    const completionLog = ref<CompletionLogEntry[]>([])

    const purgedTaskIds = ref<string[]>([])

    function getTodayDateString(): string {
      return getLocalDateKey(new Date())
    }

    function getActiveTasksByType(type: TaskType): Task[] {
      
      const boardIds = new Set(useBranchesStore().getActiveBoardTaskIds())
      return tasks.value.filter(
        (task) =>
          task.type === type &&
          !task.done &&
          !isArchivedTask(task) &&
          boardIds.has(task.id)
      )
    }

    function canAddTask(type: TaskType): boolean {
      if (!type.startsWith('TASK_')) return true
      return getActiveTasksByType(type).length < 3
    }

    function pruneHistory() {
      const cutoff = new Date()
      cutoff.setHours(0, 0, 0, 0)
      cutoff.setDate(cutoff.getDate() - (HISTORY_MAX_DAYS - 1))
      const cutoffKey = getLocalDateKey(cutoff)
      completedTasksHistory.value = completedTasksHistory.value
        .filter((entry) => entry.date >= cutoffKey)
        .sort((a, b) => a.date.localeCompare(b.date))
    }

    function pruneCompletionLog() {
      const cutoff = Date.now() - COMPLETION_LOG_MAX_DAYS * 24 * 60 * 60 * 1000
      completionLog.value = completionLog.value
        .filter((entry) => entry.at >= cutoff)
        .slice(-COMPLETION_LOG_MAX)
    }

    function bumpHistory(dateKey: string, delta: number) {
      if (!delta) return
      const existing = completedTasksHistory.value.find((item) => item.date === dateKey)
      if (existing) {
        existing.count = Math.max(0, existing.count + delta)
        if (existing.count === 0) {
          completedTasksHistory.value = completedTasksHistory.value.filter(
            (item) => item.date !== dateKey
          )
        }
      } else if (delta > 0) {
        completedTasksHistory.value.push({ date: dateKey, count: delta })
      }
      pruneHistory()
    }

    function appendCompletionLog(entry: Omit<CompletionLogEntry, 'id'> & { id?: string }) {
      completionLog.value.push({
        id: entry.id || uuidv4(),
        at: entry.at,
        ...(entry.dateKey ? { dateKey: entry.dateKey } : {}),
        taskId: entry.taskId,
        type: entry.type,
        title: entry.title,
      })
      pruneCompletionLog()
    }

    function addTask(taskData: NewTaskData, options: { skipLimit?: boolean } = {}): Task | null {
      const archived = isArchivedTask({
        archivedAt: taskData.archivedAt,
        done: false,
      })
      if (!options.skipLimit && !archived && !canAddTask(taskData.type)) return null

      const newTask: Task = {
        id: taskData.id || uuidv4(),
        ...taskData,
        done: false,
        createdAt: taskData.createdAt || Date.now(),
      }

      tasks.value.push(newTask)
      return newTask
    }

    function recordCompletion(task: Task, at = Date.now()) {
      const userStore = useUserStore()
      const dateKey = getLocalDateKey(new Date(at))

      userStore.incrementCompletedTasks()
      bumpHistory(dateKey, 1)
      appendCompletionLog({
        at,
        ...(task.type === 'HABIT' ? { dateKey } : {}),
        taskId: task.id,
        type: task.type,
        title: task.title,
      })
    }

    function hasCompletionOnDate(taskId: string, dateKey: string): boolean {
      return completionLog.value.some(
        (entry) => entry.taskId === taskId && reminderCompletionDateKey(entry) === dateKey
      )
    }

    function completeTask(id: string, completionDate?: Date) {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || isArchivedTask(task)) return

      const userStore = useUserStore()
      const branchesStore = useBranchesStore()
      const rewardsStore = useRewardsStore()
      const tags = getTaskTags(task)
      const at = completionDate ? completionDate.getTime() : Date.now()
      if (!Number.isFinite(at)) return

      if (task.type === 'HABIT') {
        const dateKey = getLocalDateKey(new Date(at))
        const alreadyDoneOnDate = hasCompletionOnDate(task.id, dateKey)
        if (alreadyDoneOnDate) return
        if (!task.lastCompletedAt || at >= task.lastCompletedAt) task.lastCompletedAt = at
        task.updatedAt = Date.now()
        userStore.addLeaguePoints(25 * Math.max(1, tags.length))
        recordCompletion(task, at)
        branchesStore.refreshMilestonesByTaskId(task.id)
        return
      }

      if (task.done) return

      task.done = true
      task.completedAt = at
      task.updatedAt = at

      const leagueGain = task.type === 'PURCHASE' ? 250 : 50
      userStore.addLeaguePoints(leagueGain * Math.max(1, tags.length))
      if (task.type !== 'PURCHASE') recordCompletion(task, at)

      if (task.type === 'PURCHASE' && task.purchaseRewardId) {
        rewardsStore.confirmPurchase(task.purchaseRewardId)
      }

      branchesStore.refreshMilestonesByTaskId(task.id)
    }

    function undoTodayHabitCompletion(id: string): boolean {
      const task = tasks.value.find(item => item.id === id)
      const boards = useBranchesStore()
      const board = boards.getActiveBoard()
      if (!task || task.type !== 'HABIT' || isArchivedTask(task) ||
        board?.role === 'viewer' || board?.role === 'copy') return false
      const today = getLocalDateKey(new Date())
      const log = completionLog.value
      for (let i = log.length - 1; i >= 0; i--) {
        const entry = log[i]
        if (entry.taskId !== id || entry.type !== 'HABIT' || reminderCompletionDateKey(entry) !== today) continue
        log.splice(i, 1)
        const last = log.reduce((latest, item) =>
          item.taskId === id && item.type === 'HABIT' ? Math.max(latest, item.at) : latest, 0)
        task.lastCompletedAt = last || undefined
        task.updatedAt = Date.now()
        bumpHistory(today, -1)
        const user = useUserStore()
        user.decrementCompletedTasks()
        user.reduceLeaguePoints(25 * Math.max(1, getTaskTags(task).length))
        boards.refreshMilestonesByTaskId(id)
        return true
      }
      return false
    }

    function moveHabitCompletion(id: string, fromDateKey: string, toDateKey: string): boolean {
      if (!isReminderDateKey(fromDateKey) || !isReminderDateKey(toDateKey)) return false

      const task = tasks.value.find((item) => item.id === id)
      if (!task || task.type !== 'HABIT' || isArchivedTask(task)) return false
      if (fromDateKey === toDateKey) return true

      const sourceIndex = completionLog.value.findIndex(
        (entry) =>
          entry.taskId === id &&
          entry.type === 'HABIT' &&
          reminderCompletionDateKey(entry) === fromDateKey
      )
      if (sourceIndex === -1 || hasCompletionOnDate(id, toDateKey)) return false

      const [year, month, day] = toDateKey.split('-').map(Number)
      const at = new Date(year, month - 1, day, 12).getTime()
      if (!Number.isFinite(at)) return false

      const source = completionLog.value[sourceIndex]
      if (!source) return false
      completionLog.value[sourceIndex] = { ...source, at, dateKey: toDateKey }
      bumpHistory(fromDateKey, -1)
      bumpHistory(toDateKey, 1)

      const latestCompletion = completionLog.value
        .filter((entry) => entry.taskId === id && entry.type === 'HABIT')
        .reduce((latest, entry) => Math.max(latest, entry.at), 0)
      if (latestCompletion) task.lastCompletedAt = latestCompletion
      else delete task.lastCompletedAt
      task.updatedAt = Date.now()

      useBranchesStore().refreshMilestonesByTaskId(id)
      return true
    }

    function rememberPurgedIds(ids: string[]) {
      if (!ids.length) return
      const next = new Set(purgedTaskIds.value)
      ids.forEach((id) => next.add(id))
      purgedTaskIds.value = [...next].slice(-3000)
    }

    function pruneDeletedTasks() {
      const cutoff = Date.now() - DELETED_TASK_TTL_MS
      const expired = deletedTasks.value.filter((task) => task.deletedAt < cutoff)
      if (!expired.length) return
      rememberPurgedIds(expired.map((task) => task.id))
      deletedTasks.value = deletedTasks.value.filter((task) => task.deletedAt >= cutoff)
    }

    function completedTimestamp(task: Task): number {
      return task.completedAt || task.updatedAt || task.createdAt || 0
    }

    function pruneCompletedTasks() {
      const cutoff = Date.now() - COMPLETED_TASK_TTL_MS
      const expired: string[] = []
      const next = tasks.value.filter((task) => {
        if (task.type === 'HABIT' || !task.done) return true
        if (completedTimestamp(task) >= cutoff) return true
        expired.push(task.id)
        return false
      })
      if (!expired.length) return
      rememberPurgedIds(expired)
      tasks.value = next
    }

    function pruneExpiredTasks() {
      pruneDeletedTasks()
      pruneCompletedTasks()
    }

    function sanitizeLoadedTasks() {
      calendarEvents.value = (
        Array.isArray(calendarEvents.value) ? calendarEvents.value : []
      ).filter(isStoredCalendarEvent)
      const purged = new Set(purgedTaskIds.value)
      if (purged.size) {
        const kept = tasks.value.filter((task) => !purged.has(task.id))
        if (kept.length !== tasks.value.length) tasks.value = kept
        const keptDeleted = deletedTasks.value.filter((task) => !purged.has(task.id))
        if (keptDeleted.length !== deletedTasks.value.length) deletedTasks.value = keptDeleted
      }
      pruneExpiredTasks()
    }

    function deleteTask(id: string) {
      const index = tasks.value.findIndex((task) => task.id === id)
      if (index === -1) return

      const [deletedTask] = tasks.value.splice(index, 1)
      deletedTasks.value.unshift({
        ...deletedTask,
        deletedAt: Date.now(),
      })
      pruneExpiredTasks()
      const branchesStore = useBranchesStore()
      branchesStore.removeTaskFromMilestones(id)
    }

    function restoreTask(id: string): Task | null {
      const index = deletedTasks.value.findIndex((task) => task.id === id)
      if (index === -1) return null

      const task = deletedTasks.value[index]
      if (!isArchivedTask(task) && !canAddTask(task.type)) return null

      deletedTasks.value.splice(index, 1)
      const restoredTask: Task = {
        ...task,
        updatedAt: Date.now(),
      }
      delete (restoredTask as Partial<DeletedTask>).deletedAt
      tasks.value.push(restoredTask)
      useBranchesStore().refreshMilestonesByTaskId(id)
      return restoredTask
    }

    function archiveTask(id: string) {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || task.done || !task.type.startsWith('TASK_') || isArchivedTask(task)) {
        return
      }

      task.archivedAt = Date.now()
      task.updatedAt = Date.now()
      const branchesStore = useBranchesStore()
      branchesStore.refreshMilestonesByTaskId(id)
    }

    function unarchiveTask(id: string, type?: TaskType): Task | null {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || !isArchivedTask(task)) return null

      const nextType =
        type && type.startsWith('TASK_') ? type : task.type
      if (!canAddTask(nextType)) return null

      task.type = nextType
      if (nextType === 'TASK_DAY') {
        task.targetDate = getTodayDateString()
        if (!task.targetTime) task.targetTime = '09:00'
      } else {
        task.targetTime = ''
      }
      delete task.archivedAt
      task.updatedAt = Date.now()
      const branchesStore = useBranchesStore()
      branchesStore.refreshMilestonesByTaskId(id)
      return task
    }

    function getArchivedTasks(): Task[] {
      return tasks.value.filter((task) => isArchivedTask(task))
    }

    function reopenTask(id: string): Task | null {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || !task.done) return null
      if (!canAddTask(task.type)) return null

      const completedAt = task.completedAt
      task.done = false
      delete task.completedAt
      task.updatedAt = Date.now()

      if (completedAt) {
        const userStore = useUserStore()
        const dateKey = getLocalDateKey(new Date(completedAt))
        bumpHistory(dateKey, -1)
        userStore.decrementCompletedTasks(1)

        const logIndex = [...completionLog.value]
          .reverse()
          .findIndex((entry) => entry.taskId === id && entry.at === completedAt)
        if (logIndex !== -1) {
          const realIndex = completionLog.value.length - 1 - logIndex
          completionLog.value.splice(realIndex, 1)
        }
      }

      const branchesStore = useBranchesStore()
      branchesStore.refreshMilestonesByTaskId(id)
      return task
    }

    function clearDeletedTasks() {
      deletedTasks.value = []
    }

    function updateTask(id: string, updates: Partial<Task>) {
      const task = tasks.value.find((item) => item.id === id)
      if (!task) return

      Object.assign(task, { ...updates, updatedAt: Date.now() })
      const branchesStore = useBranchesStore()
      branchesStore.refreshMilestonesByTaskId(id)
    }

    function resetDailyTasks() {
      const today = getTodayDateString()
      const userStore = useUserStore()

      tasks.value.forEach((task) => {
        if (task.type !== 'TASK_DAY' || isArchivedTask(task) || task.done) return

        if (task.targetDate && task.targetDate < today) {
          userStore.reduceLeaguePoints(50)
          task.targetDate = today
        } else if (!task.targetDate) {
          task.targetDate = today
        }
      })
    }

    function getTasksByType(type: TaskType): Task[] {
      return getActiveTasksByType(type)
    }

    function getCompletedTasks(): Task[] {
      return tasks.value.filter((task) => task.done && !isArchivedTask(task))
    }

    function getHabits(): Task[] {
      return tasks.value.filter((task) => task.type === 'HABIT')
    }

    function getTaskTags(task: Task): TaskTag[] {
      if (task.tags?.length) return task.tags

      const tagsStore = useTagsStore()
      return tagsStore.getTagsByIds(task.tagIds)
    }

    function replaceCompletionLog(entries: CompletionLogEntry[]) {
      completionLog.value = entries
      pruneCompletionLog()
    }

    function resetCompletionStats(personalOnly = false): { tasks: number; habits: number } {
      const userStore = useUserStore()
      const now = Date.now()
      let tasksReset = 0
      let habitsReset = 0

      tasks.value.forEach((task) => {
        if (personalOnly && task.sharedBoardIds?.length) return
        if (task.type === 'HABIT') {
          if (!task.lastCompletedAt) return
          delete task.lastCompletedAt
          task.updatedAt = now
          habitsReset += 1
          return
        }
        if (!task.done) return
        task.done = false
        delete task.completedAt
        task.updatedAt = now
        tasksReset += 1
      })

      completedTasksHistory.value = []
      completionLog.value = []
      if (userStore.completedTasksCount) {
        userStore.decrementCompletedTasks(userStore.completedTasksCount)
      }
      if (userStore.leaguePoints) {
        userStore.reduceLeaguePoints(userStore.leaguePoints)
      }

      return { tasks: tasksReset, habits: habitsReset }
    }

    function isTaskType(value: string): value is TaskType {
      return (
        value === 'HABIT' ||
        value === 'TASK_DAY' ||
        value === 'TASK_WEEK' ||
        value === 'TASK_MONTH' ||
        value === 'TASK_YEAR' ||
        value === 'PURCHASE'
      )
    }

    function taskMergeStamp(task: Pick<Task, 'updatedAt' | 'completedAt' | 'lastCompletedAt' | 'createdAt'>) {
      return Math.max(
        Number(task.updatedAt) || 0,
        Number(task.completedAt) || 0,
        Number(task.lastCompletedAt) || 0,
        Number(task.createdAt) || 0
      )
    }

    
    function upsertSharedTasks(incoming: Task[], boardId?: string) {
      if (!Array.isArray(incoming) || !incoming.length) return
      for (const snap of incoming) {
        if (!snap || typeof snap.id !== 'string' || !snap.id) continue
        if (!isTaskType(String(snap.type || ''))) continue
        
        if (snap.type === 'HABIT') continue
        const normalized: Task = {
          id: snap.id,
          title: typeof snap.title === 'string' ? snap.title : '',
          description: snap.description,
          type: snap.type,
          tagIds: Array.isArray(snap.tagIds) ? snap.tagIds : [],
          done: Boolean(snap.done),
          completedAt: snap.completedAt,
          targetDate: snap.targetDate,
          targetTime: snap.targetTime,
          scheduleTimezone: snap.scheduleTimezone,
          lastCompletedAt: snap.lastCompletedAt,
          purchaseRewardId: snap.purchaseRewardId,
          xpReward: snap.xpReward,
          createdAt: typeof snap.createdAt === 'number' ? snap.createdAt : Date.now(),
          updatedAt: snap.updatedAt,
          archivedAt: snap.archivedAt,
          sharedBoardIds: [
            ...new Set([
              ...(snap.sharedBoardIds || []),
              ...(boardId ? [boardId] : []),
            ]),
          ],
        }
        const idx = tasks.value.findIndex((task) => task.id === normalized.id)
        if (idx >= 0) {
          const local = tasks.value[idx]
          const localStamp = taskMergeStamp(local)
          const remoteStamp = taskMergeStamp(normalized)
          
          if (remoteStamp < localStamp) continue
          if (remoteStamp === localStamp && local.done && !normalized.done) continue
          tasks.value[idx] = { ...local, ...normalized, tagIds: normalized.tagIds }
        } else {
          tasks.value.push(normalized)
        }
      }
    }

    function reconcileCompletionStats() {
      const merged = mergeActivityCounts({
        history: completedTasksHistory.value,
        log: completionLog.value,
        tasks: tasks.value,
      })
      const nextHistory = [...merged.entries()]
        .filter(([, count]) => count > 0)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date))
      const historyChanged =
        nextHistory.length !== completedTasksHistory.value.length ||
        nextHistory.some(
          (item, index) =>
            item.date !== completedTasksHistory.value[index]?.date ||
            item.count !== completedTasksHistory.value[index]?.count
        )
      if (historyChanged) {
        completedTasksHistory.value = nextHistory
        pruneHistory()
      }

      const seen = new Set(
        completionLog.value.map((entry) => `${entry.taskId}:${entry.at}`)
      )
      for (const event of mergeCompletionEvents({
        log: completionLog.value,
        tasks: tasks.value,
      })) {
        if (seen.has(`${event.taskId}:${event.at}`)) continue
        seen.add(`${event.taskId}:${event.at}`)
        appendCompletionLog({
          at: event.at,
          taskId: event.taskId,
          type: isTaskType(event.type) ? event.type : 'TASK_DAY',
          title: event.title,
        })
      }

      const reconstructed = (historyChanged ? completedTasksHistory.value : nextHistory).reduce(
        (sum, item) => sum + item.count,
        0
      )
      const userStore = useUserStore()
      if (reconstructed > userStore.completedTasksCount) {
        userStore.incrementCompletedTasks(reconstructed - userStore.completedTasksCount)
      }
    }

    return {
      tasks,
      calendarEvents,
      deletedTasks,
      completedTasksHistory,
      completionLog,
      purgedTaskIds,
      addTask,
      completeTask,
      deleteTask,
      restoreTask,
      reopenTask,
      archiveTask,
      unarchiveTask,
      clearDeletedTasks,
      updateTask,
      upsertSharedTasks,
      resetDailyTasks,
      getTasksByType,
      getCompletedTasks,
      getArchivedTasks,
      getHabits,
      canAddTask,
      undoTodayHabitCompletion,
      moveHabitCompletion,
      pruneDeletedTasks,
      pruneCompletedTasks,
      pruneExpiredTasks,
      sanitizeLoadedTasks,
      replaceCompletionLog,
      resetCompletionStats,
      appendCompletionLog,
      reconcileCompletionStats,
    }
  },
  {
    persist: import.meta.client
      ? {
          key: 'carbon-tasks',
          storage: accessAwareStorage,
          afterHydrate: (ctx) => {
            const store = ctx.store as ReturnType<typeof useTasksStore>
            store.sanitizeLoadedTasks()
            try {
              useBranchesStore().ensureLegacyTasksClaimed()
            } catch {
              console.warn('Legacy task migration was skipped')
            }
          },
        }
      : undefined,
  }
)
