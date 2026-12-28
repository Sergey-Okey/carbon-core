import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { defineEventHandler, setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readOAuthSession } from '../../utils/oauth'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'
import { readTimiDemoQuota } from '../../utils/timiDemoQuota'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  enforceRateLimit(event, 'ai-demo-quota', 60, 60_000)
  if (session && (await getActorSubscription(session.id)).active) return { limit: 3, remaining: null, resetAt: 0 }
  return readTimiDemoQuota(event, session?.id)
})
