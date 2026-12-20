export const SUBSCRIPTION_OFFER_END = '2027-01-01T00:00:00+03:00'
// Leave unset until the recurring amount is confirmed in Robokassa.
export const SUBSCRIPTION_RENEWAL_PRICE: number | null = null

const offerEndMs = Date.parse(SUBSCRIPTION_OFFER_END)

export function remainingOfferSeconds(now: number): number {
  return Math.max(0, Math.ceil((offerEndMs - now) / 1000))
}

export function hasConfirmedRenewalPrice(price: number | null): price is number {
  return price !== null && Number.isFinite(price) && price > 0
}

export function isNewSubscriptionOfferAvailable(now: number, renewalPrice: number | null): boolean {
  return remainingOfferSeconds(now) > 0 && hasConfirmedRenewalPrice(renewalPrice)
}
