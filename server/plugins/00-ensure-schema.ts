import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'
import { getRuntimeMode } from '../utils/runtimeMode'

export default defineNitroPlugin(async () => {
  if (!isDatabaseConfigured()) {
    console.info(
      getRuntimeMode() === 'local'
        ? '[cof] local mode — database off, cloud features stay on device (COF_LOCAL_DB=1 to enable)'
        : '[cof] production mode without DATABASE_URL — cloud features are unavailable'
    )
    return
  }

  try {
    const result = await ensureAllSchemas()
    if (result.ok) {
      console.info('[cof] database schema ready (sync, backups, shared boards)')
    } else {
      console.warn('[cof] database schema ensure skipped:', result.reason)
    }
  } catch (error) {
    console.error('[cof] database schema ensure failed', error)
  }
})
