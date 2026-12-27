import { createHash } from 'node:crypto'
import { getDatabase } from './database'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'
import { guideReply } from './timiGuide'

export const CONFIRM_ACTION = 'Подтверждаю действие'
export const MAX_CONFIRMED_ACTIONS = 60
export const CANCEL_ACTION = 'Отменить действие'

function scopeOf(snapshot: AiPromptWorkspaceSnapshot | null): string | null {
  if (!snapshot || (!snapshot.activeBoard?.id && !snapshot.accountOnly) || (snapshot.readOnly && snapshot.activeBoardOnly)) return null
  const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks.filter(task => task && typeof task.id === 'string').map(task => [task.id, task.type, task.done, task.title, Boolean((task as { archived?: boolean }).archived), Boolean(task.onBoard), (task as { boardIds?: string[] }).boardIds || [], task.stageIds || []]) : []
  const habits = Array.isArray(snapshot.habits) ? snapshot.habits.filter(task => task && typeof task.id === 'string').map(task => [task.id, 'HABIT', task.title]) : []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards.filter(board => board && typeof board.id === 'string') : []
  return createHash('sha256').update(JSON.stringify([
    snapshot.activeBoard?.id || null, Boolean(snapshot.accountOnly), Boolean(snapshot.boardsPartial), snapshot.activeBoardOnly === true, Boolean(snapshot.readOnly), Boolean(snapshot.tasksPartial),
    tasks.sort(), habits.sort(),
    boards.map(board => [board.id, board.name, board.role ?? null, Boolean(board.shared),
      Boolean(board.branchesPartial), Boolean(board.stagesPartial),
      (board.taskIds || []).slice().sort(),
      (board.branchNodes || []).map(branch => [branch.id,branch.name]).sort(), (board.dependencies || []).slice().sort(), (board.stages || []).map(stage => [stage.id, stage.title, (stage.taskIds || []).slice().sort()]).sort(),
    ]).sort(),
    Boolean(snapshot.mobile), Boolean(snapshot.planning?.partial), (snapshot.activeBoardBranches || []).map(branch=>[branch.id,branch.name]).sort(),
  ])).digest('hex')
}

export function needsActionConfirmation(actions: TimiAction[], input: string): boolean {
  const count = actions.filter(action => action.kind === 'archiveTask' || action.kind === 'deleteTask' || action.kind === 'deleteMilestone').length
  return count > 1 || actions.some(action => ['deleteTask','deleteMilestone','deleteTasks','deleteBoard','deleteBranch','moveBranchToBoard','resetAnalytics'].includes(action.kind))
    || (actions.some(action => action.kind === 'archiveTask') && /(?:все|всё|всю|каждую|весь)/iu.test(input))
}

export function isBulkArchiveRequest(input: string): boolean {
  return /^(?:(?:тими|да|пожалуйста|давай)[,:\s]+)*(?:архивируй|заархивируй|перенеси в архив)\s+(?:все|всё)\s+(?:открытые\s+|активные\s+)?задачи(?:\s+(?:по всем доскам|на всех досках|(?:на|по)\s+доск\p{L}*\s+.+))?[\s.!?]*$/iu.test(input.trim())
}

