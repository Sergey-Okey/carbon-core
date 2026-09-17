import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { isValidUserIdParam, requestFriendship } from '../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireBoardDatabase()
  await enforceRateLimit(event, `friends:request:${session.id}`, 20, 60_000)

  const body = await readBody(event)
  const userId = body?.userId
  if (!isValidUserIdParam(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid user id' })
  }

  try {
    const friendship = await requestFriendship(session.id, userId)
    return { friendship }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message === 'Self') {
      throw createError({ statusCode: 400, statusMessage: 'Cannot friend yourself' })
    }
    if (message === 'Not found') {
      throw createError({ statusCode: 404, statusMessage: 'User not found' })
    }
    if (message === 'Already friends' || message === 'Pending') {
      throw createError({ statusCode: 409, statusMessage: message })
    }
    if (message === 'Blocked') {
      throw createError({ statusCode: 403, statusMessage: 'Forbidden' })
    }
    throw createError({ statusCode: 503, statusMessage: 'Could not send request' })
  }
})
