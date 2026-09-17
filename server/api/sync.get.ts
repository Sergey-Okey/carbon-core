import { createError, getQuery } from 'h3'
import { isValidUserId } from '../utils/syncPayload'
import { readSyncState } from '../utils/syncStorage'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { readOAuthSession } from '../utils/oauth'
import { enforceRateLimit } from '../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  const userId = session?.id || getQuery(event).userId
  if (!isValidUserId(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid userId' })
  }
  enforceRateLimit(event, `sync:read:${session?.id || userId}`, 60, 60_000)
  return readSyncState(userId)
})
