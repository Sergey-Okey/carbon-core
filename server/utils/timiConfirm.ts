import { createHash } from 'node:crypto'
import { getDatabase } from './database'
import type { AiPromptWorkspaceSnapshot } from './aiPrompt'
import type { TimiAction } from './aiProtocol'
import { guideReply } from './timiGuide'

export const CONFIRM_ACTION = 'Подтверждаю действие'
export const CANCEL_ACTION = 'Отменить действие'

function scopeOf(snapshot: AiPromptWorkspaceSnapshot | null): string | null {
  if (!snapshot || (!snapshot.activeBoard?.id && !snapshot.accountOnly) || (snapshot.readOnly && snapshot.activeBoardOnly)) return null
  const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks.filter(task => task && typeof task.id === 'string').map(task => [task.id, task.type, task.done, task.archived, task.title]) : []
  const habits = Array.isArray(snapshot.habits) ? snapshot.habits.filter(task => task && typeof task.id === 'string').map(task => [task.id, 'HABIT', task.title]) : []
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards.filter(board => board && typeof board.id === 'string').map(board => [board.id, board.name, board.role ?? null, Boolean(board.shared)]) : []
  const branches = Array.isArray(snapshot.activeBoardBranches) ? snapshot.activeBoardBranches.filter(branch => branch && typeof branch.id === 'string').map(branch => [branch.id, branch.name]) : []
  const stages = (Array.isArray(snapshot.boards) ? snapshot.boards : []).find(board => board.id === snapshot.activeBoard?.id)?.stages ?? []
  return createHash('sha256').update(JSON.stringify([
    snapshot.activeBoard?.id ?? null, snapshot.activeBoardOnly === true, snapshot.accountOnly === true, Boolean(snapshot.readOnly),
    tasks.sort(), habits.sort(), boards.sort(), branches.sort(), stages.map(stage => [stage.id, stage.title, stage.branch]).sort(), Boolean(snapshot.planning?.partial),
  ])).digest('hex')
}

export function needsActionConfirmation(actions: TimiAction[], input: string): boolean {
  const count = actions.filter(action => action.kind === 'archiveTask' || action.kind === 'deleteTask' || action.kind === 'deleteMilestone').length
  return count > 1 || actions.some(action => ['deleteTasks','deleteBoard','deleteBranch','deleteMilestone','moveBranchToBoard','resetAnalytics'].includes(action.kind))
    || (actions.some(action => action.kind === 'archiveTask') && /(?:все|всё|всю|каждую|весь)/iu.test(input))
}

export function isBulkArchiveRequest(input: string): boolean {
  return /^(?:(?:тими|да|пожалуйста|давай)[,:\s]+)*(?:архивируй|заархивируй|перенеси в архив)\s+(?:все|всё)\s+(?:открытые\s+|активные\s+)?задачи[\s.!?]*$/iu.test(input.trim())
}

export function bulkArchiveActions(snapshot: AiPromptWorkspaceSnapshot | null): TimiAction[] {
  if (!snapshot || snapshot.readOnly || snapshot.planning?.partial || !Array.isArray(snapshot.tasks)) return []
  return snapshot.tasks.filter(task => task && typeof task.id === 'string' && !task.done && !task.archived && task.type?.startsWith('TASK_') && (!snapshot.activeBoardOnly || task.onBoard))
    .map(task => ({ kind: 'archiveTask', payload: { id: task.id } }))
}

