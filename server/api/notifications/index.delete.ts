import { createError, getQuery } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { clearInbox, removeNotification } from '../../utils/notificationsStorage'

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
  enforceRateLimit(event, `notifications:delete:${session.id}`, 30, 60_000)

  const query = getQuery(event)
  // Absence is the explicit clear-all operation. A malformed supplied ID is
  // never permission to erase the inbox.
  if (Object.hasOwn(query, 'id')) {
    if (typeof query.id !== 'string' || !ID_SHAPE.test(query.id.trim())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid id' })
    }
    const removed = await removeNotification(session.id, query.id.trim())
    return { removed, cleared: 0 }
  }

  const cleared = await clearInbox(session.id)
  return { removed: true, cleared }
})
