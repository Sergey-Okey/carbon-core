import { createError, readBody } from 'h3'
import { isAuthDatabaseConfigured } from '../../utils/authStorage'
import {
  parseServerBackup,
  parseWorkspaceSnapshot,
  readUserBackup,
  saveUserBackup,
  type ServerBackupRecord,
  type WorkspaceSnapshot,
} from '../../utils/backupStorage'
import { readOAuthSession } from '../../utils/oauth'
import { writeSyncState } from '../../utils/syncStorage'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  let backup: ServerBackupRecord | null = null
  const body = await readBody(event).catch(() => null)
  const requestedUserId = typeof body?.userId === 'string' ? body.userId : undefined
  const hasIncomingWorkspace = Boolean(body?.workspace || body?.tasks || body?.branches || body?.user)
  if (
    (requestedUserId !== undefined && requestedUserId !== session.id) ||
    (hasIncomingWorkspace && requestedUserId !== session.id)
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Session identity mismatch' })
  }

  try {
    if (body?.workspace) {
      backup = parseServerBackup({
        version: 1,
        exportedAt:
          typeof body.exportedAt === 'string' && body.exportedAt
            ? body.exportedAt
            : new Date().toISOString(),
        workspace: body.workspace,
      })
    } else if (body && typeof body === 'object' && (body.tasks || body.branches || body.user)) {
      backup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        workspace: parseWorkspaceSnapshot(body),
      }
    } else {
      backup = await readUserBackup(session.id)
    }
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid backup payload' })
  }

  if (!backup) {
    throw createError({ statusCode: 404, statusMessage: 'Backup not found' })
  }

  
  await saveUserBackup(session.id, backup)

  const workspace: WorkspaceSnapshot = backup.workspace
  const persisted = await writeSyncState({
    userId: session.id,
    ...workspace,
    
    intent: 'reset',
  })

  if (!persisted.persisted) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Database unavailable for restore',
    })
  }

  return {
    ok: true,
    mode: persisted.mode,
    exportedAt: backup.exportedAt,
    workspace,
  }
})
