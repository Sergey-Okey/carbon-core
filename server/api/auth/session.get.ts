import { clearOAuthSession, readOAuthSession, setOAuthSession } from '../../utils/oauth'
import { getAccountById, getAccountSessionVersion, touchAccountLastLogin } from '../../utils/authStorage'
import { getWorkspaceAccessSnapshot } from '../../utils/subscriptionStorage'
import { matchesSessionVersion } from '../../utils/sessionTokenPolicy'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session) return { user: null, subscription: { active: false, expiresAt: '' } }

  const user = await getAccountById(session.id).catch((error: unknown) => {
    // Only a confirmed missing account ends a session. A transient read failure
    // is retryable; returning user:null would make native delete its valid bearer.
    if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) return null
    throw createError({ statusCode: 503, statusMessage: 'Account session is temporarily unavailable' })
  })
  if (!user) {
    clearOAuthSession(event)
    return { user: null, subscription: { active: false, expiresAt: '' } }
  }

  const subscription = await getWorkspaceAccessSnapshot(user.email)
  await touchAccountLastLogin(user.id).catch(() => undefined)
  

  
  
  const version = await getAccountSessionVersion(user.id).catch(() => {
    throw createError({ statusCode: 503, statusMessage: 'Session verification is temporarily unavailable' })
  })
  if (!matchesSessionVersion(session.sv, version)) {
    clearOAuthSession(event)
    throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
  }
  setOAuthSession(event, user, version)
  return { user, subscription }
})
