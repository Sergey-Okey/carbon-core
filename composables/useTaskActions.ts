import { useTasksStore } from '~/stores/tasks.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useNotification } from '~/composables/useNotification'
import { useGuidedTourStore } from '~/stores/guidedTour.store'
import { useFeedback } from '~/composables/useFeedback'
import { useCalendarReminders } from '~/composables/useCalendarReminders'
import type { Task, TaskFormData, TaskType } from '~/types/task.types'

type SaveTaskOptions = {
  editingTask?: Task
  fallbackType?: TaskType
  skipLimit?: boolean
  personalOnly?: boolean
}

export function useTaskActions() {
  const tasksStore = useTasksStore()
  const branchesStore = useBranchesStore()
  const guidedTour = useGuidedTourStore()
  const { success, warning } = useNotification()
  const { trigger } = useFeedback()

  function refreshReminder(taskId: string) {
    void useCalendarReminders().syncTaskReminder(taskId).catch(() => warning('Не удалось обновить напоминание. Проверьте уведомления.'))
  }

  function saveTask(taskData: TaskFormData, options: SaveTaskOptions = {}): boolean {
    if (options.editingTask) {
      const current = tasksStore.tasks.find(task => task.id === options.editingTask!.id)
      if (!current || !tasksStore.canEditTask(current.id)) {
        warning('Задача больше недоступна для изменения')
        return false
      }
      if (taskData.type && !tasksStore.canChangeTaskType(current.id, taskData.type)) {
        warning('Лимит задач на этот период исчерпан')
        return false
      }
      if (!tasksStore.updateTask(current.id, taskData)) {
        warning('Задача больше недоступна для изменения')
        return false
      }
      success('Задача обновлена')
      return true
    }

    const type = (taskData.type as TaskType) || options.fallbackType || 'TASK_DAY'
    if (!tasksStore.canCreateTaskOnActiveBoard(type, options.personalOnly)) {
      warning('Доска доступна только для просмотра')
      return false
    }
    const result = tasksStore.addTask(
      {
        ...taskData,
        type,
        tagIds: taskData.tagIds || [],
        tags: taskData.tags || [],
      } as Omit<Task, 'id' | 'createdAt' | 'done'>,
      { skipLimit: options.skipLimit }
    )

    if (!result) {
      warning('Лимит задач на этот период исчерпан')
      return false
    }

    const activeBoard = branchesStore.getActiveBoard()
    const keepPrivate = options.personalOnly && (activeBoard?.shared || !tasksStore.canCreateTaskOnActiveBoard(type))
    if (result.type !== 'HABIT' && !keepPrivate) {
      branchesStore.linkTaskToActiveBoard(result.id)
      if (activeBoard?.shared) useSharedBoardSync().flushPush(activeBoard.id)
    }

    success(
      result.type === 'HABIT'
        ? `Привычка «${result.title}» добавлена`
        : `«${result.title}» добавлено`
    )
    return true
  }

  function toggleTask(taskId: string, completionDate?: Date) {
    const taskBefore = tasksStore.tasks.find((task) => task.id === taskId)
    if (!taskBefore || !tasksStore.canEditTask(taskId)) {
      warning('Задача больше недоступна для изменения')
      return false
    }
    const wasDone = taskBefore?.done === true
    const wasHabit = taskBefore?.type === 'HABIT'
    const logTailBefore = tasksStore.completionLog[tasksStore.completionLog.length - 1]?.id

    tasksStore.completeTask(taskId, completionDate)

    const logTailAfter = tasksStore.completionLog[tasksStore.completionLog.length - 1]?.id
    const taskAfter = tasksStore.tasks.find((task) => task.id === taskId)
    if (!wasHabit && !wasDone && taskAfter?.done) {
      guidedTour.handleAction('task-completed')
      refreshReminder(taskId)
      success(`Задача «${taskAfter.title}» выполнена`)
      void trigger('success')
      return true
    } else if (wasHabit && logTailAfter !== logTailBefore) {
      success(`Привычка «${taskBefore.title}» выполнена`)
      void trigger('success')
      return true
    }
    return false
  }

  function moveHabitCompletion(taskId: string, fromDateKey: string, toDateKey: string) {
    return tasksStore.moveHabitCompletion(taskId, fromDateKey, toDateKey)
  }

  function removeTask(taskId: string) {
    const task = tasksStore.tasks.find(item => item.id === taskId)
    if (!task || !tasksStore.deleteTask(taskId)) {
      warning('Не удалось удалить: задача недоступна или нет прав на изменение доски.')
      return false
    }
    // Remove only this task's persisted calendar links, not recurring rules or
    // other task/event reminders. The owner-scoped queue handles in-flight saves.
    void useCalendarReminders().cancelTaskReminders(taskId).catch(() => warning('Не удалось отменить напоминание.'))
    success(`«${task.title}» удалено`)
    return true
  }

  function archiveTask(taskId: string) {
    const before = tasksStore.tasks.find(task => task.id === taskId)
    if (!before || before.archivedAt) return false
    tasksStore.archiveTask(taskId)
    if (!tasksStore.tasks.find(task => task.id === taskId)?.archivedAt) return false
    refreshReminder(taskId)
    return true
  }

  return {
    saveTask,
    toggleTask,
    moveHabitCompletion,
    removeTask,
    archiveTask,
    refreshReminder,
  }
}
