import { createError, defineEventHandler, setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { listReminderSubscriptions } from '../../utils/reminderSubscriptionsStorage'

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const session = readOAuthSession(event)
  if (!session?.id) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  enforceRateLimit(event, `reminder-subscriptions:read:${session.id}`, 120, 60_000)
  return { subscriptions: await listReminderSubscriptions(session.id) }
})
