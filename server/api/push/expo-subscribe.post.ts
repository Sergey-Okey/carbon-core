import { createError, readBody, setResponseStatus } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { addPushDevice } from '../../utils/notificationsStorage'

const TOKEN_MAX = 256
const TOKEN_SHAPE = /^Expo(?:nent)?PushToken\[[A-Za-z0-9_-]+\]$/
const PLATFORMS = new Set(['ios', 'android'])

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  enforceRateLimit(event, `push:expo-subscribe:${session.id}`, 10, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const payload = body && typeof body === 'object'
    ? body as { token?: unknown; platform?: unknown }
    : {}
  const token = typeof payload.token === 'string' ? payload.token.trim() : ''
  const platform = typeof payload.platform === 'string' ? payload.platform.trim() : ''

  if (!token || token.length > TOKEN_MAX || !TOKEN_SHAPE.test(token)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push token' })
  }
  if (!PLATFORMS.has(platform)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push platform' })
  }

  let stored = false
  try {
    stored = await addPushDevice(session.id, token, platform)
  } catch {
    stored = false
  }
  if (!stored) {
    throw createError({ statusCode: 503, statusMessage: 'Could not store push device' })
  }

  setResponseStatus(event, 204)
  return null
})