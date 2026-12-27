import { timiSyncStateKeys as storeKeys } from '../../shared/timiSyncFingerprint.ts'

type StoreKey = (typeof storeKeys)[number]
type StoreState = Record<string, unknown>
export type SyncIntent = 'sync' | 'reset'
export type SyncPayload = { userId: string; intent?: SyncIntent; baseFingerprint?: string; timiRequestId?: string; timiBaseFingerprint?: string } & Partial<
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

  
  
  if (listLength(slice.branches) > 0) return true

  const boards = slice.boards
  if (!Array.isArray(boards)) return false
  return boards.some((board) => isRecord(board) && listLength(board.branches) > 0)
}


export function isEmptySyncState(state: unknown): boolean {
  if (!isRecord(state)) return true
  if (sliceList(state, 'tasks', 'tasks') > 0) return false
  if (sliceList(state, 'tasks', 'calendarEvents') > 0) return false
  if (sliceList(state, 'calendarEvents', 'events') > 0) return false
  if (sliceList(state, 'tags', 'tags') > 0) return false
  return !boardsHaveBranches(state)
}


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
  if (value.baseFingerprint !== undefined) {
    if (typeof value.baseFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.baseFingerprint) || value.timiRequestId !== undefined) throw new TypeError('Invalid sync baseline')
    payload.baseFingerprint = value.baseFingerprint
  }
  if (value.timiRequestId !== undefined) {
    if (typeof value.timiRequestId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(value.timiRequestId) || payload.intent === 'reset') throw new TypeError('Invalid Timi sync request')
    if (typeof value.timiBaseFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(value.timiBaseFingerprint)) throw new TypeError('Invalid Timi sync fingerprint')
    payload.timiRequestId = value.timiRequestId
    payload.timiBaseFingerprint = value.timiBaseFingerprint
  }
  else if (value.timiBaseFingerprint !== undefined) throw new TypeError('Missing Timi sync request')
  storeKeys.forEach((key) => {
    const state = value[key]
    if (state !== undefined) {
      if (!isRecord(state)) throw new TypeError(`Invalid ${key} state`)
      payload[key] = state
    }
  })

  return payload
}
