import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { acceptBoardInvite, toClientBoardDoc } from '../../../utils/boardStorage'
import { isValidUserIdParam } from '../../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!isValidUserIdParam(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid board id' })
  }
  await enforceRateLimit(event, `boards:invite-accept:${session.id}`, 30, 60_000)
  try {
    const board = await acceptBoardInvite(session.id, id)
    return { board: toClientBoardDoc(board) }
  } catch (error) {
    if (error instanceof Error && error.message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Invite not found' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not accept board invite' })
  }
})
