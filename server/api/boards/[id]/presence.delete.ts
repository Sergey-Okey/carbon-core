import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { leaveBoardPresence } from '../../../utils/collabStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:presence-leave:${session.id}`, 60, 60_000)

  try {
    await leaveBoardPresence(session.id, id)
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not leave presence' })
  }
})
