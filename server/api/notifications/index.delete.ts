import { createError, getQuery } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { clearInbox, removeNotification } from '../../utils/notificationsStorage'

const ID_SHAPE = /^[0-9a-fA-F-]{1,64}$/

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for notifications' })
  }
  enforceRateLimit(event, `notifications:delete:${session.id}`, 30, 60_000)

  const query = getQuery(event)
  if (typeof query.id === 'string' && query.id.trim()) {
    if (!ID_SHAPE.test(query.id.trim())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
    }
    const removed = await removeNotification(session.id, query.id.trim())
    return { removed, cleared: 0 }
  }

  const cleared = await clearInbox(session.id)
  return { removed: true, cleared }
})
