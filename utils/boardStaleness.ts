import type { Milestone } from '~/types/branch.types'

export type StageHintKind = 'no-tasks' | 'stale'

// Этап без движения в течение стольких дней считается угасшим.
export const STAGE_IDLE_DAYS = 14

export type StageCompletionEntry = { taskId: string; at: number }

export type StageTaskLike = {
  id: string
  updatedAt?: number
  done?: boolean
  completedAt?: number
}

export type StageMilestoneLike = Pick<Milestone, 'id' | 'taskIds' | 'status'>

/**
 * Угасание этапа: в нём нет задач — или давно не было обновлений
 * и выполненных задач. Возвращает вид подсказки или null.
 */
export function stageHint(
  milestone: StageMilestoneLike,
  tasks: readonly StageTaskLike[],
  completions: readonly StageCompletionEntry[],
  now: number = Date.now(),
): StageHintKind | null {
  if (milestone.status === 'completed') return null
  const ids = new Set(milestone.taskIds)
  if (!ids.size) return 'no-tasks'
  const stageTasks = tasks.filter((task) => ids.has(task.id))
  if (!stageTasks.length) return 'no-tasks'

  const cutoff = now - STAGE_IDLE_DAYS * 86_400_000
  const touched = stageTasks.some((task) => {
    const updated = task.updatedAt ?? 0
    const completed = task.done ? (task.completedAt ?? 0) : 0
    return updated >= cutoff || completed >= cutoff
  })
  const completedRecently = completions.some(
    (entry) => ids.has(entry.taskId) && entry.at >= cutoff,
  )
  return touched || completedRecently ? null : 'stale'
}
