import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { createError } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireAuthSession, requireBoardDatabase } from '../../utils/boardAuth'
import { listFriendships } from '../../utils/friendStorage'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  requireOptionalAccountBinding(event, session.id)
  requireBoardDatabase()
  await enforceRateLimit(event, `friends:list:${session.id}`, 60, 60_000)

  try {
    const friendships = await listFriendships(session.id)
    return {
      friends: friendships.filter((item) => item.status === 'accepted'),
      pending: friendships.filter((item) => item.status === 'pending'),
    }
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Friends unavailable' })
  }
})
