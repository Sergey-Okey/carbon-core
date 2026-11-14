import { createError, readBody, setResponseStatus } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { removePushDevice } from '../../utils/notificationsStorage'

const TOKEN_MAX = 256

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  enforceRateLimit(event, `push:expo-unsubscribe:${session.id}`, 10, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const token = body && typeof body === 'object'
    ? (body as { token?: unknown }).token
    : undefined
  const target = typeof token === 'string' ? token.trim() : ''
  if (!target || target.length > TOKEN_MAX) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push token' })
  }

  try {
    await removePushDevice(session.id, target)
  } catch {
    throw createError({ statusCode: 503, statusMessage: 'Could not remove push device' })
  }

  setResponseStatus(event, 204)
  return null
})