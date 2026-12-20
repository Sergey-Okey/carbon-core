import { enforceRateLimit } from '../../utils/rateLimit'
import { isHostedCheckoutAvailable } from '../../utils/subscriptionStorage'
import { isNewSubscriptionOfferAvailable, SUBSCRIPTION_RENEWAL_PRICE } from '../../../shared/subscriptionOffer'

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, 'subscription-offer', 60, 15 * 60 * 1000)
  return {
    checkoutAvailable: isNewSubscriptionOfferAvailable(Date.now(), SUBSCRIPTION_RENEWAL_PRICE) && isHostedCheckoutAvailable(),
  }
})
