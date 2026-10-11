import { createError } from 'h3'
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
