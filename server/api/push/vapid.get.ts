import { createError } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { pushVapidPublicKey } from '../../utils/pushSender'

export default defineEventHandler((event) => {
  requireCloudRuntime()
  enforceRateLimit(event, 'push:vapid', 60, 60_000)

  const publicKey = pushVapidPublicKey()
  if (!publicKey) {
    throw createError({ statusCode: 503, statusMessage: 'Push channel is not configured' })
  }
  return { publicKey }
})
