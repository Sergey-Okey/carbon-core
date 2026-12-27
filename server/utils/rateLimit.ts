import type { H3Event } from 'h3'
import { createError, setResponseHeader } from 'h3'
import { getClientIp } from './clientIp'

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const requestedMaxBuckets = Number(process.env.RATE_LIMIT_MAX_KEYS || 20_000)
const maxBuckets = Number.isSafeInteger(requestedMaxBuckets) && requestedMaxBuckets > 0 ? requestedMaxBuckets : 20_000
const trimTarget = Math.floor(maxBuckets * 0.8)
let nextSweepAt = 0

function sweep(now: number) {
  for (const [key, value] of buckets) {
    if (value.resetAt <= now) buckets.delete(key)
  }
}


function trim(now: number) {
  if (buckets.size < maxBuckets) return
  sweep(now)
  if (buckets.size < maxBuckets) return
  const ordered = [...buckets.entries()].sort((left, right) => left[1].resetAt - right[1].resetAt)
  const toRemove = buckets.size - trimTarget
  for (let index = 0; index < toRemove; index += 1) {
    buckets.delete(ordered[index][0])
  }
}

export function readRateLimit(event: H3Event, scope: string, limit: number, actorId?: string) {
  const bucket = buckets.get(bucketKey(event, scope, actorId))
  if (!bucket || bucket.resetAt <= Date.now()) return { limit, remaining: limit, resetAt: 0 }
  return { limit, remaining: Math.max(0, limit - bucket.count), resetAt: bucket.resetAt }
}

function bucketKey(event: H3Event, scope: string, actorId?: string) {
  return actorId === undefined ? `${scope}:${getClientIp(event)}` : `${scope}:account:${actorId}`
}

function consume(event: H3Event, scope: string, limit: number, windowMs: number, actorId?: string) {
  const now = Date.now()
  if (now >= nextSweepAt) {
    nextSweepAt = now + 60 * 1000
    sweep(now)
  }
  const key = bucketKey(event, scope, actorId)
  const current = buckets.get(key)

  if (!current || current.resetAt <= now) {
    // Existing keys are never evicted simply by incrementing their own bucket.
    if (!current) trim(now)
    const bucket = { count: 1, resetAt: now + windowMs }
    buckets.set(key, bucket)
    return bucket
  }

  if (current.count >= limit) {
    setResponseHeader(event, 'retry-after', Math.max(1, Math.ceil((current.resetAt - now) / 1000)))
    throw createError({ statusCode: 429, statusMessage: 'Too many requests. Try again later.' })
  }

  current.count += 1
  return current
}

export function enforceRateLimit(event: H3Event, scope: string, limit: number, windowMs: number) {
  consume(event, scope, limit, windowMs)
}

// Reserve before the first await. A late failure must never credit a newer window.
export function reserveRateLimit(event: H3Event, scope: string, limit: number, windowMs: number, actorId?: string) {
  const bucket = consume(event, scope, limit, windowMs, actorId)
  let released = false
  return () => {
    if (released) return
    released = true
    bucket.count -= 1
    if (bucket.count === 0) {
      const key = bucketKey(event, scope, actorId)
      if (buckets.get(key) === bucket) buckets.delete(key)
    }
  }
}

export function resetRateLimits() {
  buckets.clear()
  nextSweepAt = 0
}
