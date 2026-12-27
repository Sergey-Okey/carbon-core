import { createHash } from 'node:crypto'
import { canonicalTimiJson } from '../../shared/timiSyncFingerprint'
import type { TimiAction } from './aiProtocol'
import type { StoredSyncState } from './syncStorage'

type Row = Record<string, unknown>
type Key = readonly string[]
type Removal = { from: string; to?: string }
export type TimiRemovalAllowance = { entries: Removal[] }
const row = (value: unknown): Row | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Row : null
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(row).filter((value): value is Row => value !== null) : []
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((value): value is string => typeof value === 'string') : []
const exactKey = (key: Key) => canonicalTimiJson(key)
const fingerprint = (salt: string, key: Key) => createHash('sha256').update(salt + '\0' + exactKey(key)).digest('hex')
const taskId = (task: Row) => text(task.id) || text(row(task.task)?.id)
const localBoard = (board: Row) => board.shared !== true && !board.inviteCode && !['viewer', 'copy'].includes(text(board.role))
const entity = (kind: string, id: string, record: Row): Key => [kind, id || canonicalTimiJson(record)]
const scoped = (kind: string, board: string, id: string, record: Row): Key => [kind, board, id || canonicalTimiJson(record)]
const edgeKey = (board: string, edge: Row): Key => ['edge', board, text(edge.source), text(edge.target)]
const logKey = (entry: Row): Key => ['completion', text(entry.id) || canonicalTimiJson([entry.taskId, entry.at])]
const historyKey = (entry: Row): Key => entity('history', text(entry.date), entry)
const taskKey = (task: Row) => entity('task', taskId(task), task)
const trashKey = (task: Row) => entity('trash', taskId(task), task)
const branchKey = (board: string, branch: Row) => scoped('branch', board, text(branch.id), branch)
const stageKey = (board: string, stage: Row) => scoped('stage', board, text(stage.id), stage)
const DAY = 24 * 60 * 60 * 1000

function boardsOf(state: StoredSyncState): Row[] {
  // The top-level graph is the active-board mirror, not a second board.
  if (Array.isArray(state.branches?.boards)) return rows(state.branches.boards)
  if (!Array.isArray(state.branches?.branches)) return []
  return [{ id: text(state.branches.activeBoardId) || 'legacy-active', branches: state.branches.branches, edges: state.branches.edges }]
}
function stageKeys(board: string, stage: Row): Key[] {
  return [stageKey(board, stage), ...strings(stage.taskIds).map(id => ['stage-task', board, text(stage.id), id])]
}
function directKeys(board: string, branch: Row): Key[] {
  const stages = new Set(rows(branch.milestones).flatMap(stage => strings(stage.taskIds)))
  const direct = Array.isArray(branch.directTaskIds) ? strings(branch.directTaskIds) : strings(branch.taskIds).filter(id => !stages.has(id))
  return direct.map(id => ['branch-task', board, text(branch.id), id])
}
function graphKeys(board: Row): Key[] {
  const id = text(board.id), branches = rows(board.branches)
  const nodes = new Set(branches.flatMap(branch => [text(branch.id), ...rows(branch.milestones).map(stage => text(stage.id))]).filter(Boolean))
  return [
    entity('board', id, board),
    ...branches.flatMap(branch => [branchKey(id, branch), ...directKeys(id, branch), ...rows(branch.milestones).flatMap(stage => stageKeys(id, stage))]),
    // Store normalization drops dangling/duplicate paths; only real links are data.
    ...rows(board.edges).filter(edge => nodes.has(text(edge.source)) && nodes.has(text(edge.target))).map(edge => edgeKey(id, edge)),
  ]
}
function inventory(state: StoredSyncState): Key[] {
  return [
    ...rows(state.tasks?.tasks).map(taskKey),
    ...rows(state.tasks?.deletedTasks).map(trashKey),
    ...rows(state.tasks?.completionLog).map(logKey),
    ...rows(state.tasks?.completedTasksHistory).map(historyKey),
    // Legacy calendar events migrate to the independent calendar store.
    ...[...rows(state.tasks?.calendarEvents), ...rows(state.calendarEvents?.events)].map(event => entity('event', text(event.id), event)),
    ...rows(state.tags?.tags).map(tag => entity('tag', text(tag.id), tag)),
    ...rows(state.rewards?.rewards).map(reward => entity('reward', text(reward.id), reward)),
    ...boardsOf(state).flatMap(graphKeys),
  ]
}
function walk(start: string, edges: Row[], allowed: Set<string>, undirected: boolean): Set<string> {
  const visited = new Set([start])
  const pending = [start]
  for (let cursor = 0; cursor < pending.length; cursor++) {
    const node = pending[cursor]
    for (const edge of edges) {
      const source = text(edge.source), target = text(edge.target)
      const next = source === node ? target : undirected && target === node ? source : ''
      if (!next || !allowed.has(next) || visited.has(next)) continue
      visited.add(next)
      pending.push(next)
    }
  }
  return visited
}

