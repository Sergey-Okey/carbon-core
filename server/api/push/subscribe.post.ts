import { createError, getHeader, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import {
  addPushSubscription,
  listPushSubscriptions,
  removePushSubscription,
} from '../../utils/notificationsStorage'
import { pushChannelEnabled } from '../../utils/pushSender'
import { validPushEndpoint, validPushKeys } from '../../utils/pushEndpointPolicy'

const SUBSCRIPTIONS_MAX_FALLBACK = 20

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  if (!pushChannelEnabled()) {
    throw createError({ statusCode: 503, statusMessage: 'Push channel is not configured' })
  }
  enforceRateLimit(event, `push:subscribe:${session.id}`, 5, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const payload = body && typeof body === 'object'
    ? body as { endpoint?: unknown; keys?: unknown }
    : {}
  const keys = payload.keys && typeof payload.keys === 'object'
    ? payload.keys as { p256dh?: unknown; auth?: unknown }
    : {}

  const endpoint = typeof payload.endpoint === 'string' ? payload.endpoint.trim() : ''
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : ''
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : ''

  if (!validPushEndpoint(endpoint)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push endpoint' })
  }
  if (!validPushKeys(p256dh, auth)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push keys' })
  }

  const userAgent = String(getHeader(event, 'user-agent') || '').slice(0, 300) || null
  try {
    const id = await addPushSubscription(session.id, {
      endpoint,
      p256dh,
      auth,
      userAgent,
    })
    if (!id) {
      throw createError({ statusCode: 409, statusMessage: 'Could not register push subscription' })
    }
    // Never evict another valid device before proving the new subscription.
    const subscriptions = await listPushSubscriptions(session.id)
    const maxSubscriptions = envInt('PUSH_SUBSCRIPTIONS_MAX', SUBSCRIPTIONS_MAX_FALLBACK)
    const old = subscriptions.filter(item => item.endpoint !== endpoint)
    for (const item of old.slice(0, Math.max(0, subscriptions.length - maxSubscriptions))) {
      await removePushSubscription(session.id, item.endpoint)
    }
    return { subscribed: true }
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Could not store subscription' })
  }
})
