import { createError, defineEventHandler, getRouterParam, setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { disableReminderSubscription } from '../../utils/reminderSubscriptionsStorage'

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const session = readOAuthSession(event)
  if (!session?.id) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  enforceRateLimit(event, `reminder-subscriptions:write:${session.id}`, 30, 60_000)
  const id = getRouterParam(event, 'id')
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid subscription id' })
  }
  return disableReminderSubscription(session.id, id)
})
