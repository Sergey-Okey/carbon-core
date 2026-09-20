import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { declineBoardInvite } from '../../../utils/boardStorage'
import { isValidUserIdParam } from '../../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!isValidUserIdParam(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid board id' })
  }
  await enforceRateLimit(event, `boards:invite-decline:${session.id}`, 30, 60_000)
  try {
    await declineBoardInvite(session.id, id)
    return { ok: true }
  } catch (error) {
    if (error instanceof Error && error.message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Invite not found' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not decline board invite' })
  }
})
