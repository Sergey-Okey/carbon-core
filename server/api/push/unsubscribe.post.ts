import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { removePushSubscription } from '../../utils/notificationsStorage'

const ENDPOINT_MAX = 2048

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  enforceRateLimit(event, `push:unsubscribe:${session.id}`, 10, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const endpoint = body && typeof body === 'object'
    ? (body as { endpoint?: unknown }).endpoint
    : undefined
  if (typeof endpoint !== 'string' || !endpoint.trim() || endpoint.length > ENDPOINT_MAX) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push endpoint' })
  }

  const removed = await removePushSubscription(session.id, endpoint.trim())
  return { removed }
})
