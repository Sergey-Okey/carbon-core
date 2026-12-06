import { useTasksStore } from '~/stores/tasks.store'
import { useBranchesStore } from '~/stores/branches.store'
import { useNotification } from '~/composables/useNotification'
import { useGuidedTourStore } from '~/stores/guidedTour.store'
import { useFeedback } from '~/composables/useFeedback'
import type { Task, TaskType } from '~/types/task.types'

type TaskFormData = Partial<Task> & {
  createBranch?: boolean
}

type SaveTaskOptions = {
  editingTask?: Task
  fallbackType?: TaskType
  skipLimit?: boolean
}

export function useTaskActions() {
  const tasksStore = useTasksStore()
  const branchesStore = useBranchesStore()
  const guidedTour = useGuidedTourStore()
  const { success, warning } = useNotification()
  const { trigger } = useFeedback()

  function saveTask(taskData: TaskFormData, options: SaveTaskOptions = {}): boolean {
    const { createBranch, ...cleanTaskData } = taskData

    if (options.editingTask) {
      tasksStore.updateTask(options.editingTask.id, cleanTaskData)
      success('Задача обновлена')
      return true
    }

    const result = tasksStore.addTask(
      {
        ...cleanTaskData,
        type: (cleanTaskData.type as TaskType) || options.fallbackType || 'TASK_DAY',
        tagIds: cleanTaskData.tagIds || [],
        tags: cleanTaskData.tags || [],
      } as Omit<Task, 'id' | 'createdAt' | 'done'>,
      { skipLimit: options.skipLimit }
    )

    if (!result) {
      warning('Лимит задач на этот период исчерпан')
      return false
    }

    if (createBranch && result.type !== 'HABIT') {
      branchesStore.addBranch(result.title, 'help-circle', result.description || '', [result.id])
      const sharedBoard = branchesStore.getActiveBoard()
      if (sharedBoard?.shared) useSharedBoardSync().flushPush(sharedBoard.id)
      success(`Ветка «${result.title}» создана в доске`)
      return true
    }

    branchesStore.linkTaskToActiveBoard(result.id)

    const activeBoard = branchesStore.getActiveBoard()
    if (activeBoard?.shared) {
      useSharedBoardSync().flushPush(activeBoard.id)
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
    const wasDone = taskBefore?.done === true
    const wasHabit = taskBefore?.type === 'HABIT'
    const logTailBefore = tasksStore.completionLog[tasksStore.completionLog.length - 1]?.id

    tasksStore.completeTask(taskId, completionDate)

    const logTailAfter = tasksStore.completionLog[tasksStore.completionLog.length - 1]?.id
    const taskAfter = tasksStore.tasks.find((task) => task.id === taskId)
    if (!wasHabit && !wasDone && taskAfter?.done) {
      guidedTour.handleAction('task-completed')
      void trigger('success')
    } else if (wasHabit && logTailAfter !== logTailBefore) {
      void trigger('success')
    }
  }

  function moveHabitCompletion(taskId: string, fromDateKey: string, toDateKey: string) {
    return tasksStore.moveHabitCompletion(taskId, fromDateKey, toDateKey)
  }

  function removeTask(taskId: string) {
    tasksStore.deleteTask(taskId)
  }

  function archiveTask(taskId: string) {
    tasksStore.archiveTask(taskId)
  }

  return {
    saveTask,
    toggleTask,
    moveHabitCompletion,
    removeTask,
    archiveTask,
  }
}
