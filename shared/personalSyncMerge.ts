import { canonicalTimiJson, timiSyncFingerprintInput } from './timiSyncFingerprint.ts'
import { equivalentLegacyWorkspace } from './personalSyncPolicy.ts'

type Workspace = Record<string, unknown>
const businessKeys = ['user', 'tasks', 'calendarEvents', 'branches', 'rewards', 'tags'] as const
const textFields = ['title', 'description'] as const
const record = (value: unknown): value is Workspace => value !== null && typeof value === 'object' && !Array.isArray(value)
const same = (a: unknown, b: unknown): boolean => a === undefined || b === undefined ? a === b : canonicalTimiJson(a) === canonicalTimiJson(b)
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
function business(workspace: Workspace): Workspace {
  return Object.fromEntries(businessKeys.filter(key => workspace[key] !== undefined).map(key => [key, workspace[key]]))
}

// The active board graph is a duplicated projection of the boards array.
// Only disregard selection when this projection is demonstrably consistent.
function businessComparison(workspace: Workspace): Workspace {
  const result = business(workspace)
  const branch = result.branches
  if (!record(branch) || !Array.isArray(branch.boards) || typeof branch.activeBoardId !== 'string') return result
  const matching = branch.boards.filter(board => record(board) && board.id === branch.activeBoardId)
  const active = matching[0]
  if (matching.length !== 1 || !record(active) || !Array.isArray(active.branches) || !Array.isArray(active.edges) ||
      !same(active.branches, branch.branches) || !same(active.edges, branch.edges) ||
      (branch.lastTouchedBranchId !== undefined && typeof branch.lastTouchedBranchId !== 'string')) return result
  const { activeBoardId: _active, branches: _nodes, edges: _edges, lastTouchedBranchId: _touched, ...rest } = branch
  result.branches = rest
  return result
}
function equivalentBusiness(a: Workspace, b: Workspace): boolean {
  return equivalentLegacyWorkspace(businessComparison(a), businessComparison(b))
}


// Merge independent preferences. Simultaneous changes to a setting remain a
// conflict; navigation/display state is not business data and follows cloud.
function mergePreferences(base: unknown, local: unknown, remote: unknown, viewOnly: boolean): Workspace | undefined {
  if (!record(base) || !record(local) || !record(remote)) return undefined
  const result: Workspace = {}
  for (const key of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined
    const l = local[key], r = remote[key], b = base[key]
    if (same(l, b) || same(l, r)) { if (r !== undefined) result[key] = r }
    else if (same(r, b)) { if (l !== undefined) result[key] = l }
    else if (viewOnly || key === 'lastBackupDate') { if (r !== undefined) result[key] = r }
    else return undefined
  }
  return result
}

function withoutText(task: Workspace): Workspace {
  const { title: _title, description: _description, updatedAt: _updatedAt, ...rest } = task
  return rest
}

function taskMap(value: unknown): Map<string, Workspace> | undefined {
  if (!Array.isArray(value)) return undefined
  const result = new Map<string, Workspace>()
  for (const item of value) {
    if (!record(item) || typeof item.id !== 'string' || !item.id || result.has(item.id)) return undefined
    result.set(item.id, item)
  }
  return result
}

function taskWasRemoved(workspace: Workspace, id: string): boolean {
  const state = workspace.tasks
  return record(state) && (
    Array.isArray(state.purgedTaskIds) && state.purgedTaskIds.includes(id) ||
    Array.isArray(state.deletedTasks) && state.deletedTasks.some(task => record(task) && task.id === id)
  )
}
function boardReferences(workspace: Workspace, id: string): boolean {
  const slice = workspace.branches
  if (!record(slice) || !Array.isArray(slice.boards)) return false
  return slice.boards.some(board => record(board) && (
    Array.isArray(board.tasks) && board.tasks.some(item => record(item) && item.id === id) ||
    Array.isArray(board.branches) && board.branches.some(branch => record(branch) && (
      [branch.taskIds, branch.directTaskIds].some(ids => Array.isArray(ids) && ids.includes(id)) ||
      Array.isArray(branch.milestones) && branch.milestones.some(m => record(m) && [m.taskIds, m.sourceTaskIds].some(ids => Array.isArray(ids) && ids.includes(id)))
    ))
  ))
}
function sharedTask(workspace: Workspace, task: Workspace, id: string): boolean {
  if (task.sharedBoardIds !== undefined && (!Array.isArray(task.sharedBoardIds) || task.sharedBoardIds.length)) return true
  const branches = workspace.branches
  if (!record(branches) || !Array.isArray(branches.boards)) return false
  return branches.boards.some(board => record(board) && board.shared === true && (
    Array.isArray(board.tasks) && board.tasks.some(item => record(item) && item.id === id) ||
    Array.isArray(board.branches) && board.branches.some(branch => record(branch) && (
      [branch.taskIds, branch.directTaskIds].some(ids => Array.isArray(ids) && ids.includes(id)) ||
      Array.isArray(branch.milestones) && branch.milestones.some(m => record(m) && [m.taskIds, m.sourceTaskIds].some(ids => Array.isArray(ids) && ids.includes(id)))
    ))
  ))
}

