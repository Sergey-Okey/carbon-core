import { createError, readBody } from 'h3'
import { parseSyncPayload } from '../utils/syncPayload'
import { writeSyncState } from '../utils/syncStorage'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { readOAuthSession } from '../utils/oauth'
import { enforceRateLimit } from '../utils/rateLimit'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  enforceRateLimit(event, `sync:write:${session?.id || 'anon'}`, 45, 60_000)

  let payload
  try {
    payload = parseSyncPayload(await readBody(event))
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sync payload' })
  }
  if (session) payload.userId = session.id
  try {
    const result = await writeSyncState(payload)
    if (!result.persisted) {
      throw createError({ statusCode: 503, statusMessage: 'Could not persist sync state' })
    }
    return result
  } catch (error) {
    if (typeof error === 'object' && error && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Could not persist sync state' })
  }
})
