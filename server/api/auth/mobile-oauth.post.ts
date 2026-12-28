import { readBody } from 'h3'
import {
  getAccountById,
  getAccountSessionVersion,
  isAuthDatabaseConfigured,
} from '../../utils/authStorage'
import { readMobileHandoffToken, sessionTokenFor } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getWorkspaceAccessSnapshot } from '../../utils/subscriptionStorage'
import { matchesSessionVersion } from '../../utils/sessionTokenPolicy'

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

  const user = await getAccountById(session.id).catch((error: unknown) => {
    if (typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 404) return null
    throw createError({ statusCode: 503, statusMessage: 'Account session is temporarily unavailable' })
  })
  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'Account not found' })
  }

  const subscription = await getWorkspaceAccessSnapshot(user.email)
  const version = await getAccountSessionVersion(user.id).catch(() => {
    throw createError({ statusCode: 503, statusMessage: 'Session verification is temporarily unavailable' })
  })
  if (!matchesSessionVersion(session.sv, version)) {
    throw createError({ statusCode: 401, statusMessage: 'Handoff token is invalid or expired' })
  }
  return {
    user,
    subscription,
    session: sessionTokenFor(user, version),
  }
})