// Only proven text changes on existing non-shared tasks or unlinked new tasks
// can be rebased over unrelated business changes. Completion, deletes, graph links and resets
// are intentionally atomic: they have cross-store invariants.
function rebaseTaskEdits(base: Workspace, local: Workspace, remote: Workspace): Workspace | undefined {
  for (const key of businessKeys) {
    if (key !== 'tasks' && !equivalentBusiness({ [key]: base[key] }, { [key]: local[key] })) return undefined
  }
  const b = base.tasks, l = local.tasks, r = remote.tasks
  if (!record(b) || !record(l) || !record(r)) return undefined
  const { tasks: baseTasks, ...baseRest } = b
  const { tasks: localTasks, ...localRest } = l
  if (!same(baseRest, localRest)) return undefined
  const baseMap = taskMap(baseTasks), localMap = taskMap(localTasks), remoteMap = taskMap(r.tasks)
  if (!baseMap || !localMap || !remoteMap || !same([...baseMap.keys()], [...localMap.keys()].filter(id => baseMap.has(id)))) return undefined
  const changed = new Map<string, Workspace>()
  for (const [id, original] of baseMap) {
    const edited = localMap.get(id)!
    if (same(edited, original)) continue
    const current = remoteMap.get(id)
    if (!current || taskWasRemoved(remote, id) || !same(withoutText(original), withoutText(edited)) || !same(withoutText(original), withoutText(current))) return undefined
    if ([base, local, remote].some((workspace, i) => sharedTask(workspace, [original, edited, current][i]!, id))) return undefined
    const next = { ...current }
    for (const field of textFields) {
      if (same(edited[field], original[field])) continue
      if (typeof edited[field] !== 'string' && !(field === 'description' && edited[field] === undefined)) return undefined
      if (!same(current[field], original[field]) && !same(current[field], edited[field])) return undefined
      if (edited[field] === undefined) delete next[field]
      else next[field] = edited[field]
    }
    const timestamps = [edited.updatedAt, current.updatedAt].filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    if (timestamps.length) next.updatedAt = Math.max(...timestamps)
    changed.set(id, next)
  }
  const added: Workspace[] = []
  for (const [id, task] of localMap) {
    if (baseMap.has(id)) continue
    // A standalone new task has no dependency on another store. Any tagged,
    // completed, shared or reward-linked task keeps its atomic write path.
    if (!['HABIT', 'TASK_DAY', 'TASK_WEEK', 'TASK_MONTH', 'TASK_YEAR'].includes(String(task.type)) ||
        typeof task.title !== 'string' || task.done !== false || !Array.isArray(task.tagIds) || task.tagIds.length ||
        (task.tags !== undefined && (!Array.isArray(task.tags) || task.tags.length)) ||
        task.purchaseRewardId !== undefined || task.completedAt !== undefined || task.lastCompletedAt !== undefined ||
        task.archivedAt !== undefined || [base, local, remote].some(workspace => taskWasRemoved(workspace, id) || boardReferences(workspace, id)) || sharedTask(local, task, id)) return undefined
    const existing = remoteMap.get(id)
    if (existing) { if (!same(existing, task)) return undefined }
    else added.push(task)
  }
  if (!changed.size && !added.length) return undefined
  return { ...remote, tasks: { ...r, tasks: [...(r.tasks as Workspace[]).map(task => changed.get(task.id as string) ?? task), ...added] } }
}

/** Inputs are complete JSON snapshots with a verified common ancestor.
 * Never infer an ancestor from timestamps or current localStorage. */
export function mergePersonalWorkspace(base: Workspace, local: Workspace, remote: Workspace): Workspace | undefined {
  const l = business(local), r = business(remote)
  let merged: Workspace
  if (equivalentBusiness(base, local) || equivalentBusiness(local, remote)) merged = { ...r }
  else if (equivalentBusiness(base, remote)) merged = { ...l }
  else {
    const result = rebaseTaskEdits(base, local, remote)
    if (!result) return undefined
    merged = business(result)
  }
  for (const key of ['settings', 'ui'] as const) {
    const bv = base[key], lv = local[key], rv = remote[key]
    let value: unknown
    if (same(lv, bv) || same(lv, rv)) value = rv
    else if (same(rv, bv)) value = lv
    else {
      value = mergePreferences(bv, lv, rv, key === 'ui')
      if (!value) return undefined
    }
    if (value !== undefined) merged[key] = value
  }
  return clone(merged)
}

export function samePersonalWorkspace(a: Workspace, b: Workspace): boolean {
  return timiSyncFingerprintInput(a) === timiSyncFingerprintInput(b)
}
