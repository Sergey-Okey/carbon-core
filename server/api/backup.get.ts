import { createError } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import { readUserBackup } from '../utils/backupStorage'
import { readOAuthSession } from '../utils/oauth'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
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
