import { requireAuthSession } from '../../utils/boardAuth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  await enforceRateLimit(event, `subscription-status:${session.id}`, 30, 15 * 60 * 1000)
  return getActorSubscription(session.id)
})
