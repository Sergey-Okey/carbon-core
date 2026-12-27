import { canonicalTimiJson } from './timiSyncFingerprint.ts'

/** Content-only signature: server time/revision and viewer metadata are not user edits. */
export function sharedBoardContentFingerprint(board: {
  id: string
  name: string
  icon: string
  markerColor?: string
  branches: unknown[]
  edges: unknown[]
  tasks?: unknown[]
}): string {
  return canonicalTimiJson({
    id: board.id,
    name: board.name,
    icon: board.icon,
    markerColor: board.markerColor || '#d6d6d6',
    branches: board.branches,
    edges: board.edges,
    // Membership markers are local bookkeeping, not a graph content change.
    tasks: (board.tasks || []).map(task => {
      if (!task || typeof task !== 'object' || Array.isArray(task)) return task
      const { sharedBoardIds: _sharedBoardIds, ...content } = task as Record<string, unknown>
      return content
    }),
  })
}

export function isStaleSharedBoardRevision(local: number | undefined, remote: number | undefined) {
  return Number.isSafeInteger(local) && Number.isSafeInteger(remote) && remote! < local!
}

export function sharedBoardDraftKey(ownerId: string, boardId: string, contextId?: string) {
  const base = 'cof-shared-draft:' + encodeURIComponent(ownerId) + ':' + encodeURIComponent(boardId)
  return contextId ? base + ':tab:' + encodeURIComponent(contextId) : base
}

/** The plain key is from the old single-draft journal; tab recovery keys
 * carry an additional suffix and must never be treated as replay markers. */
export function isSharedBoardDraftKey(key: string, ownerId: string, boardId: string) {
  const base = sharedBoardDraftKey(ownerId, boardId)
  if (key === base) return true
  const prefix = base + ':tab:'
  return key.startsWith(prefix) && /^[^:]+$/.test(key.slice(prefix.length))
}

/** A push cannot be rebased by changing only its revision. */
export function sharedBoardWriteConflict(status: number) {
  return status === 409
}

export const sharedBoardSyncTiming = {
  // 120 GETs/min and 30 SSE opens/min are the server's per-user limits.
  // Leave headroom for two tabs and periodic list reconciliation.
  livePoll: 5_000,
  fallbackPoll: 2_500,
  listPoll: 8_000,
  cursorSend: 100,
  pushDebounce: 250,
  reconnect: 5_000,
} as const

/** A revoked/orphan imported task must not be reuploaded as a personal task.
 * An explicit link on a remaining personal board is independent evidence
 * that the task is still used personally; leave those records intact.
 */
export function shouldPersistPersonalTask(
  task: unknown,
  sharedTaskIds: ReadonlySet<string>,
  personalTaskIds: ReadonlySet<string>,
): boolean {
  if (!task || typeof task !== 'object') return false
  const candidate = task as { id?: unknown; sharedBoardIds?: unknown }
  const id = typeof candidate.id === 'string' ? candidate.id : ''
  if (sharedTaskIds.has(id)) return false
  return personalTaskIds.has(id) || !Array.isArray(candidate.sharedBoardIds) || candidate.sharedBoardIds.length === 0
}
