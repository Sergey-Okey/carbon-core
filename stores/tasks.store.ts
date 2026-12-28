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
import { collectBoardLinkedTaskIds, useBranchesStore, type TaskBoardLink } from './branches.store'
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
export type DeletedTask = Task & {
  deletedAt: number
  deletedBoardLinks?: TaskBoardLink[]
  deletedBoardId?: string
}

export type CompletionLogEntry = {
  id: string
  at: number
  dateKey?: string
  taskId: string
  type: TaskType
  title: string
  pointsAwarded?: number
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

    function boardHorizonCount(boardId: string, type: TaskType, exceptIds: string[] = []): number {
      const boards = useBranchesStore()
      const board = boards.boards.find(item => item.id === boardId)
      if (!board) return 0
      const ids = new Set(
        boardId === boards.activeBoardId
          ? boards.getActiveBoardTaskIds()
          : [...collectBoardLinkedTaskIds(board), ...(board.shared ? (board.tasks || []).map(task => task.id) : [])],
      )
      return tasks.value.filter(task => task.type === type && !task.done && !isArchivedTask(task)
        && ids.has(task.id) && !exceptIds.includes(task.id)).length
    }

    /** Existing tasks can belong to a different board from the active calendar view. */
    function fitsTaskHorizon(id: string, type: TaskType, swapId?: string): boolean {
      if (!canEditTask(id)) return false
      if (!type.startsWith('TASK_')) return true
      const boards = useBranchesStore()
      const ids = boards.getTaskBoardIds(id)
      if (!ids.length && boards.getActiveBoardTaskIds().includes(id)) ids.push(boards.activeBoardId)
      return ids.every(boardId => editableBoard(boardId) &&
        boardHorizonCount(boardId, type, [id, ...(swapId ? [swapId] : [])]) < 3)
    }

    function canChangeTaskType(id: string, type: TaskType, swapId?: string): boolean {
      const task = tasks.value.find(item => item.id === id)
      if (!task || !canEditTask(id)) return false
      if (type === task.type || task.done || isArchivedTask(task)) return true
      return fitsTaskHorizon(id, type, swapId)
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
        ...(typeof entry.pointsAwarded === 'number' && Number.isFinite(entry.pointsAwarded) && entry.pointsAwarded >= 0
          ? { pointsAwarded: entry.pointsAwarded } : {}),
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

    function recordCompletion(task: Task, at = Date.now(), pointsAwarded?: number) {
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
        pointsAwarded,
      })
    }

    function hasCompletionOnDate(taskId: string, dateKey: string): boolean {
      return completionLog.value.some(
        (entry) => entry.taskId === taskId && reminderCompletionDateKey(entry) === dateKey
      )
    }

    function completeTask(id: string, completionDate?: Date) {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || isArchivedTask(task) || !canEditTask(id)) return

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
        const pointsAwarded = 25 * Math.max(1, tags.length)
        userStore.addLeaguePoints(pointsAwarded)
        recordCompletion(task, at, pointsAwarded)
        branchesStore.refreshMilestonesByTaskId(task.id)
        return
      }

      if (task.done) return

      task.done = true
      task.completedAt = at
      task.updatedAt = at

      const pointsAwarded = (task.type === 'PURCHASE' ? 250 : 50) * Math.max(1, tags.length)
      userStore.addLeaguePoints(pointsAwarded)
      if (task.type !== 'PURCHASE') recordCompletion(task, at, pointsAwarded)

      if (task.type === 'PURCHASE' && task.purchaseRewardId) {
        rewardsStore.confirmPurchase(task.purchaseRewardId)
      }

      branchesStore.refreshMilestonesByTaskId(task.id)
    }

    function completionPoints(entry: CompletionLogEntry, legacyMinimum: number): number {
      // Old logs did not retain the multiplier. Revert only the guaranteed base
      // rather than deducting unrelated points based on tags changed afterwards.
      return typeof entry.pointsAwarded === 'number' && Number.isFinite(entry.pointsAwarded) && entry.pointsAwarded >= 0
        ? entry.pointsAwarded : legacyMinimum
    }

    function undoTodayHabitCompletion(id: string): boolean {
      const task = tasks.value.find(item => item.id === id)
      const boards = useBranchesStore()
      if (!task || task.type !== 'HABIT' || isArchivedTask(task) || !canEditTask(id)) return false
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
        user.reduceLeaguePoints(completionPoints(entry, 25))
        boards.refreshMilestonesByTaskId(id)
        return true
      }
      return false
    }

    function moveHabitCompletion(id: string, fromDateKey: string, toDateKey: string): boolean {
      if (!isReminderDateKey(fromDateKey) || !isReminderDateKey(toDateKey)) return false

      const task = tasks.value.find((item) => item.id === id)
      if (!task || task.type !== 'HABIT' || isArchivedTask(task) || !canEditTask(id)) return false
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

    function editableBoard(id: string): boolean {
      const board = useBranchesStore().boards.find(item => item.id === id)
      return Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
        (!board!.shared || ['owner', 'editor', 'member'].includes(board!.role ?? ''))
    }

    /** A local UI guard; the server still authorizes each shared-board write. */
    function canEditTask(id: string): boolean {
      const task = tasks.value.find(item => item.id === id)
      if (!task) return false
      const boards = useBranchesStore()
      const memberships = boards.getTaskBoardIds(id)
      if (memberships.some(boardId => !editableBoard(boardId))) return false
      if (task.sharedBoardIds !== undefined && !Array.isArray(task.sharedBoardIds)) return false
      // An imported orphan is not personal just because its shared board was
      // revoked. A remaining explicit personal link is independent evidence.
      if (task.sharedBoardIds?.length && !memberships.length) return false
      if (!memberships.length && task.type !== 'HABIT' &&
          boards.getActiveBoardTaskIds().includes(id) && !editableBoard(boards.activeBoardId)) return false
      return true
    }

    function canCreateTaskOnActiveBoard(type: TaskType, personalOnly = false): boolean {
      const board = useBranchesStore().getActiveBoard()
      return type === 'HABIT' || !board || personalOnly || editableBoard(board.id)
    }

    function deleteTask(id: string): boolean {
      const index = tasks.value.findIndex(task => task.id === id)
      if (index === -1 || !canEditTask(id)) return false
      const task = tasks.value[index]
      const boards = useBranchesStore()
      const links = boards.getTaskBoardLinks(id)
      if (links.some(link => !editableBoard(link.boardId))) return false
      const fallbackBoardId = !links.length && task.type !== 'HABIT' &&
        boards.getActiveBoardTaskIds().includes(id) ? boards.activeBoardId : undefined
      if (fallbackBoardId && !editableBoard(fallbackBoardId)) return false
      const sharedIds = [...new Set([...(task.sharedBoardIds || []),
        ...links.filter(link => boards.boards.some(board => board.id === link.boardId && board.shared)).map(link => link.boardId)])]
      tasks.value.splice(index, 1)
      deletedTasks.value.unshift({
        ...task,
        ...(sharedIds.length ? { sharedBoardIds: sharedIds } : {}),
        deletedAt: Date.now(),
        deletedBoardLinks: links,
        ...(fallbackBoardId ? { deletedBoardId: fallbackBoardId } : {}),
      })
      pruneExpiredTasks()
      boards.removeTaskFromMilestones(id)
      return true
    }

    function isPersonalHabitTrash(task: DeletedTask): boolean {
      if (task.type !== 'HABIT' || task.deletedBoardId !== undefined ||
          task.sharedBoardIds !== undefined && (!Array.isArray(task.sharedBoardIds) || task.sharedBoardIds.length)) return false
      if (task.deletedBoardLinks === undefined) return true
      if (!Array.isArray(task.deletedBoardLinks)) return false
      const boards = useBranchesStore()
      return task.deletedBoardLinks.every(link => !!link && typeof link.boardId === 'string' &&
        boards.boards.some(board => board.id === link.boardId && !board.shared && editableBoard(board.id)))
    }

    function deletedTaskVisibleOnActiveBoard(task: DeletedTask): boolean {
      if (task.type === 'HABIT') return isPersonalHabitTrash(task)
      const boards = useBranchesStore()
      const board = boards.getActiveBoard()
      if (!board) return false
      const links = Array.isArray(task.deletedBoardLinks) ? task.deletedBoardLinks : []
      const origins = new Set([...links.filter(link => link && typeof link.boardId === 'string').map(link => link.boardId),
        ...(task.deletedBoardId ? [task.deletedBoardId] : [])])
      if (origins.size) return origins.has(board.id) && editableBoard(board.id)
      // Older local backups did not retain the origin. They remain recoverable
      // in personal workspaces, never as a new membership on a shared board.
      return !board.shared && !task.sharedBoardIds?.length && editableBoard(board.id)
    }

    function restoreTask(id: string, options: { restoreLinks?: boolean } = {}): Task | null {
      const index = deletedTasks.value.findIndex(task => task.id === id)
      if (index === -1 || tasks.value.some(task => task.id === id)) return null
      const deleted = deletedTasks.value[index]
      if (deleted.type === 'HABIT' && !isPersonalHabitTrash(deleted)) return null
      const boards = useBranchesStore()
      if (deleted.deletedBoardLinks !== undefined && !Array.isArray(deleted.deletedBoardLinks)) return null
      const links = deleted.deletedBoardLinks || []
      if (links.some(link => !link || typeof link.boardId !== 'string')) return null
      const originIds = [...new Set(links.map(link => link.boardId))]
      const active = boards.getActiveBoard()
      const fallbackId = !originIds.length && deleted.type !== 'HABIT'
        ? deleted.deletedBoardId || (active && !active.shared ? active.id : undefined)
        : undefined
      const targetIds = originIds.length ? originIds : fallbackId ? [fallbackId] : []

      if (targetIds.some(boardId => !editableBoard(boardId))) return null
      if (deleted.sharedBoardIds !== undefined && !Array.isArray(deleted.sharedBoardIds)) return null
      if (deleted.sharedBoardIds?.length && (!originIds.length ||
          deleted.sharedBoardIds.some(boardId => !originIds.includes(boardId) ||
            !boards.boards.some(board => board.id === boardId && board.shared && editableBoard(boardId))))) return null
      if (options.restoreLinks !== false && !boards.canRestoreTaskBoardLinks(links)) return null
      if (!deleted.done && !isArchivedTask(deleted) && deleted.type.startsWith('TASK_') &&
          targetIds.some(boardId => boardHorizonCount(boardId, deleted.type) >= 3)) return null

      const { deletedAt: _deletedAt, deletedBoardLinks: _boardLinks, deletedBoardId: _boardId, ...task } = deleted
      const restoredTask: Task = { ...task, updatedAt: Date.now() }
      tasks.value.push(restoredTask)
      if (options.restoreLinks !== false) {
        const linked = links.length
          ? boards.restoreTaskBoardLinks(id, links)
          : fallbackId ? Boolean(boards.withBoardContext(fallbackId, () => {
            boards.linkTaskToActiveBoard(id)
            return true
          })) : true
        if (!linked) {
          tasks.value = tasks.value.filter(item => item.id !== id)
          boards.removeTaskFromMilestones(id)
          return null
        }
      }
      deletedTasks.value.splice(index, 1)
      boards.refreshMilestonesByTaskId(id)
      return restoredTask
    }

    function archiveTask(id: string) {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || task.done || !task.type.startsWith('TASK_') || isArchivedTask(task) || !canEditTask(id)) {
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
      if (!fitsTaskHorizon(id, nextType)) return null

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
      if (!fitsTaskHorizon(id, task.type)) return null

      const completedAt = task.completedAt
      task.done = false
      delete task.completedAt
      task.updatedAt = Date.now()

      if (completedAt && task.type !== 'PURCHASE') {
        const userStore = useUserStore()
        const dateKey = getLocalDateKey(new Date(completedAt))
        bumpHistory(dateKey, -1)
        userStore.decrementCompletedTasks(1)

        const logIndex = [...completionLog.value]
          .reverse()
          .findIndex((entry) => entry.taskId === id && entry.at === completedAt)
        if (logIndex !== -1) {
          const realIndex = completionLog.value.length - 1 - logIndex
          const entry = completionLog.value[realIndex]
          userStore.reduceLeaguePoints(completionPoints(entry, 50))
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

    function updateTask(id: string, updates: Partial<Task>): boolean {
      const task = tasks.value.find((item) => item.id === id)
      if (!task || !canEditTask(id)) return false

      Object.assign(task, { ...updates, updatedAt: Date.now() })
      const branchesStore = useBranchesStore()
      branchesStore.refreshMilestonesByTaskId(id)
      return true
    }

    function resetDailyTasks() {
      const today = getTodayDateString()
      const userStore = useUserStore()

      tasks.value.forEach((task) => {
        if (task.type !== 'TASK_DAY' || isArchivedTask(task) || task.done) return
        if (task.targetDate && task.targetDate >= today) return
        if (!canEditTask(task.id)) return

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
      const boards = useBranchesStore()
      const sharedIds = new Set(boards.boards.filter(board => board.shared).map(board => board.id))

      tasks.value.forEach((task) => {
        if (!canEditTask(task.id)) return
        if (personalOnly && (task.sharedBoardIds?.length || boards.getTaskBoardIds(task.id).some(id => sharedIds.has(id)))) return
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
          // Membership metadata is local and tied to the source board; a
          // sender cannot assign another user's task memberships.
          sharedBoardIds: boardId ? [boardId] : [],
        }
        const idx = tasks.value.findIndex((task) => task.id === normalized.id)
        if (idx >= 0) {
          const local = tasks.value[idx]
          const memberships = [...new Set([...(Array.isArray(local.sharedBoardIds) ? local.sharedBoardIds : []), ...(normalized.sharedBoardIds || [])])]
          normalized.sharedBoardIds = memberships
          if (memberships.length !== (local.sharedBoardIds || []).length) {
            local.sharedBoardIds = memberships
          }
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
      deletedTaskVisibleOnActiveBoard,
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
      canEditTask,
      canCreateTaskOnActiveBoard,
      canChangeTaskType,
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
