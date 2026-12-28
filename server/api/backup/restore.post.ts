import { createError, readBody } from 'h3'
import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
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
import { isDatabaseConfigured } from '../../utils/database'
import { requiresSyncUpdate, syncUpdateRequiredError } from '../../utils/syncWritePolicy'
import { timiSyncStateKeys } from '../../../shared/timiSyncFingerprint'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (isAuthDatabaseConfigured() && !session) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }
  if (!session?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  }

  requireAccountMutationBinding(event, session.id)
  let backup: ServerBackupRecord | null = null
  const body = await readBody(event).catch(() => {
    throw createError({ statusCode: 400, statusMessage: 'Invalid backup payload' })
  })
  if (body != null && (typeof body !== 'object' || Array.isArray(body))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid backup payload' })
  }
  const requestedUserId = body?.userId
  const hasWorkspaceEnvelope = body != null && Object.hasOwn(body, 'workspace')
  const hasLegacySlices = body != null && timiSyncStateKeys.some(key => Object.hasOwn(body, key))
  const hasIncomingWorkspace = hasWorkspaceEnvelope || hasLegacySlices
  if (
    (requestedUserId !== undefined && requestedUserId !== session.id) ||
    (hasIncomingWorkspace && requestedUserId !== session.id)
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Session identity mismatch' })
  }

  const baseFingerprint = body?.baseFingerprint
  if (baseFingerprint !== undefined && (typeof baseFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(baseFingerprint))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid restore baseline' })
  }
  // Restoring is a full snapshot replacement, not a bypass for legacy writes.
  if (isDatabaseConfigured() && requiresSyncUpdate({ baseFingerprint })) throw syncUpdateRequiredError()

  try {
    if (hasWorkspaceEnvelope) {
      backup = parseServerBackup({
        version: 1,
        exportedAt:
          typeof body.exportedAt === 'string' && body.exportedAt
            ? body.exportedAt
            : new Date().toISOString(),
        workspace: body.workspace,
      })
    } else if (hasLegacySlices) {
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
  if (hasIncomingWorkspace && !Object.keys(backup.workspace).length) {
    throw createError({ statusCode: 400, statusMessage: 'Backup does not contain a supported workspace' })
  }

  const workspace: WorkspaceSnapshot = backup.workspace
  const persisted = await writeSyncState({
    userId: session.id,
    ...workspace,
    
    intent: 'reset',
    ...(baseFingerprint !== undefined ? { baseFingerprint } : {}),
  })

  if (!persisted.persisted) {
    if ('reason' in persisted && persisted.reason === 'sync-update-required') throw syncUpdateRequiredError()
    if ('reason' in persisted && persisted.reason === 'account-unavailable') {
      throw createError({ statusCode: 401, statusMessage: 'Account unavailable' })
    }
    if ('reason' in persisted && persisted.reason === 'personal-write-conflict') {
      throw createError({ statusCode: 409, statusMessage: 'Workspace restore conflict' })
    }
    throw createError({
      statusCode: 503,
      statusMessage: 'Database unavailable for restore',
    })
  }

  const backupSaved = await saveUserBackup(session.id, backup)
  if (!backupSaved.persisted) throw createError({ statusCode: 503, statusMessage: 'Backup could not be saved' })
  return {
    ok: true,
    mode: persisted.mode,
    baseFingerprint: persisted.baseFingerprint,
    exportedAt: backup.exportedAt,
    workspace,
  }
})
