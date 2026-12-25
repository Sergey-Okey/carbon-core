import { createError, readBody } from 'h3'
import { parseSyncPayload } from '../utils/syncPayload'
import { writeSyncState } from '../utils/syncStorage'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { readOAuthSession } from '../utils/oauth'
import { enforceRateLimit } from '../utils/rateLimit'
import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'
import { ensureTimiReceiptSchema } from '../utils/timiActionReceipt'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  enforceRateLimit(event, `sync:write:${session?.id || 'anon'}`, 120, 60_000)

  if (isDatabaseConfigured()) {
    try {
      await ensureAllSchemas()
    } catch {
      throw createError({ statusCode: 503, statusMessage: 'Sync storage unavailable' })
    }
  }

  let payload
  try {
    payload = parseSyncPayload(await readBody(event))
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid sync payload' })
  }
  if (session && payload.userId !== session.id) {
    throw createError({ statusCode: 409, statusMessage: 'Sync session changed' })
  }
  if (payload.timiRequestId && !session) throw createError({statusCode:401,statusMessage:'Authentication required'})
  if (session) payload.userId = session.id
  try {
    if (payload.timiRequestId && isDatabaseConfigured()) await ensureTimiReceiptSchema()
    const result = await writeSyncState(payload)
    if (!result.persisted) {
      if ('reason' in result && result.reason === 'timi-write-conflict') throw createError({statusCode:409,statusMessage:'Timi sync conflict',data:{reason:result.reason}})
      if ('reason' in result && result.reason === 'blocked-empty-overwrite') {
        
        return result
      }
      throw createError({ statusCode: 503, statusMessage: 'Could not persist sync state' })
    }
    return result
  } catch (error) {
    if (typeof error === 'object' && error && 'statusCode' in error) throw error
    throw createError({ statusCode: 503, statusMessage: 'Could not persist sync state' })
  }
})
