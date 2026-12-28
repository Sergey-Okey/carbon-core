import { createError } from 'h3'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { listPendingReminders } from '../../utils/notificationsStorage'

export default defineEventHandler(async (event) => {
  requireCloudRuntime()
  const session = readOAuthSession(event)
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  // Older clients may omit the consistency header; a supplied owner must match the signed session.
  requireAccountMutationBinding(event, session.id, false)
  if (!isDatabaseConfigured()) {
    throw createError({ statusCode: 503, statusMessage: 'Database unavailable for reminders' })
  }
  const reminders = await listPendingReminders(session.id)
  return { reminders }
})
