import { enforceRateLimit } from '../utils/rateLimit'
import { getDatabaseHealth } from '../utils/syncStorage'
import { getOAuthProviders } from '../utils/oauth'
import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'
import { getRuntimeMode } from '../utils/runtimeMode'

const CACHE_MS = 10_000
let cached: { at: number; payload: Record<string, unknown> } | null = null

/**
 * Public probe: it is rate limited and memoised, so a flood cannot turn it into a
 * database round-trip amplifier.
 */
export default defineEventHandler(async (event) => {
  enforceRateLimit(event, 'health', 60, 60_000)

  if (cached && Date.now() - cached.at < CACHE_MS) return cached.payload

  let payload: Record<string, unknown>
  try {
    const database = await getDatabaseHealth()
    let schema: { ok: boolean; reason?: string } = {
      ok: false,
      reason: database.configured ? 'unchecked' : 'not-configured',
    }
    if (isDatabaseConfigured() && database.reachable) {
      schema = await ensureAllSchemas()
    }
    payload = {
      status: !database.configured || database.reachable ? 'ok' : 'degraded',
      runtime: getRuntimeMode(),
      mode: database.configured ? 'database' : 'local',
      database,
      schema,
      sharedBoards: schema.ok,
      oauth: getOAuthProviders(),
      timestamp: new Date().toISOString(),
    }
  } catch {
    payload = {
      status: 'degraded',
      runtime: getRuntimeMode(),
      mode: 'database',
      database: { configured: true, reachable: false },
      schema: { ok: false, reason: 'error' },
      sharedBoards: false,
      oauth: getOAuthProviders(),
      timestamp: new Date().toISOString(),
    }
  }

  cached = { at: Date.now(), payload }
  return payload
})
