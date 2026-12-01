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
  const requestedUserId = getQuery(event).userId
  if (session && requestedUserId !== undefined && requestedUserId !== session.id) {
    throw createError({ statusCode: 409, statusMessage: 'Sync session changed' })
  }
  const userId = session?.id || requestedUserId
  if (!isValidUserId(userId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid userId' })
  }
  enforceRateLimit(event, `sync:read:${session?.id || userId}`, 60, 60_000)
  return readSyncState(userId)
})
