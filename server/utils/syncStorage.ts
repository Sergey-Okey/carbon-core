import { getDatabase, resetDatabasePool } from './database'
import {
  isEmptySyncState,
  parseSyncIntent,
  type SyncPayload,
} from './syncPayload'
import { saveUserBackup } from './backupStorage'

export type StoredSyncState = Omit<SyncPayload, 'userId' | 'intent'>

export type BlockedSyncWrite = {
  persisted: false
  reason: 'blocked-empty-overwrite'
  state: StoredSyncState
}

export type SyncWriteResult =
  | { persisted: false; mode: 'local' }
  | BlockedSyncWrite
  | { persisted: false; reason: 'write-conflict' }
  | { persisted: true; mode: 'database' }

/**
 * Compare-and-swap attempts. An attempt is lost only when another push for the
 * same user committed between our read and our write — rare, and each retry is
 * three single-row index operations.
 */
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

/** Reads the stored payload and lets DB errors through — the write path must not guess. */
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

  const { userId, intent: requestedIntent, ...state } = payload
  const intent = parseSyncIntent(requestedIntent)
  const explicitReset = intent === 'reset'
  const safeJson = JSON.stringify(state).replaceAll('\\u0000', '')
  try {
    for (let attempt = 0; attempt < SYNC_WRITE_ATTEMPTS; attempt += 1) {
      const previous = await readStoredState(sql, userId)
      const incomingEmpty = isEmptySyncState(state)
      const previousFilled = !isEmptySyncState(previous)

      // A fresh browser starts from empty localStorage: its push must not wipe the
      // cloud. Only an explicit 'reset' may replace filled data with an empty state.
      if (incomingEmpty && !explicitReset && previousFilled) {
        return {
          persisted: false as const,
          reason: 'blocked-empty-overwrite' as const,
          state: previous,
        }
      }

      // Keep the last filled snapshot before it gets replaced by anything.
      if (previousFilled) {
        await saveUserBackup(userId, {
          version: 1,
          exportedAt: new Date().toISOString(),
          workspace: previous,
        })
      }

      // Compare-and-swap: the decision above was made about `previous`, so the write
      // lands only while the row still holds exactly that state. Two tabs pushing at
      // once cannot slip between the check and the write — the loser retries.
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

    // Constant contention: never write on a stale check, let the client retry instead.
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
