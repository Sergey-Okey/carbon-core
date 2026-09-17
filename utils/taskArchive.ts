import type { Task, TaskType } from '~/types/task.types'

export function isArchivedTask(
  task?: Pick<Task, 'archivedAt' | 'done'> | null
) {
  return Boolean(task?.archivedAt) && !task?.done
}

export function canArchiveTask(
  task: Pick<Task, 'type' | 'done' | 'archivedAt'>
) {
  return isHorizonTask(task.type) && !task.done && !task.archivedAt
}

export function isHorizonTask(type: TaskType) {
  return type.startsWith('TASK_')
}

export function isBoardLinkableTask(task: Task) {
  if (task.type === 'PURCHASE') return false
  if (task.done) return false
  return task.type === 'HABIT' || isHorizonTask(task.type)
}

export const HORIZON_OPTIONS: Array<{ type: TaskType; label: string }> = [
  { type: 'TASK_DAY', label: 'День' },
  { type: 'TASK_WEEK', label: 'Неделя' },
  { type: 'TASK_MONTH', label: 'Месяц' },
  { type: 'TASK_YEAR', label: 'Год' },
]
