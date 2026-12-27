import { getDatabase, resetDatabasePool } from './database'
import {
  isEmptySyncState,
  parseSyncIntent,
  type SyncPayload,
} from './syncPayload'
import { saveUserBackup } from './backupStorage'
import { ensureSchemaOnce } from './schemaOnce'
import { workspaceFingerprint, writeGuardedTimiSync } from './timiSyncGuard'
import { requiresSyncUpdate, SYNC_UPDATE_REQUIRED } from './syncWritePolicy'

export type StoredSyncState = Omit<SyncPayload, 'userId' | 'intent' | 'baseFingerprint' | 'timiRequestId' | 'timiBaseFingerprint'>

export type BlockedSyncWrite = {
  persisted: false
  reason: 'blocked-empty-overwrite'
  state: StoredSyncState
}

export type SyncWriteResult =
  | { persisted: false; mode: 'local' }
  | BlockedSyncWrite
  | { persisted: false; reason: typeof SYNC_UPDATE_REQUIRED }
  | { persisted: false; reason: 'write-conflict' | 'timi-write-conflict' | 'personal-write-conflict' | 'account-unavailable' }
  | { persisted: true; mode: 'database'; timiRequestId?: string; alreadyApplied?: true; baseFingerprint?: string }


async function ensureSyncTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await ensureSchemaOnce('cof_sync_state', async () => {
    await sql`
    CREATE TABLE IF NOT EXISTS cof_sync_state (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
    `
  })
}


async function readStoredState(
  sql: NonNullable<ReturnType<typeof getDatabase>>,
  userId: string
): Promise<StoredSyncState> {
  await ensureSyncTable(sql)
  const rows = await sql`
    SELECT payload
    FROM cof_sync_state
    WHERE user_id = ${userId}
    LIMIT 1
  `

  return (rows[0]?.payload as StoredSyncState | undefined) ?? {}
}

export async function readSyncStateStrict(userId: string): Promise<StoredSyncState> {
  const sql = getDatabase()
  if (!sql) throw new Error("Sync storage unavailable")
  return readStoredState(sql, userId)
}

export async function readSyncState(userId: string): Promise<StoredSyncState> {
  try {
    const sql = getDatabase()
    if (!sql) return {}

    return await readStoredState(sql, userId)
  } catch {
    resetDatabasePool()
    return {}
  }
}

export async function writeSyncState(payload: SyncPayload): Promise<SyncWriteResult> {
  const sql = getDatabase()
  if (!sql) return { persisted: false as const, mode: 'local' as const }
  // Defense in depth: no caller (including backup restore) may bypass the
  // protocol guard by invoking storage directly. No SQL or backup yet.
  if (requiresSyncUpdate(payload)) return { persisted: false, reason: SYNC_UPDATE_REQUIRED }

  const { userId, intent: requestedIntent, baseFingerprint, timiRequestId, timiBaseFingerprint, ...state } = payload
  const intent = parseSyncIntent(requestedIntent)
  const explicitReset = intent === 'reset'
  const safeJson = JSON.stringify(state).replaceAll('\\u0000', '')
  try {
    if (baseFingerprint !== undefined && (!/^[a-f0-9]{64}$/.test(baseFingerprint) || timiRequestId !== undefined)) {
      return { persisted: false, reason: 'personal-write-conflict' }
    }
    const accountExists = async () => (await sql`SELECT id FROM cof_users WHERE id = ${userId}`).length === 1
    if (!await accountExists()) return { persisted: false, reason: 'account-unavailable' }
    const incomingFingerprint = workspaceFingerprint(JSON.parse(safeJson))
    if (timiRequestId !== undefined) {
      if (explicitReset || !/^[a-zA-Z0-9_-]{1,128}$/.test(timiRequestId) || !timiBaseFingerprint || !/^[a-f0-9]{64}$/.test(timiBaseFingerprint)) return {persisted:false,reason:'timi-write-conflict'}
      const previous = await readStoredState(sql,userId)
      return await writeGuardedTimiSync(sql,userId,timiRequestId,timiBaseFingerprint,previous,safeJson)
    }
    const previous = await readStoredState(sql, userId)
    if (baseFingerprint !== undefined) {
      const previousFingerprint = workspaceFingerprint(previous)
      // Retrying a committed exact body is safe; never rebase stale edits.
      if (previousFingerprint === incomingFingerprint) return await accountExists()
        ? { persisted: true, mode: 'database', baseFingerprint: incomingFingerprint }
        : { persisted: false, reason: 'account-unavailable' }
      if (previousFingerprint !== baseFingerprint) return { persisted: false, reason: 'personal-write-conflict' }
    }
    const incomingEmpty = isEmptySyncState(state)
    const previousFilled = !isEmptySyncState(previous)



    if (incomingEmpty && !explicitReset && previousFilled) {
      return {
        persisted: false as const,
        reason: 'blocked-empty-overwrite' as const,
        state: previous,
      }
    }


    if (previousFilled) {
      const backup = await saveUserBackup(userId, {
        version: 1,
        exportedAt: new Date().toISOString(),
        workspace: previous,
      })
      if (!backup.persisted) return { persisted: false, reason: 'write-conflict' }
    }




    const written = await sql`
      WITH active_owner AS MATERIALIZED (
        SELECT id FROM cof_users WHERE id = ${userId} FOR KEY SHARE
      )
      INSERT INTO cof_sync_state (user_id, payload, updated_at)
      SELECT id, ${safeJson}::jsonb, NOW() FROM active_owner WHERE true
      ON CONFLICT (user_id)
      DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
      WHERE cof_sync_state.payload = ${JSON.stringify(previous)}::jsonb
      RETURNING user_id
    `
    if (written.length > 0) return { persisted: true as const, mode: 'database' as const, baseFingerprint: incomingFingerprint }
    if (!await accountExists()) return { persisted: false, reason: 'account-unavailable' }
    // A concurrent identical delivery may have won. Without a client
    // baseline legacy edits (temporary opt-in only) still cannot detect an earlier sequential write,
    // but never read a newer row and use it to authorize this stale packet.
    const current = await readStoredState(sql, userId)
    if (workspaceFingerprint(current) === incomingFingerprint) return { persisted: true, mode: 'database', baseFingerprint: incomingFingerprint }
    return { persisted: false, reason: 'personal-write-conflict' }
  } catch (error) {
    resetDatabasePool()
    throw error
  }
}

export async function getDatabaseHealth() {
  const sql = getDatabase()
  if (!sql) return { configured: false as const, reachable: false as const }

  try {
    await sql`SELECT 1`
    return { configured: true as const, reachable: true as const }
  } catch {
    resetDatabasePool()
    return { configured: true as const, reachable: false as const }
  }
}
