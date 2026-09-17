import { createError, getQuery } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { searchUsers } from '../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `friends:search:${session.id}`, 30, 60_000)

  const query = getQuery(event).q
  try {
    const users = await searchUsers(session.id, query)
    return { users }
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Search unavailable' })
  }
})
