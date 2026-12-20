import { requireActorSubscription } from '../../utils/subscriptionEntitlement'
import { createError, getRouterParam, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import {
  normalizeBoardPayload,
  toClientBoardDoc,
  updateSharedBoardLww,
} from '../../utils/boardStorage'
import { publishBoardLive } from '../../utils/boardLive'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Missing board id' })

  await enforceRateLimit(event, `boards:put:${session.id}`, 90, 60_000)
  await requireActorSubscription(session.id)

  let board
  try {
    const body = await readBody(event)
    board = normalizeBoardPayload({ ...(body?.board ?? body), id })
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid board payload' })
  }

  try {
    const result = await updateSharedBoardLww(session.id, board)
    if (!result.ok) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Newer board revision on server',
        data: { board: toClientBoardDoc(result.board) },
      })
    }
    const next = toClientBoardDoc(result.board)
    publishBoardLive(id, {
      type: 'board',
      actorId: session.id,
      board: next,
    })
    return { board: next }
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    const message = error instanceof Error ? error.message : ''
    console.error('[shared-board] update failed', { boardId: id, userId: session.id, message })
    if (message === 'Forbidden') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not update board' })
  }
})