export function bulkArchiveActions(snapshot: AiPromptWorkspaceSnapshot | null, input = ''): TimiAction[] {
  if (!snapshot || snapshot.mobile || snapshot.tasksPartial || snapshot.boardsPartial || snapshot.planning?.partial || !Array.isArray(snapshot.tasks)) return []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const allBoards = /(?:по всем доскам|на всех досках)/iu.test(input)
  const name = input.match(/(?:на|по)\s+доск\p{L}*\s+(.+?)[.!?]*$/iu)?.[1]?.trim().replace(/^[«"]|[»"]$/gu,'').toLocaleLowerCase()
  const matches = name ? boards.filter(board=>board.name.trim().toLocaleLowerCase()===name) : []
  if((allBoards && snapshot.activeBoardOnly) || (name && matches.length!==1)) return []
  const named = matches[0]
  const canEdit = (board: typeof boards[number] | undefined) => Boolean(board) && !(snapshot.readOnly && board!.id === snapshot.activeBoard?.id) && board!.role !== 'viewer' && board!.role !== 'copy' &&
    (!board!.shared || ['owner', 'editor', 'member'].includes(board!.role ?? ''))
  return snapshot.tasks.filter(task => {
    if (!task || typeof task.id !== 'string' || task.done || (task as { archived?: boolean }).archived || !task.type?.startsWith('TASK_')) return false
    const declaredIds = Array.isArray(task.boardIds) && task.boardIds.length ? task.boardIds : []
    const inferredIds = declaredIds.length ? declaredIds : boards.filter(board => (board.taskIds || []).includes(task.id) ||
      (board.stages || []).some(stage => (stage.taskIds || []).includes(task.id))).map(board => board.id)
    const ids = inferredIds.length ? inferredIds : task.onBoard && snapshot.activeBoard?.id ? [snapshot.activeBoard.id] : []
    const standalone = ids.length === 0 && task.onBoard !== true && !(task.stageIds?.length)
    if (snapshot.activeBoardOnly && !ids.includes(snapshot.activeBoard?.id || '')) return false
    if (named && (!ids.includes(named.id) || ids.length!==1)) return false
    if (allBoards && !ids.length) return false
    const memberships = ids.map(id => boards.find(board => board.id === id))
    return standalone || (ids.length > 0 && memberships.length === ids.length && memberships.every(canEdit))
  }).map(task => {
    const declaredIds = Array.isArray(task.boardIds) && task.boardIds.length ? task.boardIds : []
    const boardIds = declaredIds.length ? declaredIds : boards.filter(board => (board.taskIds || []).includes(task.id) ||
      (board.stages || []).some(stage => (stage.taskIds || []).includes(task.id))).map(board => board.id)
    const fallbackIds = boardIds.length ? boardIds : task.onBoard && snapshot.activeBoard?.id ? [snapshot.activeBoard.id] : []
    const boardId = named?.id || (fallbackIds.includes(snapshot.activeBoard?.id || '') ? snapshot.activeBoard?.id : fallbackIds[0])
    return { kind: 'archiveTask', payload: { id: task.id, ...(boardId ? { boardId } : {}) } }
  })
}

