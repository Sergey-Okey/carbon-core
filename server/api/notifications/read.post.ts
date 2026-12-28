import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { markAllRead, markRead } from '../../utils/notificationsStorage'

const IDS_MAX = 200
const ID_SHAPE = /^[0-9a-fA-F-]{1,64}$/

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
  enforceRateLimit(event, `notifications:read:${session.id}`, 60, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const payload = body && typeof body === 'object'
    ? body as { ids?: unknown; all?: unknown }
    : {}
  const all = payload.all === true

  if (!Array.isArray(payload.ids) && !all) {
    throw createError({ statusCode: 400, statusMessage: 'ids or all is required' })
  }

  if (all) {
    const updated = await markAllRead(session.id)
    return { updated }
  }

  const raw = payload.ids as unknown[]
  if (raw.length > IDS_MAX || !raw.every((id) => typeof id === 'string' && ID_SHAPE.test(id))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid ids' })
  }
  const updated = await markRead(session.id, raw as string[])
  return { updated }
})
