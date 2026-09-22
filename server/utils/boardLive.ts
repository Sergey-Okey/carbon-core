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

export function publishBoardLive(boardId: string, message: BoardLiveMessage) {
  if (!boardId) return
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
      // A closed SSE client must not break the rest of the room.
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
    if (boardListeners && boardListeners.size === 0) listeners.delete(boardId)
  }
}

export function listLiveCursors(boardId: string): BoardLiveCursor[] {
  const boardCursors = cursors.get(boardId)
  if (!boardCursors?.size) return []
  const cutoff = Date.now() - 8_000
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
