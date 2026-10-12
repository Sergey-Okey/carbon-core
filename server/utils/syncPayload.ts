const storeKeys = [
  'user',
  'tasks',
  'branches',
  'rewards',
  'tags',
  'ui',
  'settings',
] as const

type StoreKey = (typeof storeKeys)[number]
type StoreState = Record<string, unknown>
export type SyncIntent = 'sync' | 'reset'
export type SyncPayload = { userId: string; intent?: SyncIntent } & Partial<
  Record<StoreKey, StoreState>
>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function listLength(value: unknown): number {
  return Array.isArray(value) ? value.length : 0
}

function sliceList(state: Record<string, unknown>, key: StoreKey, listKey: string): number {
  const slice = state[key]
  if (!isRecord(slice)) return 0
  return listLength(slice[listKey])
}

function boardsHaveBranches(state: Record<string, unknown>): boolean {
  const slice = state.branches
  if (!isRecord(slice)) return false

  // Top-level branches mirror the open board, and older payloads carried them
  // without boards at all — either list means the workspace holds a board.
  if (listLength(slice.branches) > 0) return true

  const boards = slice.boards
  if (!Array.isArray(boards)) return false
  return boards.some((board) => isRecord(board) && listLength(board.branches) > 0)
}

/**
 * A workspace is empty when it holds no tasks, no branches on any board and no tags.
 * Pure: no DB, no globals — the write path uses it to refuse wiping cloud data.
 */
export function isEmptySyncState(state: unknown): boolean {
  if (!isRecord(state)) return true
  if (sliceList(state, 'tasks', 'tasks') > 0) return false
  if (sliceList(state, 'tags', 'tags') > 0) return false
  return !boardsHaveBranches(state)
}

/** Anything but an explicit 'reset' counts as a plain sync. */
export function parseSyncIntent(value: unknown): SyncIntent {
  return value === 'reset' ? 'reset' : 'sync'
}

export function isValidUserId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 8 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9_.:-]+$/.test(value)
  )
}

export function parseSyncPayload(value: unknown): SyncPayload {
  if (!isRecord(value) || !isValidUserId(value.userId)) {
    throw new TypeError('Invalid sync payload')
  }

  const payload: SyncPayload = { userId: value.userId }
  if (typeof value.intent === 'string') payload.intent = parseSyncIntent(value.intent)
  storeKeys.forEach((key) => {
    const state = value[key]
    if (state !== undefined) {
      if (!isRecord(state)) throw new TypeError(`Invalid ${key} state`)
      payload[key] = state
    }
  })

  return payload
}
