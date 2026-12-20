import { requireAuthSession } from '../../utils/boardAuth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'
import { isHostedCheckoutAvailable } from '../../utils/subscriptionStorage'
import { isNewSubscriptionOfferAvailable, SUBSCRIPTION_RENEWAL_PRICE } from '../../../shared/subscriptionOffer'

export default defineEventHandler(async (event) => {
  const session = requireAuthSession(event)
  await enforceRateLimit(event, `subscription-status:${session.id}`, 30, 15 * 60 * 1000)
  const entitlement = await getActorSubscription(session.id)
  // Closing the new offer must not disable verified callbacks for existing subscriptions.
  const checkoutAvailable = !entitlement.active &&
    isNewSubscriptionOfferAvailable(Date.now(), SUBSCRIPTION_RENEWAL_PRICE) && isHostedCheckoutAvailable()
  return { ...entitlement, checkoutAvailable }
})
