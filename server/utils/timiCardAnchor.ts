import type { AiPromptWorkspaceSnapshot } from './aiPrompt'

export type CardAnchor = { sourceStageId?: string; sourceBranchId?: string }

export function resolveCardAnchor(snapshot: AiPromptWorkspaceSnapshot, board: NonNullable<AiPromptWorkspaceSnapshot['boards']>[number]): CardAnchor | null {
  const card = snapshot.selectedCard
  if (!card) return {}
  if (card.boardId !== board.id || board.shared || board.role === 'viewer' || board.role === 'copy' || snapshot.readOnly) return null
  const stages = board.stages || []
  const branches = board.branchNodes || snapshot.activeBoardBranches || []
  if (card.kind === 'milestone') return stages.some(stage => stage.id === card.id) ? { sourceStageId: card.id } : null
  if (card.kind === 'branch') return branches.some(branch => branch.id === card.id) ? { sourceBranchId: card.id } : null
  if (card.kind !== 'task') return null
  const task = snapshot.tasks?.find(task => task.id === card.id && task.type?.startsWith('TASK_'))
  if (!task || snapshot.tasksPartial || board.stagesPartial) return null
  const linked = [...new Set([...(task.stageIds || []), ...stages.filter(stage => stage.taskIds?.includes(task.id)).map(stage => stage.id)])]
  if (!linked.length) return {}
  const local = linked.filter(id => stages.some(stage => stage.id === id))
  return linked.length === 1 && local.length === 1 ? { sourceStageId: local[0] } : null
}