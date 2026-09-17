import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { listBoardPresence, touchBoardPresence } from '../../../utils/collabStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  await enforceRateLimit(event, `boards:presence:${session.id}`, 120, 60_000)

  try {
    const presence = await touchBoardPresence(
      session.id,
      id,
      session.name || 'Участник',
      session.avatar || ''
    )
    return { presence }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      // Fallback read-only list if touch failed oddly — still forbid strangers.
      try {
        return { presence: await listBoardPresence(session.id, id) }
      } catch {
        throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
      }
    }
    throw createError({ statusCode: 503, statusMessage: 'Presence unavailable' })
  }
})