export function prepareConfirmation(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null): { actions: TimiAction[]; summary: string; scope: string } | null {
  const scope = scopeOf(snapshot)
  if (!scope || !snapshot || !actions.length || actions.length > MAX_CONFIRMED_ACTIONS || snapshot.boardsPartial || (snapshot.planning?.partial && actions.some(action => action.kind !== 'deleteBoard'))) return null
  const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks.filter(task => task && typeof task.id === 'string') : []
  const habits = Array.isArray(snapshot.habits) ? snapshot.habits.filter(task => task && typeof task.id === 'string').map(task => ({ ...task, type: 'HABIT', done: false, onBoard: false })) : []
  const visible = [...tasks, ...habits]
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const canEdit = (board: NonNullable<typeof boards[number]> | undefined) =>
    Boolean(board) && board!.role !== 'viewer' && board!.role !== 'copy' &&
    (!board!.shared || board!.role === 'owner' || board!.role === 'editor' || board!.role === 'member')
  const taskBoardIds = (task: typeof visible[number]) => {
    const declaredIds = Array.isArray((task as { boardIds?: string[] }).boardIds) ? (task as { boardIds?: string[] }).boardIds! : []
    if (declaredIds.length) return declaredIds
    const inferredIds = boards.filter(board => (board.taskIds || []).includes(task.id) ||
      (board.stages || []).some(stage => (stage.taskIds || []).includes(task.id))).map(board => board.id)
    if (inferredIds.length) return inferredIds
    return task.onBoard && snapshot.activeBoard?.id ? [snapshot.activeBoard.id] : []
  }
  const isStandaloneTask = (task: typeof visible[number], requested?: unknown) =>
    !snapshot.activeBoardOnly && !requested && taskBoardIds(task).length === 0 && task.onBoard !== true &&
    !((task as { stageIds?: string[] }).stageIds?.length)
  const boardForTask = (task: typeof visible[number], requested?: unknown) => {
    const ids = taskBoardIds(task)
    if(snapshot.activeBoardOnly && (!ids.includes(snapshot.activeBoard?.id || '') || (requested && requested!==snapshot.activeBoard?.id))) return undefined
    const candidates = boards.filter(board => ids.includes(board.id))
    if (!candidates.length || candidates.length !== ids.length || candidates.some(board => !canEdit(board))) return undefined
    if (requested) return candidates.find(board => board.id === String(requested) && canEdit(board))
    const active = candidates.find(board => board.id === snapshot.activeBoard?.id)
    if (active && canEdit(active)) return active
    return candidates.length === 1 && canEdit(candidates[0]) ? candidates[0] : undefined
  }
  if (actions.filter(action => action.kind === 'deleteBoard').length > 1) return null
  const approved: TimiAction[] = []
  const summary: string[] = []
  const seen = new Set<string>()
  for (const action of actions) {
    if (action.kind === 'archiveTask' || action.kind === 'deleteTask') {
      const row = visible.find(item => item.id === action.payload.id)
      if (!row || !(row.type?.startsWith('TASK_') || (row.type === 'HABIT' && action.kind === 'deleteTask' && !snapshot.activeBoardOnly)) ||
          (action.kind === 'archiveTask' && (row.done || Boolean((row as { archived?: boolean }).archived))) || seen.has(row.id)) return null
      const board = boardForTask(row, action.payload.boardId)
      const standalone = isStandaloneTask(row, action.payload.boardId)
      if (!board && !standalone) return null
      seen.add(row.id)
      approved.push({ kind: action.kind, payload: { id: row.id, ...(board ? { boardId: board.id } : {}) } })
      summary.push((action.kind === 'archiveTask' ? 'Архивировать: ' : 'Удалить: ') + row.title.slice(0, 100))
    } else if (action.kind === 'deleteTasks') {
      if (snapshot.tasksPartial || snapshot.boardsPartial) return null // the full target set is not available.
      const except = new Set(Array.isArray(action.payload.exceptTypes) ? action.payload.exceptTypes : ['HABIT'])
      const includeArchived = action.payload.includeArchived === true
      const requestedIds = Array.isArray(action.payload.ids)
        ? new Set(action.payload.ids.filter((id): id is string => typeof id === 'string'))
        : null
      if (requestedIds && !requestedIds.size) return null
      const rows = visible.filter(task => {
        if (requestedIds && !requestedIds.has(task.id)) return false
        if (!task.type?.startsWith('TASK_') && !(task.type === 'HABIT' && !except.has('HABIT'))) return false
        const archived = Boolean((task as { archived?: boolean }).archived)
        const boardIds = Array.isArray((task as { boardIds?: string[] }).boardIds) ? (task as { boardIds?: string[] }).boardIds! : []
        const onActiveBoard = Boolean(task.onBoard || boardIds.includes(snapshot.activeBoard?.id || ''))
        const standalone = isStandaloneTask(task)
        return !except.has(task.type) && (!snapshot.activeBoardOnly || onActiveBoard) &&
          (includeArchived ? (!task.done || archived) : (!task.done && !archived))
      })
      if (!rows.length || rows.length > MAX_CONFIRMED_ACTIONS || (requestedIds && rows.length !== requestedIds.size) || rows.some(task => seen.has(task.id))) return null
      const expanded = rows.map(task => {
        const ids = taskBoardIds(task)
        const preferred = ids.includes(snapshot.activeBoard?.id || '') ? snapshot.activeBoard?.id : ids[0]
        const board = boardForTask(task, preferred)
        if (board) return { kind: 'deleteTask' as const, payload: { id: task.id, boardId: board.id } }
        return isStandaloneTask(task) ? { kind: 'deleteTask' as const, payload: { id: task.id } } : null
      })
      if (expanded.some(action => !action)) return null
      rows.forEach(task => seen.add(task.id))
      if (rows.every(row => row.type === 'HABIT')) approved.push({kind:'deleteTasks',payload:{ids:rows.map(row=>row.id),exceptTypes:['TASK_DAY','TASK_WEEK','TASK_MONTH','TASK_YEAR']}})
      else approved.push(...expanded as TimiAction[])
      summary.push('Удалить ' + rows.length + ' открытых задач из выбранных досок')
    } else if (action.kind === 'deleteBoard') {
      const board = boards.find(item => item && item.id === action.payload.id)
      if (snapshot.mobile || snapshot.activeBoardOnly || snapshot.boardsPartial || !board || board.shared || (board.role && board.role !== 'owner') || boards.length <= 1 || (snapshot.readOnly && board.id === snapshot.activeBoard?.id)) return null
      approved.push({ kind: 'deleteBoard', payload: { id: board.id } })
      summary.push('Удалить доску «' + board.name.slice(0, 100) + '»')
    } else if (action.kind === 'deleteBranch' || action.kind === 'moveBranchToBoard') {
      const board=boards.find(item=>item.id===(action.payload.boardId || snapshot.activeBoard?.id)); const branch=(board?.branchNodes || (board?.id===snapshot.activeBoard?.id ? snapshot.activeBoardBranches : []) || []).find(item=>item.id===action.payload.id);
      if(!board || !branch || !canEdit(board) || board.branchesPartial) return null;
      if(action.kind==='moveBranchToBoard') {const target=boards.find(item=>item.id===action.payload.targetBoardId); if(snapshot.activeBoardOnly || board.shared || !target || target.shared || !canEdit(target) || board.id===target.id) return null; approved.push({kind:action.kind,payload:{id:branch.id,targetBoardId:target.id}}); summary.push('Перенести ветку «'+branch.name+'» на доску «'+target.name+'»')}
      else {approved.push({kind:action.kind,payload:{id:branch.id,boardId:board.id}});summary.push('Удалить ветку «'+branch.name+'»')}
    } else if (action.kind === 'deleteMilestone') {
      const board = boards.find(item => item && item.id === (action.payload.boardId || snapshot.activeBoard?.id))
      const stage = board?.stages?.find(item => item.id === action.payload.id)
      if (!board || !canEdit(board) || !stage || (snapshot.activeBoardOnly && board.id !== snapshot.activeBoard?.id)) return null
      approved.push({ kind: 'deleteMilestone', payload: { id: stage.id, boardId: board.id } })
      summary.push('Удалить этап «' + stage.title.slice(0, 100) + '»')
    } else if (action.kind === 'resetAnalytics') {
      if (snapshot.activeBoardOnly) return null
      approved.push({ kind: 'resetAnalytics', payload: {} })
      summary.push('Сбросить аналитику, уровни и историю выполнений аккаунта')
    } else return null // split mixed destructive and constructive requests.
  }
  if (approved.length > MAX_CONFIRMED_ACTIONS) return null
  return { actions: approved, summary: summary.length > 6 ? summary.slice(0, 6).join('; ') + '; ещё ' + (summary.length - 6) + ' задач' : summary.join('; '), scope }
}

