import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { TIMI_CHECK_IN_KIND } from '../../utils/timiGuideCheckIn'
import { upsertNotificationRules } from '../../utils/notificationsStorage'

const RULES_MAX = 64
const KIND_SHAPE = /^[A-Za-z0-9_:.-]{1,64}$/
const AT_TIME_SHAPE = /^([01]\d|2[0-3]):[0-5]\d$/
const TZ_SHAPE = /^[A-Za-z0-9_+/-]{1,64}$/

function optionalString(value: unknown, pattern: RegExp): string | null | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (!text) return undefined
  return pattern.test(text) ? text : null
}

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  requireAccountMutationBinding(event, session.id, false)
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  enforceRateLimit(event, `notifications:rules:${session.id}`, 12, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const rawRules = (body && typeof body === 'object' ? (body as { rules?: unknown }).rules : null)
  if (!Array.isArray(rawRules) || rawRules.length > RULES_MAX) {
    throw createError({ statusCode: 400, statusMessage: 'rules array required' })
  }

  const rules: Array<{
    kind: string
    atTime: string
    weekdayMask?: number | null
    timezone?: string | null
    dedupeKey?: string | null
    enabled?: boolean | null
  }> = []

  for (const item of rawRules) {
    const rule = item && typeof item === 'object'
      ? item as Record<string, unknown>
      : {}
    if (typeof rule.kind !== 'string' || !KIND_SHAPE.test(rule.kind.trim())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid rule kind' })
    }
    if (rule.kind.trim() === TIMI_CHECK_IN_KIND) throw createError({ statusCode: 400, statusMessage: 'Manage Timi check-ins in the Timi chat' })
    if (typeof rule.atTime !== 'string' || !AT_TIME_SHAPE.test(rule.atTime.trim())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid rule time' })
    }

    let weekdayMask: number | undefined
    if (rule.weekdayMask !== null && rule.weekdayMask !== undefined) {
      if (typeof rule.weekdayMask !== 'number' || !Number.isInteger(rule.weekdayMask)
        || rule.weekdayMask < 0 || rule.weekdayMask > 127) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid weekday mask' })
      }
      weekdayMask = rule.weekdayMask
    }

    const timezone = optionalString(rule.timezone, TZ_SHAPE)
    if (timezone === null) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid timezone' })
    }

    const dedupeKey = optionalString(rule.dedupeKey, /^[A-Za-z0-9_:.-]{1,160}$/)
    if (dedupeKey === null) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid dedupe key' })
    }

    if (rule.enabled !== undefined && rule.enabled !== null && typeof rule.enabled !== 'boolean') {
      throw createError({ statusCode: 400, statusMessage: 'Invalid enabled flag' })
    }

    rules.push({
      kind: rule.kind.trim(),
      atTime: rule.atTime.trim(),
      weekdayMask,
      timezone,
      dedupeKey,
      enabled: rule.enabled === null ? undefined : rule.enabled as boolean | undefined,
    })
  }

  const stored = await upsertNotificationRules(session.id, rules)
  return { stored }
})
