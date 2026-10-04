import type { H3Event } from 'h3'
import { createError, setResponseHeader } from 'h3'
import { getClientIp } from './clientIp'

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const maxBuckets = Number(process.env.RATE_LIMIT_MAX_KEYS || 20_000)
const trimTarget = Math.floor(maxBuckets * 0.8)
let nextSweepAt = 0

function sweep(now: number) {
  for (const [key, value] of buckets) {
    if (value.resetAt <= now) buckets.delete(key)
  }
}

/** A flood with rotating source addresses must not grow this table without bound. */
function trim(now: number) {
  if (buckets.size <= maxBuckets) return
  sweep(now)
  if (buckets.size <= maxBuckets) return
  const ordered = [...buckets.entries()].sort((left, right) => left[1].resetAt - right[1].resetAt)
  for (let index = 0; index < buckets.size - trimTarget; index += 1) {
    buckets.delete(ordered[index][0])
  }
}

export function enforceRateLimit(event: H3Event, scope: string, limit: number, windowMs: number) {
  const now = Date.now()
  if (now >= nextSweepAt) {
    nextSweepAt = now + 60 * 1000
    sweep(now)
  }
  trim(now)

  const key = `${scope}:${getClientIp(event)}`
  const current = buckets.get(key)

  if (!current || current.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs })
    return
  }

  if (current.count >= limit) {
    setResponseHeader(event, 'retry-after', Math.max(1, Math.ceil((current.resetAt - now) / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Try again later.' })
  }

  current.count += 1
}

export function resetRateLimits() {
  buckets.clear()
  nextSweepAt = 0
}
