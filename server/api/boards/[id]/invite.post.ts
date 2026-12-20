import { requireActorSubscription } from '../../../utils/subscriptionEntitlement'
import { createError, getRouterParam } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { regenerateInviteCode, toClientBoardDoc } from '../../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:invite:${session.id}`, 20, 60_000)
  await requireActorSubscription(session.id)

  try {
    const board = await regenerateInviteCode(session.id, id)
    return { board: toClientBoardDoc(board) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not rotate invite' })
  }
})
