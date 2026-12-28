import { createError, readBody } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { isDatabaseConfigured } from '../../utils/database'
import { readOAuthSession } from '../../utils/oauth'
import { requireCloudRuntime } from '../../utils/runtimeMode'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { createReminder } from '../../utils/notificationsStorage'

const TEXT_MAX = 500
const AHEAD_MAX_MS = 366 * 24 * 60 * 60 * 1000

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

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
  enforceRateLimit(event, `reminders:create:${session.id}`, 12, 60_000)

  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid request body' })
  }

  const source = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  const reminderText = text(source.text, TEXT_MAX)
  if (!reminderText) {
    throw createError({ statusCode: 400, statusMessage: 'Reminder text required' })
  }

  const rawAt = text(source.at, 40)
  const fireAt = rawAt ? new Date(rawAt) : null
  if (!fireAt || Number.isNaN(fireAt.getTime())) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reminder time' })
  }
  const now = Date.now()
  if (fireAt.getTime() <= now - 60_000) {
    throw createError({ statusCode: 400, statusMessage: 'Reminder time is in the past' })
  }
  if (fireAt.getTime() > now + AHEAD_MAX_MS) {
    throw createError({ statusCode: 400, statusMessage: 'Reminder time is too far ahead' })
  }

  const id = await createReminder(session.id, { text: reminderText, at: fireAt })
  if (!id) {
    throw createError({ statusCode: 503, statusMessage: 'Could not store reminder' })
  }
  return { id }
})