export async function clearConfirmation(userId: string, chatId: string): Promise<void> {
  const sql = getDatabase()
  if (sql) await sql`DELETE FROM cof_ai_pending_actions WHERE user_id = ${userId} AND chat_id = ${chatId}`
}

export async function stageConfirmation(userId: string, chatId: string, prepared: NonNullable<ReturnType<typeof prepareConfirmation>>) {
  const sql = getDatabase()
  if (!sql || prepared.actions.length > MAX_CONFIRMED_ACTIONS) return guideReply('Не могу безопасно подтвердить изменения. Ничего не изменил.')
  const saved = await sql`
    INSERT INTO cof_ai_pending_actions (user_id, chat_id, scope, actions, summary, expires_at)
    SELECT ${userId}, ${chatId}, ${prepared.scope}, ${JSON.stringify(prepared.actions)}::jsonb, ${prepared.summary}, NOW() + INTERVAL '5 minutes'
    FROM cof_users WHERE id = ${userId} FOR KEY SHARE
    ON CONFLICT (user_id, chat_id) DO UPDATE SET chat_id = EXCLUDED.chat_id, scope = EXCLUDED.scope, actions = EXCLUDED.actions, summary = EXCLUDED.summary, expires_at = EXCLUDED.expires_at
    RETURNING user_id
  `
  if (!saved.length) return guideReply('Аккаунт недоступен. Ничего не изменил.')
  return {
    ...guideReply(prepared.summary + '. Ничего пока не изменено.', 'Подтверди эти изменения?'),
    options: [{ label: CONFIRM_ACTION, icon: 'check' }, { label: CANCEL_ACTION }],
  }
}

export async function consumeConfirmation(userId: string, chatId: string, snapshot: AiPromptWorkspaceSnapshot | null) {
  const sql = getDatabase()
  const scope = scopeOf(snapshot)
  if (!sql || !scope) return guideReply('Доска недоступна для изменения. Повтори исходную просьбу.')
  const rows = await sql`SELECT actions FROM cof_ai_pending_actions
    WHERE user_id = ${userId} AND chat_id = ${chatId} AND scope = ${scope} AND expires_at > NOW()
    `
  const actions = rows[0]?.actions
  if (!Array.isArray(actions) || !actions.length || actions.length > MAX_CONFIRMED_ACTIONS) return guideReply('Подтверждение устарело или состав задач изменился. Повтори исходную просьбу.')
  const prepared = prepareConfirmation(actions as TimiAction[], snapshot)
  if (!prepared) return guideReply('Доска или один из объектов недоступны для изменения. Ничего не изменено.')
  const consumed = await sql`DELETE FROM cof_ai_pending_actions WHERE user_id = ${userId} AND chat_id = ${chatId} AND scope = ${scope} AND expires_at > NOW() AND actions = ${JSON.stringify(actions)}::jsonb RETURNING actions`
  if (!consumed.length) return guideReply('Подтверждение устарело или уже использовано. Ничего не изменено.')
  return { ...guideReply('Подтверждение принято. Применяю согласованные изменения.'), actions: prepared.actions }
}
