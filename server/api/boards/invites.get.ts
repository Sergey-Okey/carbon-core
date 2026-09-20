import { createError } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { listPendingBoardInvitesForUser } from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `boards:invites:${session.id}`, 60, 60_000)
  try {
    return { invites: await listPendingBoardInvitesForUser(session.id) }
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Could not list board invites' })
  }
})
