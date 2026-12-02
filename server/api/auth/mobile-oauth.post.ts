import { readBody } from 'h3'
import {
  getAccountById,
  getAccountSessionVersion,
  isAuthDatabaseConfigured,
} from '../../utils/authStorage'
import { readMobileHandoffToken, sessionTokenFor } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getActiveSubscription } from '../../utils/subscriptionStorage'

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'mobile-oauth', 20, 15 * 60 * 1000)
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Cloud accounts are not configured' })
  }
  const body = await readBody<Record<string, unknown>>(event)
  const handoff = typeof body?.handoff === 'string' ? body.handoff.trim() : ''
  if (!handoff) {
    throw createError({ statusCode: 400, statusMessage: 'Handoff token is required' })
  }

  const session = readMobileHandoffToken(handoff)
  if (!session) {
    throw createError({ statusCode: 401, statusMessage: 'Handoff token is invalid or expired' })
  }

  const user = await getAccountById(session.id).catch(() => null)
  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  const paid = await getActiveSubscription(user.email)
  const version = (await getAccountSessionVersion(user.id)) ?? 0
  return {
    user,
    subscription: { active: true, expiresAt: paid.expiresAt || '' },
    session: sessionTokenFor(user, version),
  }
})
