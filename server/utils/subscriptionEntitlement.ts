import { createError } from 'h3'
import { getAccountById } from './authStorage'
import { getActiveSubscription } from './subscriptionStorage'

export async function getActorSubscription(actorId: string) {
  const account = await getAccountById(actorId)
  const ownerId = String(useRuntimeConfig().subscriptionOwnerAccountId || '').trim()
  if (ownerId && account.id === actorId && actorId === ownerId) {
    return { active: true, expiresAt: '', permanent: true as const }
  }
  try {
    return await getActiveSubscription(account.email)
  } catch {
    throw createError({
      statusCode: 503,
      statusMessage: 'Subscription check temporarily unavailable',
      data: { code: 'SUBSCRIPTION_UNAVAILABLE' },
    })
  }
}

export async function requireActorSubscription(actorId: string) {
  const subscription = await getActorSubscription(actorId)
  if (!subscription.active) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Subscription required',
      data: { code: 'SUBSCRIPTION_REQUIRED' },
    })
  }
}
