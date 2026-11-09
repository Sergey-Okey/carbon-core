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

const ENDPOINT_MAX = 2048
const KEY_SHAPE = /^[A-Za-z0-9_-]{16,512}$/
const SUBSCRIPTIONS_MAX_FALLBACK = 20

function envInt(name: string, fallback: number): number {
  const parsed = Number(process.env[name])
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function blockedHost(host: string): boolean {
  const bare = host.toLowerCase().replace(/^\[(.*)\]$/, '$1')
  if (bare === 'localhost' || bare.endsWith('.localhost') || bare.endsWith('.local')) return true
  if (bare.endsWith('.internal')) return true
  if (bare === '::' || bare === '::1') return true
  if (bare.includes(':')) {
    if (/^f[cd][0-9a-f]{2}:/i.test(bare) || /^fe80:/i.test(bare)) return true
    const mapped = bare.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
    if (mapped) return blockedHost(mapped[0])
    return /^::ffff:/i.test(bare)
  }
  if (/^0\./.test(bare) || /^127\./.test(bare) || /^10\./.test(bare)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(bare)) return true
  if (/^192\.168\./.test(bare) || /^169\.254\./.test(bare)) return true
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(bare)) return true
  return false
}

function validEndpoint(endpoint: string): boolean {
  if (!endpoint || endpoint.length > ENDPOINT_MAX) return false
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.username || url.password || url.hash) return false
  if (blockedHost(url.hostname)) return false
  if (url.protocol === 'https:') return !url.port || url.port === '443'
  if (url.protocol === 'http:' && process.env.NODE_ENV !== 'production') {
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    return local
  }
  return false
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

  if (!validEndpoint(endpoint)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push endpoint' })
  }
  if (!KEY_SHAPE.test(p256dh) || !KEY_SHAPE.test(auth)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid push keys' })
  }

  const subscriptions = await listPushSubscriptions(session.id)
  const maxSubscriptions = envInt('PUSH_SUBSCRIPTIONS_MAX', SUBSCRIPTIONS_MAX_FALLBACK)
  if (subscriptions.length >= maxSubscriptions && subscriptions[0]) {
    await removePushSubscription(session.id, subscriptions[0].endpoint)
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
      throw createError({ statusCode: 503, statusMessage: 'Could not store subscription' })
    }
    return { subscribed: true }
  } catch (error) {
    if (error && typeof error === 'object' && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Could not store subscription' })
  }
})
