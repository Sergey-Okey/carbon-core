import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { joinSharedBoardByCode, toClientBoardDoc } from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `boards:join:${session.id}`, 20, 60_000)
  await requireActorSubscription(session.id)

  const body = await readBody(event)
  const code = typeof body?.code === 'string' ? body.code : ''

  try {
    const board = await joinSharedBoardByCode(session.id, code)
    return { board: toClientBoardDoc(board) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'Invite code not found' })
    }
    if (message.startsWith('Invalid')) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid invite code' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not join board' })
  }
})
