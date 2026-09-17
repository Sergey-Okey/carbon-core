import { createError, readBody } from 'h3'
import { isAuthDatabaseConfigured } from '../utils/authStorage'
import {
  parseServerBackup,
  parseWorkspaceSnapshot,
  saveUserBackup,
  type ServerBackupRecord,
} from '../utils/backupStorage'
import { readOAuthSession } from '../utils/oauth'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  let backup: ServerBackupRecord
  try {
    const body = await readBody(event)
    if (body?.workspace) {
      backup = parseServerBackup({
        version: 1,
        exportedAt:
          typeof body.exportedAt === 'string' && body.exportedAt
            ? body.exportedAt
            : new Date().toISOString(),
        workspace: body.workspace,
      })
    } else {
      // Accept a raw workspace snapshot as the body.
      backup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        workspace: parseWorkspaceSnapshot(body),
      }
    }
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid backup payload' })
  }

  const result = await saveUserBackup(session.id, backup)
  if (!result.persisted) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Database unavailable for backups',
    })
  }

  return {
    ok: true,
    mode: result.mode,
    exportedAt: backup.exportedAt,
  }
})