export function prepareConfirmation(actions: TimiAction[], snapshot: AiPromptWorkspaceSnapshot | null): { actions: TimiAction[]; summary: string; scope: string } | null {
  const scope = scopeOf(snapshot)
  if (!scope || !snapshot || !actions.length || (snapshot.planning?.partial && actions.some(action => !['deleteBoard', 'resetAnalytics'].includes(action.kind)))) return null
  // On a desktop viewer board, only deleting one OTHER owned personal board may be confirmed.
  if (snapshot.readOnly && (actions.length !== 1 || actions[0]?.kind !== 'deleteBoard')) return null
  const tasks = Array.isArray(snapshot.tasks) ? snapshot.tasks.filter(task => task && typeof task.id === 'string') : []
  const habits = Array.isArray(snapshot.habits) ? snapshot.habits.filter(task => task && typeof task.id === 'string').map(task => ({ ...task, type: 'HABIT', done: false, archived: false, onBoard: true })) : []
  const visible = [...tasks, ...habits].filter(task => !snapshot.activeBoardOnly || task.onBoard)
  const boards = Array.isArray(snapshot.boards) ? snapshot.boards : []
  const approved: TimiAction[] = []
  const summary: string[] = []
  const seen = new Set<string>()
  for (const action of actions) {
    if (action.kind === 'archiveTask' || action.kind === 'deleteTask') {
      const row = visible.find(item => item.id === action.payload.id)
      if (!row || (action.kind === 'archiveTask' && (row.done || row.archived || !row.type?.startsWith('TASK_'))) || seen.has(row.id)) return null
      seen.add(row.id)
      approved.push({ kind: action.kind, payload: { id: row.id } })
      summary.push((action.kind === 'archiveTask' ? 'Архивировать: ' : 'Удалить: ') + row.title.slice(0, 100))
    } else if (action.kind === 'deleteTasks') {
      if (action.payload.includeArchived === true) return null // archived task IDs aren't in the visible snapshot.
      const except = new Set(Array.isArray(action.payload.exceptTypes) ? action.payload.exceptTypes : ['HABIT'])
      const ids = visible.filter(task => !task.done && !task.archived && !except.has(task.type)).map(task => task.id)
      if (!ids.length || ids.some(id => seen.has(id))) return null
      ids.forEach(id => seen.add(id))
      approved.push({ kind: 'deleteTasks', payload: { exceptTypes: [...except], ids } })
      summary.push('Удалить ' + ids.length + (except.has('HABIT') ? ' открытых задач' : ' привычек или задач') + ' из видимого списка')
    } else if (action.kind === 'deleteBoard') {
      const board = boards.find(item => item && item.id === action.payload.id)
      if (snapshot.activeBoardOnly || !board || board.shared || (board.role && board.role !== 'owner') || boards.length <= 1 || (snapshot.readOnly && board.id === snapshot.activeBoard?.id)) return null
      approved.push({ kind: 'deleteBoard', payload: { id: board.id } })
      summary.push('Удалить доску «' + board.name.slice(0, 100) + '»')
    } else if (action.kind === 'deleteMilestone') {
      const stage = boards.find(item => item && item.id === snapshot.activeBoard?.id)?.stages?.find(item => item.id === action.payload.id)
      if (!stage) return null
      approved.push({ kind: 'deleteMilestone', payload: { id: stage.id } })
      summary.push('Удалить этап «' + stage.title.slice(0, 100) + '»')
    } else if (action.kind === 'moveBranchToBoard') {
      const source = boards.find(item => item.id === snapshot.activeBoard?.id)
      const target = boards.find(item => item.id === action.payload.targetBoardId)
      const branch = snapshot.activeBoardBranches?.find(item => item.id === action.payload.id)
      if (snapshot.activeBoardOnly || snapshot.accountOnly || !source || !target || !branch || source.id === target.id ||
        source.shared || target.shared || (source.role && source.role !== 'owner') || (target.role && target.role !== 'owner')) return null
      approved.push({ kind: 'moveBranchToBoard', payload: { id: branch.id, targetBoardId: target.id } })
      summary.push('Перенести ветку «' + branch.name + '» со всеми связанными этапами и задачами на доску «' + target.name + '»')
    } else if (action.kind === 'deleteBranch') {
      const branch = snapshot.activeBoardBranches?.find(item => item.id === action.payload.id)
      if (!snapshot.activeBoard?.id || !branch || snapshot.accountOnly) return null
      approved.push({ kind: 'deleteBranch', payload: { id: branch.id } })
      summary.push('Удалить или отсоединить ветку «' + branch.name.slice(0, 100) + '», сохранив её этапы и задачи')
    } else if (action.kind === 'resetAnalytics') {
      if (snapshot.activeBoardOnly) return null
      approved.push({ kind: 'resetAnalytics', payload: {} })
      summary.push('Сбросить личную историю выполнений, уровень и очки лиги; выполненные личные задачи снова станут открытыми')
    } else return null // split mixed destructive and constructive requests.
  }
  return { actions: approved, summary: summary.length > 6 ? summary.slice(0, 6).join('; ') + '; ещё ' + (summary.length - 6) + ' задач' : summary.join('; '), scope }
}

export async function clearConfirmation(userId: string): Promise<void> {
  const sql = getDatabase()
  if (sql) await sql`DELETE FROM cof_ai_pending_actions WHERE user_id = ${userId}`
}

export async function stageConfirmation(userId: string, chatId: string, prepared: NonNullable<ReturnType<typeof prepareConfirmation>>) {
  const sql = getDatabase()
  if (!sql) return guideReply('Не могу безопасно подтвердить изменения. Ничего не изменил.')
  await sql`
    INSERT INTO cof_ai_pending_actions (user_id, chat_id, scope, actions, summary, expires_at)
    VALUES (${userId}, ${chatId}, ${prepared.scope}, ${JSON.stringify(prepared.actions)}::jsonb, ${prepared.summary}, NOW() + INTERVAL '5 minutes')
    ON CONFLICT (user_id) DO UPDATE SET chat_id = EXCLUDED.chat_id, scope = EXCLUDED.scope, actions = EXCLUDED.actions, summary = EXCLUDED.summary, expires_at = EXCLUDED.expires_at
  `
  return {
    ...guideReply(prepared.summary + '. Ничего пока не изменено.', 'Подтверди эти изменения?'),
    options: [{ label: CONFIRM_ACTION, icon: 'check' }, { label: CANCEL_ACTION }],
  }
}

export async function consumeConfirmation(userId: string, chatId: string, snapshot: AiPromptWorkspaceSnapshot | null) {
  const sql = getDatabase()
  const scope = scopeOf(snapshot)
  if (!sql || !scope) return guideReply('Доска недоступна для изменения. Повтори исходную просьбу.')
  const rows = await sql`DELETE FROM cof_ai_pending_actions
    WHERE user_id = ${userId} AND chat_id = ${chatId} AND scope = ${scope} AND expires_at > NOW()
    RETURNING actions`
  const actions = rows[0]?.actions
  if (!Array.isArray(actions) || !actions.length || actions.length > 60) return guideReply('Подтверждение устарело или состав задач изменился. Повтори исходную просьбу.')
  if (snapshot?.readOnly) {
    // Revalidate the exception on consumption, never release other destructive operations.
    const prepared = actions.length === 1 && actions[0]?.kind === 'deleteBoard' && actions[0]?.payload
      ? prepareConfirmation(actions as TimiAction[], snapshot) : null
    if (!prepared) return guideReply('Доска недоступна для изменения. Ничего не изменено.')
    return { ...guideReply('Подтверждение принято. Применяю согласованные изменения.'), actions: prepared.actions }
  }
  return { ...guideReply('Подтверждение принято. Применяю согласованные изменения.'), actions: actions as TimiAction[] }
}
