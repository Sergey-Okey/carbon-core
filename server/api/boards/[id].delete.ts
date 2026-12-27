import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { getSharedBoardForUser, leaveOrDeleteSharedBoard } from '../../utils/boardStorage'
import { publishBoardLive } from '../../utils/boardLive'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:delete:${session.id}`, 30, 60_000)

  try {
    const current = await getSharedBoardForUser(id, session.id)
    const result = await leaveOrDeleteSharedBoard(session.id, id)
    if (current && result.deleted) {
      publishBoardLive(id, {
        type: 'closed',
        boardId: id,
        boardName: current.name || 'Доска',
      })
    }
    if (current && !result.deleted) {
      // All of this member's open tabs must stop receiving board events.
      publishBoardLive(id, {
        type: 'revoked',
        userId: session.id,
        boardId: id,
        boardName: current.name || 'Доска',
      })
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not remove board' })
  }
})
