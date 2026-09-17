import { getDatabaseHealth } from '../utils/syncStorage'
import { getOAuthProviders } from '../utils/oauth'
import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'

export default defineEventHandler(async () => {
  try {
    const database = await getDatabaseHealth()
    let schema: { ok: boolean; reason?: string } = {
      ok: false,
      reason: database.configured ? 'unchecked' : 'not-configured',
    }
    if (isDatabaseConfigured() && database.reachable) {
      schema = await ensureAllSchemas()
    }
    return {
      status: !database.configured || database.reachable ? 'ok' : 'degraded',
      mode: database.configured ? 'database' : 'local',
      database,
      schema,
      sharedBoards: schema.ok,
      oauth: getOAuthProviders(),
      timestamp: new Date().toISOString(),
    }
  } catch {
    return {
      status: 'degraded',
      mode: 'database',
      database: { configured: true, reachable: false },
      schema: { ok: false, reason: 'error' },
      sharedBoards: false,
      oauth: getOAuthProviders(),
      timestamp: new Date().toISOString(),
    }
  }
})
