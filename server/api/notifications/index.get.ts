import { createError, getQuery } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { countUnread, listNotifications } from '../../utils/notificationsStorage'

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
  enforceRateLimit(event, `notifications:list:${session.id}`, 120, 60_000)

  const query = getQuery(event)
  const requested = Number(query.limit)
  const limit = Number.isFinite(requested) && requested > 0
    ? Math.min(Math.trunc(requested), 100)
    : 50

  let before: Date | null = null
  if (typeof query.before === 'string' && query.before.trim()) {
    before = new Date(query.before)
    if (Number.isNaN(before.getTime())) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid cursor' })
    }
  }

  const unreadOnly = query.unread === '1' || query.unread === 'true'
  const [items, unread] = await Promise.all([
    listNotifications(session.id, { limit, before, unreadOnly }),
    countUnread(session.id),
  ])
  return { items, unread }
})
