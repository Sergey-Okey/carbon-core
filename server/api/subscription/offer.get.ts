import { setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { checkHostedCheckoutReadiness } from '../../utils/subscriptionStorage'
import { isNewSubscriptionOfferAvailable, SUBSCRIPTION_RENEWAL_PRICE } from '../../../shared/subscriptionOffer'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await enforceRateLimit(event, 'subscription-offer', 60, 15 * 60 * 1000)
  return {
    checkoutAvailable: isNewSubscriptionOfferAvailable(Date.now(), SUBSCRIPTION_RENEWAL_PRICE) && (await checkHostedCheckoutReadiness()).available,
  }
})
