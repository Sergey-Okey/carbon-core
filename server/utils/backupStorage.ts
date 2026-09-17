import { getDatabase } from './database'
import { isValidUserId, type SyncPayload } from './syncPayload'

export type WorkspaceSnapshot = Omit<SyncPayload, 'userId'>

export type ServerBackupRecord = {
  version: 1
  exportedAt: string
  workspace: WorkspaceSnapshot
}

const workspaceKeys = [
  'user',
  'tasks',
  'branches',
  'rewards',
  'tags',
  'ui',
  'settings',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseWorkspaceSnapshot(value: unknown): WorkspaceSnapshot {
  if (!isRecord(value)) throw new TypeError('Invalid workspace snapshot')

  const workspace: WorkspaceSnapshot = {}
  for (const key of workspaceKeys) {
    const state = value[key]
    if (state === undefined) continue
    if (!isRecord(state)) throw new TypeError(`Invalid ${key} state`)
    workspace[key] = state
  }
  return workspace
}

export function parseServerBackup(value: unknown): ServerBackupRecord {
  if (!isRecord(value)) throw new TypeError('Invalid backup')
  if (value.version !== 1) throw new TypeError('Unsupported backup version')
  if (typeof value.exportedAt !== 'string' || !value.exportedAt) {
    throw new TypeError('Invalid backup timestamp')
  }
  return {
    version: 1,
    exportedAt: value.exportedAt,
    workspace: parseWorkspaceSnapshot(value.workspace),
  }
}

async function ensureBackupTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS cof_user_backups (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      exported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
}

export async function saveUserBackup(userId: string, backup: ServerBackupRecord) {
  if (!isValidUserId(userId)) throw new TypeError('Invalid userId')

  const sql = getDatabase()
  if (!sql) return { persisted: false as const, mode: 'local' as const, backup }

  await ensureBackupTable(sql)
  await sql`
    INSERT INTO cof_user_backups (user_id, payload, exported_at, updated_at)
    VALUES (
      ${userId},
      ${JSON.stringify(backup)}::jsonb,
      ${backup.exportedAt}::timestamptz,
      NOW()
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
      payload = EXCLUDED.payload,
      exported_at = EXCLUDED.exported_at,
      updated_at = NOW()
  `

  return { persisted: true as const, mode: 'database' as const, backup }
}

export async function readUserBackup(userId: string): Promise<ServerBackupRecord | null> {
  if (!isValidUserId(userId)) return null

  const sql = getDatabase()
  if (!sql) return null

  await ensureBackupTable(sql)
  const rows = await sql`
    SELECT payload
    FROM cof_user_backups
    WHERE user_id = ${userId}
    LIMIT 1
  `

  const payload = rows[0]?.payload
  if (!payload) return null

  try {
    return parseServerBackup(payload)
  } catch {
    return null
  }
}
