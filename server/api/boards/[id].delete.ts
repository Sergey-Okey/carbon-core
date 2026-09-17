import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { leaveOrDeleteSharedBoard } from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:delete:${session.id}`, 30, 60_000)

  try {
    return await leaveOrDeleteSharedBoard(session.id, id)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not remove board' })
  }
})
