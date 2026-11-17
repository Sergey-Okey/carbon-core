import { createError, defineEventHandler, readBody, setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { putNotificationPreferences } from '../../utils/reminderSubscriptionsStorage'
import { parseNotificationPreferencesUpdate } from '../../../utils/reminderSchedule'

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  const session = readOAuthSession(event)
  if (!session?.id) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  enforceRateLimit(event, `notification-preferences:write:${session.id}`, 30, 60_000)
  let input: ReturnType<typeof parseNotificationPreferencesUpdate>
  try {
    input = parseNotificationPreferencesUpdate(await readBody(event))
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid notification preferences' })
  }
  return putNotificationPreferences(session.id, input)
})
