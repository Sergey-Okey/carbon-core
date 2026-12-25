import { boardManagementIntent, isBoardClarification, requestedTaskObject, requestedTaskHorizon, relativeTaskDate, unsupportedHabitFrequency, type BoardManagement } from '../../shared/timiWorkspaceIntent'
import type { ChatMessage } from './aiProvider'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'

export function workspaceBoardIntent(input: string, history: ChatMessage[]): { operation: BoardManagement; context: string } | null {
  const operation=boardManagementIntent(input)
  if (operation) return {operation, context:input}
  const last=history.at(-1), previous=history.at(-2)
  if (last?.role !== 'assistant' || previous?.role !== 'user' || typeof last.content !== 'string' || typeof previous.content !== 'string') return null
  if (!isBoardClarification(input,previous.content,last.content)) return null
  const inherited=boardManagementIntent(previous.content)
  return inherited ? {operation:inherited,context:previous.content+'\n'+input} : null
}

const ownBoard=(board: NonNullable<AiPromptWorkspaceSnapshot['boards']>[number]) => !board.shared && (!board.role || board.role === 'owner')
function directBoardReference(input: string, board: { id: string; name: string }, activeId?: string) {
  if (board.id === activeId && /(?:текущую|активную|эту|текущей|активной)\s+доск/iu.test(input)) return true
  const line=input.toLocaleLowerCase(), name=board.name.trim().toLocaleLowerCase()
  if (!name) return false
  return line.includes('«'+name+'»') || line.includes('"'+name+'"') || line.split(/[^\p{L}\p{N}]+/u).includes(name) || (name.includes(' ') && line.includes(name))
}

