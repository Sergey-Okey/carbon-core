import { createError } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { listSharedBoardsForUser } from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `boards:list:${session.id}`, 60, 60_000)
  return {
    boards: await listSharedBoardsForUser(session.id),
  }
})
