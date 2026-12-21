import { createError, getQuery, setHeader } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { readUserBackup, readUserBackupMetadata } from '../utils/backupStorage'
import { readOAuthSession } from '../utils/oauth'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  setHeader(event, 'Cache-Control', 'private, no-store')
  if (getQuery(event).metadata === '1') {
    const metadata = await readUserBackupMetadata(session.id)
    if (!metadata) throw createError({ statusCode: 404, statusMessage: 'Backup not found' })
    return { ok: true, ...metadata }
  }

  const backup = await readUserBackup(session.id)
  if (!backup) {
    throw createError({ statusCode: 404, statusMessage: 'Backup not found' })
  }

  return {
    ok: true,
    version: backup.version,
    exportedAt: backup.exportedAt,
    workspace: backup.workspace,
    ...(backup.ai ? { ai: backup.ai } : {}),
  }
})
