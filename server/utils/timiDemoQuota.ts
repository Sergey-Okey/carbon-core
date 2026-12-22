import { createError, type H3Event, setResponseHeader } from 'h3'
import { readRateLimit, reserveRateLimit } from './rateLimit'

const scope = 'ai-act-demo'
const limit = 3
const windowMs = 3 * 60 * 60 * 1000

export function readTimiDemoQuota(event: H3Event, actorId?: string) {
  return readRateLimit(event, scope, limit, actorId)
}

export function assertTimiDemoAvailable(event: H3Event, actorId?: string) {
  const demoQuota = readTimiDemoQuota(event, actorId)
  if (demoQuota.remaining) return
  setResponseHeader(event, 'retry-after', Math.max(1, Math.ceil((demoQuota.resetAt - Date.now()) / 1000)))
  throw createError({ statusCode: 429, data: { code: 'TIMI_DEMO_LIMIT', demoQuota } })
}

export async function withTimiDemoQuota<T extends object>(event: H3Event, respond: () => Promise<T>, actorId?: string) {
  // Another request may have used the last slot while the body was being read.
  assertTimiDemoAvailable(event, actorId)
  const release = reserveRateLimit(event, scope, limit, windowMs, actorId)
  try {
    const response = await respond()
    return { ...response, demoQuota: readTimiDemoQuota(event, actorId) }
  } catch (error) {
    release()
    throw error
  }
}