/** At reservation time scope allowed removals to persisted entity identities.
 * Hold only salted digests, not full workspace data or raw entity identifiers.
 * Moves name their destination; a move is not permission to drop a record. */
export function buildTimiRemovalAllowance(actions: TimiAction[], state: StoredSyncState, activeBoardId: string, salt: string, now = Date.now()): TimiRemovalAllowance {
  const entries = new Map<string, Removal>()
  const allow = (from: Key, to?: Key) => {
    const key = fingerprint(salt, from)
    entries.set(key, { from: key, ...(to ? { to: fingerprint(salt, to) } : {}) })
  }
  const boards = boardsOf(state)
  const tasks = rows(state.tasks?.tasks)
  const trash = rows(state.tasks?.deletedTasks)
  const logs = rows(state.tasks?.completionLog), history = rows(state.tasks?.completedTasksHistory)
  const completing = actions.filter(action => action.kind === 'completeTask').length
  if (completing || actions.some(action => action.kind === 'reopenTask')) {
    // Existing bounded histories are pruned on completion/reopen, not on unrelated edits.
    const liveLogs = logs.filter(entry => typeof entry.at !== 'number' || entry.at >= now - 90 * DAY)
    for (const entry of logs) if (typeof entry.at === 'number' && entry.at < now - 90 * DAY) allow(logKey(entry))
    for (const entry of liveLogs.slice(0, Math.max(0, liveLogs.length + completing - 3000))) allow(logKey(entry))
    // Client dates are local. Bound the calendar-day cut-off conservatively
    // (one day either side of UTC), not arbitrary history removal.
    const oldest = new Date(now - 88 * DAY).toISOString().slice(0, 10)
    for (const entry of history) if (/^\d{4}-\d{2}-\d{2}$/.test(text(entry.date)) && text(entry.date) < oldest) allow(historyKey(entry))
  }
  const reopenedDates = new Map<string, number>()
  for (const action of actions) if (action.kind === 'reopenTask') {
    const task = tasks.find(task => taskId(task) === text(action.payload.id))
    const at = task?.completedAt
    if (typeof at !== 'number' || !Number.isFinite(new Date(at).getTime()) || at <= 0 || !Number.isFinite(new Date(at + DAY).getTime())) continue
    for (const offset of [-1, 0, 1]) {
      const date = new Date(at + offset * DAY).toISOString().slice(0, 10)
      reopenedDates.set(date, (reopenedDates.get(date) ?? 0) + 1)
    }
  }
  for (const entry of history) if (typeof entry.count === 'number' && entry.count <= (reopenedDates.get(text(entry.date)) ?? 0)) allow(historyKey(entry))
  for (const action of actions) {
    const p = action.payload, kind = action.kind, id = text(p.id)
    if (kind === 'resetAnalytics') {
      for (const entry of logs) allow(logKey(entry))
      for (const entry of history) allow(historyKey(entry))
      continue
    }
    if (kind === 'reopenTask') {
      const task = tasks.find(task => taskId(task) === id)
      const log = [...logs].reverse().find(entry => entry.taskId === id && entry.at === task?.completedAt)
      if (log) allow(logKey(log))
      continue
    }
    if (kind === 'deleteTask' || kind === 'deleteTasks') {
      const ids = new Set(kind === 'deleteTask' ? [id] : strings(p.ids))
      for (const task of tasks) if (ids.has(taskId(task))) allow(taskKey(task), trashKey(task))
      for (const board of boards) for (const key of graphKeys(board)) {
        if ((key[0] === 'stage-task' || key[0] === 'branch-task') && ids.has(key[3]!)) allow(key)
      }
      // The store prunes only those already past its retention windows when
      // deleting; never let a newly removed active task count as a purge.
      for (const task of tasks) {
        const at = Number(task.completedAt || task.updatedAt || task.createdAt || 0)
        if (task.done === true && task.type !== 'HABIT' && Number.isFinite(at) && at > 0 && at < now - 30 * DAY && !ids.has(taskId(task))) allow(taskKey(task))
      }
      for (const task of trash) if (typeof task.deletedAt === 'number' && task.deletedAt < now - 3 * DAY) allow(trashKey(task))
      continue
    }
    if (kind === 'restoreTask') {
      for (const task of trash) if (taskId(task) === id) allow(trashKey(task), taskKey(task))
      continue
    }
    const boardId = kind === 'deleteBoard' ? id : text(p.boardId) || activeBoardId
    const board = boards.find(item => text(item.id) === boardId && localBoard(item))
    if (!board) continue
    const branches = rows(board.branches), edges = rows(board.edges)
    const detachEdges = (ids: Set<string>, crossingOnly: boolean) => {
      for (const edge of edges) {
        const source = ids.has(text(edge.source)), target = ids.has(text(edge.target))
        if (crossingOnly ? source !== target : source || target) allow(edgeKey(boardId, edge))
      }
    }
    if (kind === 'deleteBoard') {
      for (const key of graphKeys(board)) allow(key)
    } else if (kind === 'deleteBranch') {
      const branch = branches.find(branch => text(branch.id) === id)
      if (!branch) continue
      // A branch with stages is detached, not deleted.
      if (!rows(branch.milestones).length) { allow(branchKey(boardId, branch)); for (const key of directKeys(boardId, branch)) allow(key) }
      detachEdges(new Set([id]), false)
    } else if (kind === 'deleteMilestone') {
      const stage = branches.flatMap(branch => rows(branch.milestones)).find(stage => text(stage.id) === id)
      if (stage) { for (const key of stageKeys(boardId, stage)) allow(key); detachEdges(new Set([id]), false) }
    } else if (kind === 'moveMilestone') {
      const host = branches.find(branch => rows(branch.milestones).some(stage => text(stage.id) === id))
      const destination = branches.find(branch => text(branch.id) === text(p.branch) || text(branch.displayName).toLocaleLowerCase() === text(p.branch).toLocaleLowerCase())
      if (!host || !destination) continue
      const stages = rows(host.milestones)
      const moved = walk(id, edges, new Set(stages.map(stage => text(stage.id))), false)
      if (host !== destination && host.detached === true && stages.every(stage => moved.has(text(stage.id)))) { allow(branchKey(boardId, host)); for (const key of directKeys(boardId, host)) allow(key) }
      detachEdges(moved, true)
    } else if (kind === 'moveBranchToBoard') {
      const branch = branches.find(branch => text(branch.id) === id && branch.detached !== true)
      const targetId = text(p.targetBoardId)
      if (!branch || targetId === boardId || !boards.some(item => text(item.id) === targetId && localBoard(item))) continue
      const stages = branches.flatMap(branch => rows(branch.milestones))
      const moved = walk(id, edges, new Set(stages.map(stage => text(stage.id))), true)
      // The actual store starts with every milestone belonging to the root,
      // including disconnected ones, and expands through adjacent stages.
      for (const stage of rows(branch.milestones)) {
        for (const node of walk(text(stage.id), edges, new Set(stages.map(item => text(item.id))), true)) moved.add(node)
      }
      allow(branchKey(boardId, branch), branchKey(targetId, branch))
      for (const key of directKeys(boardId, branch)) allow(key, [key[0]!, targetId, ...key.slice(2)])
      for (const stage of stages) if (moved.has(text(stage.id))) {
        for (const key of stageKeys(boardId, stage)) allow(key, [key[0]!, targetId, ...key.slice(2)])
      }
      for (const edge of edges) {
        const source = moved.has(text(edge.source)), target = moved.has(text(edge.target))
        if (source && target) allow(edgeKey(boardId, edge), edgeKey(targetId, edge))
        else if (source || target) allow(edgeKey(boardId, edge))
      }
      for (const other of branches) if (other !== branch && other.detached === true && rows(other.milestones).every(stage => moved.has(text(stage.id)))) { allow(branchKey(boardId, other)); for (const key of directKeys(boardId, other)) allow(key) }
    }
  }
  return { entries: [...entries.values()] }
}

/** First tagged commit must preserve unrelated persisted entities. A receipt
 * issued before this rule can still apply non-destructive work; removals must
 * be reproposed. Exact retries are handled by the receipt's existing CAS. */
export function preservesUnrelatedTimiEntities(plan: unknown, previous: StoredSyncState, incoming: StoredSyncState): boolean {
  const proof = row(plan), salt = text(proof?.salt)
  const allowance = new Map<string, string | undefined>()
  if (salt) for (const entry of rows(row(proof?.removals)?.entries)) {
    if (typeof entry.from === 'string' && /^[a-f0-9]{64}$/.test(entry.from) &&
      (entry.to === undefined || typeof entry.to === 'string' && /^[a-f0-9]{64}$/.test(entry.to))) allowance.set(entry.from, entry.to as string | undefined)
  }
  const next = new Set(inventory(incoming).map(key => fingerprint(salt, key)))
  for (const key of inventory(previous)) {
    const from = fingerprint(salt, key)
    if (next.has(from)) continue
    if (!allowance.has(from)) return false
    const to = allowance.get(from)
    if (to && !next.has(to)) return false
  }
  return true
}
