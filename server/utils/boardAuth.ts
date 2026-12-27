import { createError, getHeader, getQuery } from 'h3'
import { isExpectedSharedAccountId, isSharedBoardApiPath, isSharedBoardLivePath, SHARED_ACCOUNT_MISMATCH, SHARED_EXPECTED_ACCOUNT_HEADER, SHARED_EXPECTED_ACCOUNT_QUERY } from '../../shared/sharedAccountBinding'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { isDatabaseConfigured } from '../utils/database'
import { LOCAL_MODE_MESSAGE, isLocalRuntime } from '../utils/runtimeMode'
import { readOAuthSession, type OAuthProfile } from '../utils/oauth'

export function requireAuthSession(event: Parameters<typeof readOAuthSession>[0]): OAuthProfile {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  // Legacy/native requests may omit the consistency binding. A web tab
  // presenting one must use the exact signed account, not whichever cookie
  // happens to be current after another tab has signed in.
  if (isSharedBoardApiPath(event.path)) {
    const header = getHeader(event, SHARED_EXPECTED_ACCOUNT_HEADER)
    const rawHeaders = event.node.req.rawHeaders || []
    const headerCount = rawHeaders.filter((value, index) =>
      index % 2 === 0 && value.toLowerCase() === SHARED_EXPECTED_ACCOUNT_HEADER).length
    const hasHeader = header !== undefined || headerCount > 0
    const query = getQuery(event)
    const hasQuery = Object.prototype.hasOwnProperty.call(query, SHARED_EXPECTED_ACCOUNT_QUERY)
    const queryOwner = query[SHARED_EXPECTED_ACCOUNT_QUERY]
    if (headerCount > 1 || hasHeader && !isExpectedSharedAccountId(header) ||
        hasQuery && (event.method !== 'GET' || !isSharedBoardLivePath(event.path) || !isExpectedSharedAccountId(queryOwner)) ||
        hasHeader && hasQuery && header !== queryOwner) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid shared account binding' })
    }
    const expected = hasHeader ? header : hasQuery ? queryOwner : undefined
    if (expected !== undefined && expected !== session.id) {
      throw createError({ statusCode: 409, statusMessage: 'Shared account changed', data: { reason: SHARED_ACCOUNT_MISMATCH } })
    }
  }
  return session
}

export function requireBoardDatabase() {
  if (isLocalRuntime()) {
    throw createError({ statusCode: 503, statusMessage: LOCAL_MODE_MESSAGE })
  }
  if (!isDatabaseConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Database unavailable for shared boards',
    })
  }
}
