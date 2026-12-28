import { createError, getQuery, setHeader } from 'h3'
import { requireAccountMutationBinding } from '../utils/accountMutationBinding'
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

  requireAccountMutationBinding(event, session.id)
  const query = getQuery(event)
  if (query.userId !== undefined && query.userId !== session.id) {
    throw createError({ statusCode: 409, statusMessage: 'Session identity mismatch' })
  }
  setHeader(event, 'Cache-Control', 'private, no-store')
  if (query.metadata === '1') {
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
