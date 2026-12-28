import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { deleteUserReminder, snoozeUserReminder } from '../../utils/notificationsStorage'

const ACTIONS = new Set(['complete', 'remove', 'snooze'])
const ID_SHAPE = /^[A-Za-z0-9-]{8,64}$/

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
  enforceRateLimit(event, `reminders:action:${session.id}`, 30, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const source = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const id = typeof source.id === 'string' ? source.id.trim() : ''
  const action = typeof source.action === 'string' ? source.action.trim() : ''
  if (!ID_SHAPE.test(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reminder id' })
  }
  if (!ACTIONS.has(action)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reminder action' })
  }

  const ok = action === 'snooze'
    ? await snoozeUserReminder(session.id, id, 10)
    : await deleteUserReminder(session.id, id)
  if (!ok) {
    throw createError({ statusCode: 404, statusMessage: 'Reminder not found' })
  }
  return { ok: true }
})
