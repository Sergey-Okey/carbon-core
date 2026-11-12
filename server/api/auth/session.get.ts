import { clearOAuthSession, readOAuthSession, setOAuthSession } from '../../utils/oauth'
import { getAccountById, getAccountSessionVersion, touchAccountLastLogin } from '../../utils/authStorage'
import { getActiveSubscription } from '../../utils/subscriptionStorage'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session) return { user: null, subscription: { active: false, expiresAt: '' } }

  const user = await getAccountById(session.id).catch(() => null)
  if (!user) {
    clearOAuthSession(event)
    return { user: null, subscription: { active: false, expiresAt: '' } }
  }

  const paid = await getActiveSubscription(user.email)
  await touchAccountLastLogin(user.id).catch(() => undefined)
  
  const subscription = { active: true, expiresAt: paid.expiresAt || '' }

  
  
  const version = await getAccountSessionVersion(user.id).catch(() => null)
  if (version !== null) setOAuthSession(event, user, version)
  return { user, subscription }
})
