import { createError, getQuery, setResponseHeader } from 'h3'
import { isValidUserId } from '../utils/syncPayload'
import { workspaceFingerprint } from '../utils/timiSyncGuard'
import { readSyncState, readSyncStateStrict } from '../utils/syncStorage'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { isDatabaseConfigured } from '../utils/database'
import { readOAuthSession } from '../utils/oauth'
import { enforceRateLimit } from '../utils/rateLimit'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const session = readOAuthSession(event)
  if (isDatabaseConfigured() && !isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Cloud account security is not configured' })
  }
  if (isDatabaseConfigured() && !session) {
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
  const versioned = getQuery(event).protocol === '2'
  // Legacy native clients need the same outage distinction. Returning {}
  // for a failed configured database can look like a real empty workspace.
  if (versioned || isDatabaseConfigured()) {
    try {
      const state = await readSyncStateStrict(userId)
      return versioned ? { state, baseFingerprint: workspaceFingerprint(state) } : state
    } catch {
      throw createError({ statusCode: 503, statusMessage: 'Sync storage unavailable' })
    }
  }
  return readSyncState(userId)
})
