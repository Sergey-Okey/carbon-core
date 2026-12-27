import { enforceRateLimit } from '../utils/rateLimit'
import { getDatabaseHealth } from '../utils/syncStorage'
import { getOAuthProviders } from '../utils/oauth'
import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'
import { getRuntimeMode } from '../utils/runtimeMode'
import { getPublicSiteKey } from '../utils/turnstile'

const CACHE_MS = 10_000
let cached: { at: number; payload: Record<string, unknown> } | null = null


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
    const runtime = getRuntimeMode()
    // Local mode can intentionally run without a database. Whenever cloud
    // storage is configured, readiness includes both connectivity and schema.
    const ready = database.configured
      ? database.reachable && schema.ok
      : runtime === 'local'
    payload = {
      status: ready ? 'ok' : 'degraded',
      runtime,
      mode: database.configured ? 'database' : 'local',
      database,
      schema,
      sharedBoards: schema.ok,
      oauth: getOAuthProviders(),
      turnstileSiteKey: getPublicSiteKey(),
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
