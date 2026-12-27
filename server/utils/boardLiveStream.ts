import type { BoardLiveMessage } from './boardLive.ts'
import type { BoardDoc } from '../../types/branch.types.ts'

/**
 * A connection owns its subscription and is terminated before any later
 * delivery after revocation. Board snapshots are always read for the recipient,
 * never taken verbatim from an author's event (which can carry owner metadata).
 */
export function createBoardLiveStream(
  userId: string,
  opts: {
    readBoard: () => Promise<BoardDoc | null>
    write: (event: string, data: unknown) => void
    close: () => void
  },
) {
  let closed = false
  let pending = false
  let checking = false

  function close() {
    if (closed) return
    closed = true
    opts.close()
  }

  async function checkBoard(notify = false) {
    if (closed) return
    if (checking) {
      // Coalesce graph notifications, not a potentially unbounded event queue.
      pending ||= notify
      return
    }
    checking = true
    try {
      let sendBoard = notify
      do {
        pending = false
        const board = await opts.readBoard()
        if (closed) return
        if (!board) {
          close()
          return
        }
        if (sendBoard) opts.write('board', { board })
        sendBoard = pending
      } while (sendBoard && !closed)
    } catch {
      // Fail closed on DB/session failure; a new request can reconnect.
      close()
    } finally {
      checking = false
    }
  }

  function onMessage(message: BoardLiveMessage) {
    if (closed) return
    if (message.type === 'revoked') {
      if (message.userId !== userId) return
      try { opts.write('revoked', message) } finally { close() }
      return
    }
    if (message.type === 'closed') {
      try { opts.write('closed', message) } finally { close() }
      return
    }
    if (message.type === 'role_changed') {
      if (message.userId !== userId) return
      opts.write('role_changed', message)
      void checkBoard(true)
      return
    }
    if (message.type === 'board') {
      // Another tab of the same account must receive updates too.
      void checkBoard(true)
      return
    }
    if (message.userId !== userId) opts.write('cursor', message)
  }

  return { onMessage, checkBoard, close, isClosed: () => closed }
}
