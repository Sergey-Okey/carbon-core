import { getDatabase, resetDatabasePool } from './database'
import {
  isEmptySyncState,
  parseSyncIntent,
  type SyncPayload,
} from './syncPayload'
import { saveUserBackup } from './backupStorage'
import { writeGuardedTimiSync } from './timiSyncGuard'

export type StoredSyncState = Omit<SyncPayload, 'userId' | 'intent' | 'timiRequestId' | 'timiBaseFingerprint'>

export type BlockedSyncWrite = {
  persisted: false
  reason: 'blocked-empty-overwrite'
  state: StoredSyncState
}

export type SyncWriteResult =
  | { persisted: false; mode: 'local' }
  | BlockedSyncWrite
  | { persisted: false; reason: 'write-conflict' | 'timi-write-conflict' }
  | { persisted: true; mode: 'database'; timiRequestId?: string; alreadyApplied?: true }


const SYNC_WRITE_ATTEMPTS = 4

async function ensureSyncTable(sql: NonNullable<ReturnType<typeof getDatabase>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS cof_sync_state (
      user_id TEXT PRIMARY KEY,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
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

  const { userId, intent: requestedIntent, timiRequestId, timiBaseFingerprint, ...state } = payload
  const intent = parseSyncIntent(requestedIntent)
  const explicitReset = intent === 'reset'
  const safeJson = JSON.stringify(state).replaceAll('\\u0000', '')
  try {
    if (timiRequestId !== undefined) {
      if (explicitReset || !/^[a-zA-Z0-9_-]{1,128}$/.test(timiRequestId) || !timiBaseFingerprint || !/^[a-f0-9]{64}$/.test(timiBaseFingerprint)) return {persisted:false,reason:'timi-write-conflict'}
      const previous = await readStoredState(sql,userId)
      return await writeGuardedTimiSync(sql,userId,timiRequestId,timiBaseFingerprint,previous,safeJson)
    }
    for (let attempt = 0; attempt < SYNC_WRITE_ATTEMPTS; attempt += 1) {
      const previous = await readStoredState(sql, userId)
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
        await saveUserBackup(userId, {
          version: 1,
          exportedAt: new Date().toISOString(),
          workspace: previous,
        })
      }

      
      
      
      const written = await sql`
        INSERT INTO cof_sync_state (user_id, payload, updated_at)
        VALUES (${userId}, ${safeJson}::jsonb, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
        WHERE cof_sync_state.payload = ${JSON.stringify(previous)}::jsonb
        RETURNING user_id
      `
      if (written.length > 0) return { persisted: true as const, mode: 'database' as const }
    }

    
    return { persisted: false as const, reason: 'write-conflict' as const }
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