export function authorizeWorkspaceActions(
  input: string,
  actions: TimiAction[],
  snapshot: AiPromptWorkspaceSnapshot | null,
  boardRequest: ReturnType<typeof workspaceBoardIntent>,
): TimiAction[] {
  const boards = Array.isArray(snapshot?.boards)
    ? snapshot.boards.filter(row => row && typeof row.id === 'string' && typeof row.name === 'string')
    : []
  const activeId = snapshot?.activeBoard?.id || ''
  const canEdit = (board: typeof boards[number] | undefined) =>
    Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
    (!board!.shared || board!.role === 'owner' || board!.role === 'editor' || board!.role === 'member')
  const mentioned = boards.filter(board => directBoardReference(input, board, activeId))
  const longestMention = Math.max(0, ...mentioned.map(board => board.name.length))
  const explicitMatches = mentioned.filter(board => board.name.length === longestMention)
  const explicitBoard = explicitMatches.length === 1 ? explicitMatches[0] : undefined
  const getBoard = (id: unknown) => boards.find(board => board.id === String(id || ''))
  const taskRows = Array.isArray(snapshot?.tasks) ? snapshot.tasks : []
  const habitRows = Array.isArray(snapshot?.habits) ? snapshot.habits : []
  const desired = requestedTaskObject(input)
  const horizon = requestedTaskHorizon(input)
  const due = relativeTaskDate(input, snapshot?.nowLocal)

  if (boardRequest) {
    const { operation, context } = boardRequest
    if (snapshot?.mobile && operation !== 'rename') return []
    if (snapshot?.activeBoardOnly && operation !== 'rename') return []
    const targetContext = operation === 'rename'
      ? context.replace(/\s+(?:в|на)\s+[^\n]+$/iu, '')
      : context
    const referenced = boards.filter(board => directBoardReference(targetContext, board, activeId))
    const longest = Math.max(0, ...referenced.map(board => board.name.length))
    const matching = referenced.filter(board => board.name.length === longest)
    if (operation === 'rename' && !matching.length && /переименуй\s+(?:мне\s+)?доску\s+(?:в|на)\s+/iu.test(context)) {
      const active = getBoard(activeId)
      if (active) matching.push(active)
    }
    return actions.filter(action => {
      if (operation === 'create') {
        return (action.kind === 'createBoard' || action.kind === 'createBoardPlan') &&
          typeof action.payload.name === 'string' &&
          !boards.some(board => board.name.toLocaleLowerCase() === String(action.payload.name).trim().slice(0, 48).toLocaleLowerCase())
      }
      if (action.kind !== (operation === 'rename' ? 'updateBoard' : 'deleteBoard')) return false
      const board = getBoard(action.payload.id)
      if (!board || (snapshot?.activeBoardOnly && board.id !== activeId)) return false
      if (matching.length !== 1 || matching[0].id !== board.id) return false
      if (operation === 'delete') return ownBoard(board) && boards.length > 1
      return ownBoard(board) || (board.shared && (board.role === 'owner' || board.role === 'editor'))
    }).slice(0, 1).map(action => {
      const board = getBoard(action.payload.id)
      return board ? { ...action, payload: { ...action.payload, boardId: board.id } } : action
    })
  }

  const taskBoardIds = (task: NonNullable<typeof taskRows[number]>): string[] => {
    const declared = Array.isArray(task.boardIds) ? task.boardIds.filter(id => typeof id === 'string') : []
    if (declared.length) return [...new Set(declared)]
    const inferred = boards.filter(board =>
      (board.taskIds || []).includes(task.id) ||
      (board.stages || []).some(stage => (stage.taskIds || []).includes(task.id)),
    ).map(board => board.id)
    if (inferred.length) return inferred
    return task.onBoard && activeId ? [activeId] : []
  }
  const chooseBoard = (candidateIds: string[], explicitId?: unknown) => {
    const allowed = [...new Set(candidateIds)].map(id => getBoard(id)).filter((board): board is typeof boards[number] => Boolean(board))
    if (explicitId) {
      const requestedId = String(explicitId)
      if (explicitBoard && explicitBoard.id !== requestedId) return undefined
      const selected = allowed.find(board => board.id === requestedId)
      if (!selected || !canEdit(selected)) return undefined
      if (!explicitBoard) {
        const active = allowed.find(board => board.id === activeId)
        if (active) return requestedId === activeId ? selected : undefined
        if (allowed.length !== 1) return undefined
      }
      return selected
    }
    if (explicitBoard && allowed.some(board => board.id === explicitBoard.id)) {
      return canEdit(explicitBoard) ? explicitBoard : undefined
    }
    const active = allowed.find(board => board.id === activeId)
    if (active) return canEdit(active) ? active : undefined
    if (allowed.length === 1 && canEdit(allowed[0])) return allowed[0]
    return undefined
  }
  const chooseTaskBoard = (task: NonNullable<typeof taskRows[number]>, explicitId?: unknown) => {
    const ids = taskBoardIds(task)
    const memberships = ids.map(id => getBoard(id)).filter((board): board is typeof boards[number] => Boolean(board))
    // Task records are global. A mutation must not affect an unlisted or read-only board.
    if (!memberships.length || memberships.length !== ids.length || memberships.some(board => !canEdit(board))) return undefined
    if (explicitBoard && !ids.includes(explicitBoard.id)) return undefined
    if (ids.length === 1 && explicitId && String(explicitId) !== ids[0]) return undefined
    return chooseBoard(ids, ids.length === 1 ? undefined : explicitId)
  }
  const boardForStage = (query: string, explicitId?: unknown) => {
    const scopedBoards = explicitBoard ? [explicitBoard] : explicitId ? [getBoard(explicitId)].filter((board): board is typeof boards[number] => Boolean(board)) : boards
    const exactIdExists = scopedBoards.some(board => (board.stages || []).some(stage => stage.id === query))
    if (scopedBoards.some(board => board.stagesPartial) && (!exactIdExists || !input.includes(query))) return undefined
    const matches = boards.filter(board => (board.stages || []).some(stage =>
      stage.id === query || stage.title.toLocaleLowerCase() === query.toLocaleLowerCase(),
    ))
    const ids = matches.map(board => board.id)
    if (explicitBoard && !ids.includes(explicitBoard.id)) return undefined
    if (ids.length === 1) return explicitId && String(explicitId) !== ids[0] ? undefined : chooseBoard(ids)
    return chooseBoard(ids, explicitId)
  }
  const stageForQuery = (board: typeof boards[number], query: string) => {
    const matches = (board.stages || []).filter(stage =>
      stage.id === query || stage.title.toLocaleLowerCase() === query.toLocaleLowerCase(),
    )
    return matches.length === 1 ? matches[0] : undefined
  }
  const boardForBranch = (query: string, board?: typeof boards[number]) => {
    if (board?.branchesPartial && (!(board.branchNodes || []).some(branch => branch.id === query) || !input.includes(query))) return undefined
    const candidates = board ? [board] : boards
    const matches = candidates.filter(item => (item.branchNodes || []).some(branch => branch.id === query || branch.name.toLocaleLowerCase() === query.toLocaleLowerCase()))
    return matches.length === 1 ? matches[0] : undefined
  }
  const out: TimiAction[] = []

  for (const action of actions) {
    const p = action.payload || {}
    const id = String(p.id ?? '')
    if (['createBoard', 'updateBoard', 'deleteBoard'].includes(action.kind)) continue

    if (['updateTask', 'completeTask', 'deleteTask', 'archiveTask'].includes(action.kind)) {
      if (!id && snapshot?.tasksPartial) continue
      const titleQuery = String(p.title ?? '').trim().toLocaleLowerCase()
      let matchingTasks = id
        ? taskRows.filter(row => row?.id === id && row.type?.startsWith('TASK_'))
        : titleQuery ? taskRows.filter(row => row?.title?.trim().toLocaleLowerCase() === titleQuery && row.type?.startsWith('TASK_')) : []
      if (!id && titleQuery) {
        if (explicitBoard) matchingTasks = matchingTasks.filter(row => taskBoardIds(row).includes(explicitBoard.id))
        else {
          const activeMatches = matchingTasks.filter(row => taskBoardIds(row).includes(activeId))
          if (activeMatches.length) matchingTasks = activeMatches
        }
      }
      const task = matchingTasks.length === 1 ? matchingTasks[0] : undefined
      const resolvedId = task?.id || id
      if (task && snapshot?.tasksPartial && resolvedId && snapshot.selectedCard?.id !== resolvedId && !input.includes(resolvedId)) continue
      if (task && resolvedId && snapshot?.selectedCard?.id !== resolvedId && !input.includes(resolvedId)) {
        const taskTitle = task.title.trim().toLocaleLowerCase()
        const preferredBoardId = explicitBoard?.id ?? (taskBoardIds(task).includes(activeId) ? activeId : undefined)
        const sameTitle = taskRows.filter(row => row?.type?.startsWith('TASK_') && row.title.trim().toLocaleLowerCase() === taskTitle &&
          (!preferredBoardId || taskBoardIds(row).includes(preferredBoardId)))
        if (sameTitle.length > 1) continue
      }
      const matchingHabits = id
        ? habitRows.filter(row => row?.id === id)
        : titleQuery ? habitRows.filter(row => row?.title?.trim().toLocaleLowerCase() === titleQuery) : []
      const habit = matchingHabits.length === 1 ? matchingHabits[0] : undefined
      if (action.kind === 'completeTask' && desired === 'habit' && habit) {
        out.push({ ...action, payload: { ...p, id: habit.id } })
        continue
      }
      if (desired === 'habit' && !habit) continue
      if (!task || (desired === 'habit' && action.kind !== 'completeTask')) continue
      if ((action.kind === 'completeTask' && (task.done || task.archived)) ||
          (action.kind === 'archiveTask' && (task.done || task.archived))) continue
      const memberships = taskBoardIds(task)
      const standalone = Boolean(snapshot && !snapshot.activeBoardOnly) && !p.boardId && !explicitBoard && memberships.length === 0 && task.onBoard !== true && !(task.stageIds?.length)
      const board = standalone ? undefined : chooseTaskBoard(task, p.boardId)
      if (!standalone && !board) continue
      if (action.kind === 'updateTask' && desired === 'habit') continue
      out.push({ ...action, payload: { ...p, id: resolvedId, ...(board ? { boardId: board.id } : {}), ...(due ? { dueDate: due } : {}) } })
      continue
    }

    if (action.kind === 'createTask' && desired === 'habit') {
      out.push({ kind: 'createHabit', payload: { title: p.title, frequency: 'daily' } })
      continue
    }

    if (action.kind === 'deleteTasks') {
      if (snapshot?.mobile || snapshot?.activeBoardOnly || snapshot?.tasksPartial) continue
      out.push(action)
      continue
    }

    if (['updateMilestone', 'deleteMilestone', 'moveMilestone', 'addStageTasks'].includes(action.kind)) {
      const stageQuery = id || String(p.stage ?? '')
      const board = boardForStage(stageQuery, p.boardId)
      const stage = board ? stageForQuery(board, stageQuery) : undefined
      if (!board || !canEdit(board) || !stage) continue
      if (action.kind === 'moveMilestone' && !boardForBranch(String(p.branch ?? ''), board)) continue
      out.push({ ...action, payload: { ...p, id: stage.id, boardId: board.id } })
      continue
    }

    if (action.kind === 'linkStages') {
      const from = String(p.from ?? '')
      const to = String(p.to ?? '')
      const scopedStageBoards = explicitBoard ? [explicitBoard] : p.boardId ? [getBoard(p.boardId)].filter((board): board is typeof boards[number] => Boolean(board)) : boards
      if (scopedStageBoards.some(board => board.dependenciesPartial)) continue
      if (scopedStageBoards.some(board => board.stagesPartial) &&
          (!scopedStageBoards.some(board => (board.stages || []).some(stage => stage.id === from)) ||
           !scopedStageBoards.some(board => (board.stages || []).some(stage => stage.id === to)) ||
           !input.includes(from) || !input.includes(to))) continue
      const fromBoards = boards.filter(board => (board.stages || []).some(stage => stage.id === from || stage.title.toLocaleLowerCase() === from.toLocaleLowerCase()))
      const toBoards = boards.filter(board => (board.stages || []).some(stage => stage.id === to || stage.title.toLocaleLowerCase() === to.toLocaleLowerCase()))
      const common = fromBoards.filter(board => toBoards.some(other => other.id === board.id))
      const commonIds = common.map(item => item.id)
      const board = explicitBoard && !commonIds.includes(explicitBoard.id)
        ? undefined
        : commonIds.length === 1
          ? (p.boardId && String(p.boardId) !== commonIds[0] ? undefined : chooseBoard(commonIds))
          : chooseBoard(commonIds, p.boardId)
      const fromStage = board ? stageForQuery(board, from) : undefined
      const toStage = board ? stageForQuery(board, to) : undefined
      if (!board || !fromStage || !toStage || fromStage.id === toStage.id) continue
      out.push({ ...action, payload: { ...p, from: fromStage.id, to: toStage.id, boardId: board.id } })
      continue
    }

    if (action.kind === 'createMilestone' || action.kind === 'createBranch' ||
        action.kind === 'createTask' || action.kind === 'createBoardPlan' ||
        action.kind === 'advancePlan' || action.kind === 'decorateBoard' ||
        action.kind === 'decorateBranch') {
      if (action.kind === 'createBoardPlan' && typeof p.name === 'string') continue
      const board = chooseBoard(boards.map(item => item.id), p.boardId)
      if (!board) continue
      if (action.kind === 'advancePlan') {
        if (board.stagesPartial || snapshot?.tasksPartial) continue
        const linkedTasks = taskRows.filter(task => taskBoardIds(task).includes(board.id))
        if (linkedTasks.some(task => !chooseTaskBoard(task, board.id))) continue
      }
      if (action.kind === 'createMilestone' && p.branch && !boardForBranch(String(p.branch), board)) continue
      if (action.kind === 'decorateBranch' && !boardForBranch(String(p.branch ?? ''), board)) continue
      if (action.kind === 'createTask') {
        if (p.type === 'HABIT') continue
        const type = horizon || (typeof p.type === 'string' && p.type.startsWith('TASK_') ? p.type : 'TASK_DAY')
        if (p.dueTime && type !== 'TASK_DAY') continue
        out.push({ ...action, payload: { ...p, type, boardId: board.id, ...(due ? { dueDate: due } : {}) } })
        continue
      }
      out.push({ ...action, payload: { ...p, boardId: board.id } })
      continue
    }

    if (action.kind === 'createHabit') {
      if (desired === 'task') {
        const board = chooseBoard(boards.map(item => item.id), p.boardId)
        if (!board) continue
        const type = horizon || 'TASK_DAY'
        out.push({ kind: 'createTask', payload: { title: p.title, type, boardId: board.id, ...(due ? { dueDate: due } : {}) } })
        continue
      }
      if (desired === 'habit' && unsupportedHabitFrequency(input)) continue
      if (p.frequency && p.frequency !== 'daily') continue
      out.push({ kind: 'createHabit', payload: { title: p.title, frequency: 'daily' } })
      continue
    }

    if (action.kind === 'completeTask' && desired === 'habit') continue
    out.push(action)
  }

  return out
}
