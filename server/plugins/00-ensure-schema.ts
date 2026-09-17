import { ensureAllSchemas } from '../utils/ensureSchema'
import { isDatabaseConfigured } from '../utils/database'

export default defineNitroPlugin(async () => {
  if (!isDatabaseConfigured()) {
    console.info('[cof] database not configured — shared boards stay local-only')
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
