import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import {
  createSharedBoard,
  normalizeBoardPayload,
  toClientBoardDoc,
} from '../../utils/boardStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `boards:create:${session.id}`, 20, 60_000)
  await requireActorSubscription(session.id)

  let board
  try {
    const body = await readBody(event)
    board = normalizeBoardPayload(body?.board ?? body)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid board payload' })
  }

  try {
    const created = await createSharedBoard(session.id, board)
    return {
      board: toClientBoardDoc(created),
    }
  } catch (error) {
    if (error instanceof Error && error.message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    if (error instanceof Error && error.message === 'Conflict') {
      throw createError({ statusCode: 409, statusMessage: 'Board already exists with newer data' })
    }
    throw createError({
      statusCode: 503,
      statusMessage: 'Could not create shared board',
    })
  }
})
