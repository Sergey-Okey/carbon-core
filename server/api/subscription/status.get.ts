import { setResponseHeader } from 'h3'
import { requireAuthSession } from '../../utils/boardAuth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getActorSubscription } from '../../utils/subscriptionEntitlement'
import { checkHostedCheckoutReadiness } from '../../utils/subscriptionStorage'
import { isNewSubscriptionOfferAvailable, SUBSCRIPTION_RENEWAL_PRICE } from '../../../shared/subscriptionOffer'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = requireAuthSession(event)
  await enforceRateLimit(event, `subscription-status:${session.id}`, 30, 15 * 60 * 1000)
  const entitlement = await getActorSubscription(session.id)
  // Closing the new offer must not disable verified callbacks for existing subscriptions.
  const checkout = !entitlement.active && isNewSubscriptionOfferAvailable(Date.now(), SUBSCRIPTION_RENEWAL_PRICE)
    ? await checkHostedCheckoutReadiness(session.id)
    : { available: false, requiresVerifiedEmail: false, checkoutUrl: '' }
  return { ...entitlement, accountId: session.id, checkoutAvailable: checkout.available, checkoutRequiresVerifiedEmail: checkout.requiresVerifiedEmail, checkoutUrl: checkout.available ? checkout.checkoutUrl : '' }
})
