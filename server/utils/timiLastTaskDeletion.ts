import { createHash } from 'node:crypto'
import { canonicalTimiJson } from '../../shared/timiSyncFingerprint'
import type { StoredSyncState } from './syncStorage'

type Row = Record<string, unknown>
const record = (value: unknown): Row | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Row : null
const equal = (left: unknown, right: unknown) => canonicalTimiJson(left) === canonicalTimiJson(right)
const DELETE_CLOCK_TOLERANCE_MS = 5 * 60_000
const DELETION_FIELDS = ['deletedAt', 'deletedBoardLinks', 'deletedBoardId'] as const

/** Narrow exception to the empty-overwrite guard. The server-issued marker is
 * minted only after consuming an explicit typed confirmation, and the salted
 * receipt identifies the exact original standalone task. No other workspace
 * data (including old trash, graphs, history or metadata) may change. */
export function isConfirmedLastTaskDeletion(plan: unknown, previous: StoredSyncState, incoming: StoredSyncState, confirmedAt: number, now = Date.now()): boolean {
  if (!Number.isFinite(confirmedAt) || confirmedAt <= 0 || confirmedAt > now + DELETE_CLOCK_TOLERANCE_MS) return false
  const proof = record(plan)
  if (proof?.confirmedSingleTaskDeletion !== true || typeof proof.salt !== 'string' ||
      !Array.isArray(proof.checks) || proof.checks.length !== 1) return false
  const criterion = record(proof.checks[0])
  if (criterion?.entity !== 'task' || criterion.operation !== 'delete' || criterion.board !== undefined ||
      criterion.parent !== undefined || typeof criterion.target !== 'string' || !/^[a-f0-9]{64}$/.test(criterion.target) ||
      !equal(criterion.fields, {})) return false

  const priorTasks = record(previous.tasks)
  const nextTasks = record(incoming.tasks)
  if (!priorTasks || !nextTasks || !Array.isArray(priorTasks.tasks) || priorTasks.tasks.length !== 1 ||
      !Array.isArray(nextTasks.tasks) || nextTasks.tasks.length !== 0 || !Array.isArray(nextTasks.deletedTasks)) return false
  const task = record(priorTasks.tasks[0])
  if (!task || typeof task.id !== 'string' || !task.id || typeof task.type !== 'string' ||
      !/^TASK_(DAY|WEEK|MONTH|YEAR)$/.test(task.type) || DELETION_FIELDS.some(field => Object.hasOwn(task, field)) ||
      (task.sharedBoardIds !== undefined && (!Array.isArray(task.sharedBoardIds) || task.sharedBoardIds.length !== 0))) return false
  const target = createHash('sha256').update(proof.salt + '\0' + JSON.stringify(task.id)).digest('hex')
  if (target !== criterion.target) return false

  // The actual web/native stores prepend the original record into the trash.
  // Preserve all existing trash entries in order; an absent old slice is empty.
  if (priorTasks.deletedTasks !== undefined && !Array.isArray(priorTasks.deletedTasks)) return false
  const trash = (priorTasks.deletedTasks ?? []) as unknown[]
  if (trash.some(item => record(item)?.id === task.id || record(record(item)?.task)?.id === task.id)) return false
  if (nextTasks.deletedTasks.length !== trash.length + 1 || !equal(nextTasks.deletedTasks.slice(1), trash)) return false
  // Anchor the lower bound to the server receipt's creation, not the POST
  // arrival: the immutable first attempt may have waited offline for hours.
  // The pending receipt's existing expiry is independently checked by CAS.
  const tombstone = record(nextTasks.deletedTasks[0])
  if (!tombstone || typeof tombstone.deletedAt !== 'number' || !Number.isSafeInteger(tombstone.deletedAt) ||
      tombstone.deletedAt <= 0 || tombstone.deletedAt < confirmedAt - DELETE_CLOCK_TOLERANCE_MS ||
      tombstone.deletedAt > now + DELETE_CLOCK_TOLERANCE_MS) return false
  // No explicit board links are permitted in this last-standalone-task path.
  if (tombstone.deletedBoardLinks !== undefined && (!Array.isArray(tombstone.deletedBoardLinks) || tombstone.deletedBoardLinks.length !== 0)) return false
  if (tombstone.deletedBoardId !== undefined) {
    const branches = record(previous.branches)
    const boards = Array.isArray(branches?.boards) ? branches.boards : []
    const board = boards.map(record).find(item => item?.id === branches?.activeBoardId)
    if (!Array.isArray(tombstone.deletedBoardLinks) || typeof tombstone.deletedBoardId !== 'string' ||
        tombstone.deletedBoardId !== branches?.activeBoardId || !board || board.shared === true || board.inviteCode ||
        board.role === 'viewer' || board.role === 'copy') return false
  }
  const original = Object.fromEntries(Object.entries(tombstone).filter(([field]) => !DELETION_FIELDS.some(allowed => allowed === field)))
  if (!equal(original, task)) return false

  // Compare the entire expected JSON, not only task counts/fingerprints. This
  // also rejects client-side pruning of other trash until separately synced.
  return equal(incoming, { ...previous, tasks: { ...priorTasks, tasks: [], deletedTasks: nextTasks.deletedTasks } })
}
