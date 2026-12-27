import type { BoardDoc } from '~/types/branch.types'

export type BoardLiveCursor = {
  type: 'cursor'
  userId: string
  name: string
  avatar: string
  accentColor?: string
  x: number
  y: number
  at: number
}

export type BoardLiveMessage =
  | BoardLiveCursor
  | { type: 'board'; actorId: string; board: BoardDoc }
  | { type: 'revoked'; userId: string; boardId: string; boardName: string }
  | { type: 'role_changed'; userId: string; boardId: string; role: 'editor' | 'viewer' | 'copy' }
  | { type: 'closed'; boardId: string; boardName: string }

type BoardLiveListener = (message: BoardLiveMessage) => void

const listeners = new Map<string, Set<BoardLiveListener>>()
const cursors = new Map<string, Map<string, BoardLiveCursor>>()
const CURSOR_TTL_MS = 8_000
let lastSweepAt = 0

function sweepIdleCursors() {
  const now = Date.now()
  if (now - lastSweepAt < CURSOR_TTL_MS) return
  lastSweepAt = now
  for (const [boardId, boardCursors] of cursors) {
    for (const [userId, cursor] of boardCursors) {
      if (cursor.at < now - CURSOR_TTL_MS) boardCursors.delete(userId)
    }
    if (!boardCursors.size) cursors.delete(boardId)
  }
}

export function publishBoardLive(boardId: string, message: BoardLiveMessage) {
  if (!boardId) return
  sweepIdleCursors()
  if (message.type === 'revoked') {
    const boardCursors = cursors.get(boardId)
    boardCursors?.delete(message.userId)
    if (!boardCursors?.size) cursors.delete(boardId)
  } else if (message.type === 'closed') {
    cursors.delete(boardId)
  }
  if (message.type === 'cursor') {
    let boardCursors = cursors.get(boardId)
    if (!boardCursors) {
      boardCursors = new Map()
      cursors.set(boardId, boardCursors)
    }
    boardCursors.set(message.userId, message)
  }

  const boardListeners = listeners.get(boardId)
  if (!boardListeners?.size) return
  for (const listener of boardListeners) {
    try {
      listener(message)
    } catch {
      continue
    }
  }
}

export function subscribeBoardLive(boardId: string, listener: BoardLiveListener) {
  let boardListeners = listeners.get(boardId)
  if (!boardListeners) {
    boardListeners = new Set()
    listeners.set(boardId, boardListeners)
  }
  boardListeners.add(listener)
  return () => {
    boardListeners?.delete(listener)
    if (boardListeners && boardListeners.size === 0 && listeners.get(boardId) === boardListeners) listeners.delete(boardId)
  }
}

export function listLiveCursors(boardId: string): BoardLiveCursor[] {
  const boardCursors = cursors.get(boardId)
  if (!boardCursors?.size) return []
  const cutoff = Date.now() - CURSOR_TTL_MS
  const live: BoardLiveCursor[] = []
  for (const [userId, cursor] of boardCursors) {
    if (cursor.at < cutoff) {
      boardCursors.delete(userId)
      continue
    }
    live.push(cursor)
  }
  if (!boardCursors.size) cursors.delete(boardId)
  return live
}
