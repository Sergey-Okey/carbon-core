import { createError, getRouterParam, readBody } from 'h3'
import { enforceRateLimit } from '../../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../../utils/boardAuth'
import { inviteFriendToBoard } from '../../../utils/collabStorage'
import { toClientBoardDoc } from '../../../utils/boardStorage'
import { isValidUserIdParam } from '../../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  const id = getRouterParam(event, 'id') || ''
  await enforceRateLimit(event, `boards:invite-friend:${session.id}`, 30, 60_000)

  const body = await readBody(event)
  const friendUserId = body?.userId
  if (!isValidUserIdParam(id) || !isValidUserIdParam(friendUserId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
  }

  try {
    const board = await inviteFriendToBoard(session.id, id, friendUserId)
    if (!board) throw new Error('Forbidden')
    return { board: toClientBoardDoc(board) }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Forbidden' || message === 'Not friends') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'User not found' })
    }
    if (message === 'Self' || message.startsWith('Invalid')) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid request' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not invite friend' })
  }
})
