import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../../utils/boardAuth'
import { removeBoardMember } from '../../../../utils/collabStorage'
import { isValidUserIdParam } from '../../../../utils/friendStorage'
import { publishBoardLive } from '../../../../utils/boardLive'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  const userId = getRouterParam(event, 'userId') || ''
  if (!isValidUserIdParam(id) || !isValidUserIdParam(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
  }

  await enforceRateLimit(event, `boards:member-remove:${session.id}`, 40, 60_000)

  try {
    const result = await removeBoardMember(session.id, id, userId)
    publishBoardLive(id, {
      type: 'revoked',
      userId,
      boardId: id,
      boardName: result.board.name || 'Доска',
    })
    return { ok: true, userId }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden' || message === 'Self') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Member not found' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not update access' })
  }
})
