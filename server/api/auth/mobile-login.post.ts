import { readBody } from 'h3'
import {
  isAuthDatabaseConfigured,
  loginAccount,
} from '../../utils/authStorage'
import { sessionTokenFor } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { getWorkspaceAccessSnapshot } from '../../utils/subscriptionStorage'
import { assertHuman } from '../../utils/turnstile'

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'mobile-login', 10, 15 * 60 * 1000)
  if (!isAuthDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Cloud accounts are not configured' })
  }
  const body = await readBody<Record<string, unknown>>(event)
  await assertHuman(event, body?.turnstileToken)
  const email = typeof body?.email === 'string' ? body.email : ''
  const password = typeof body?.password === 'string' ? body.password : ''
  if (!email || !password) {
    throw createError({ statusCode: 400, statusMessage: 'Email and password are required' })
  }

  let user
  let sessionVersion
  let subscription
  try {
    ;({ user, sessionVersion } = await loginAccount(email, password))
    subscription = await getWorkspaceAccessSnapshot(user.email)
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Account database is unavailable' })
  }

  const version = sessionVersion
  return {
    user,
    subscription,
    session: sessionTokenFor(user, version),
  }
})
