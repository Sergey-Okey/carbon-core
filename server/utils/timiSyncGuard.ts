import { createHash } from 'node:crypto'
import { canonicalTimiJson } from '../../shared/timiSyncFingerprint'
import type { SqlClient } from './database'
import type { StoredSyncState, SyncWriteResult } from './syncStorage'
import { isEmptySyncState } from './syncPayload'
import { saveUserBackup } from './backupStorage'

/** PostgreSQL JSONB does not preserve insertion order. Canonicalize maps, never arrays. */
export function workspaceFingerprint(value: unknown): string {
  return createHash('sha256').update(canonicalTimiJson(value)).digest('hex')
}
const requestHash = (value: string) => createHash('sha256').update(value).digest('hex')
const conflict = (): SyncWriteResult => ({ persisted: false, reason: 'timi-write-conflict' })
const success = (timiRequestId: string, alreadyApplied = false): SyncWriteResult => ({
  persisted: true, mode: 'database', timiRequestId, ...(alreadyApplied ? { alreadyApplied: true as const } : {}),
})
type Guard = { syncBaseline?: unknown; syncApplied?: unknown }

async function readGuard(sql: SqlClient, userId: string, key: string) {
  const found = await sql`SELECT plan,status,expires_at<=NOW() AS expired FROM cof_ai_action_receipts WHERE user_id=${userId} AND request_hash=${key} LIMIT 1`
  const current = found[0]
  return current ? { status: current.status, expired: current.expired === true, guard: current.plan as Guard | null } : null
}

/** A guarded push never retries against a newer baseline. Receipt claim and
 * workspace CAS share one SQL statement; a successful identical retry is a
 * no-op even if the workspace changed after the first commit. */
export async function writeGuardedTimiSync(
  sql: SqlClient,
  userId: string,
  timiRequestId: string,
  timiBaseFingerprint: string,
  previous: StoredSyncState,
  safeJson: string,
  backup: typeof saveUserBackup = saveUserBackup,
): Promise<SyncWriteResult> {
  const key = requestHash(timiRequestId)
  const incoming = JSON.parse(safeJson) as StoredSyncState
  const incomingHash = workspaceFingerprint(incoming)
  const current = await readGuard(sql, userId, key)
  if (current?.guard?.syncBaseline !== timiBaseFingerprint) return conflict()
  if (current?.guard?.syncApplied) {
    return current.guard.syncApplied === incomingHash ? success(timiRequestId, true) : conflict()
  }
  if (!current || current.status !== 'pending' || current.expired ||
    typeof current.guard?.syncBaseline !== 'string' || current.guard.syncBaseline !== workspaceFingerprint(previous)) return conflict()
  if (isEmptySyncState(incoming) && !isEmptySyncState(previous)) return conflict()

  if (!isEmptySyncState(previous)) await backup(userId, {
    version: 1, exportedAt: new Date().toISOString(), workspace: previous,
  })

  const written = await sql`
    WITH locked_receipt AS (
      SELECT user_id, request_hash FROM cof_ai_action_receipts
      WHERE user_id=${userId} AND request_hash=${key} AND status='pending' AND expires_at>NOW()
        AND plan->>'syncBaseline'=${current.guard.syncBaseline} AND NOT (plan ? 'syncApplied')
      FOR UPDATE
    ), changed_workspace AS (
      INSERT INTO cof_sync_state (user_id,payload,updated_at)
      SELECT user_id,${safeJson}::jsonb,NOW() FROM locked_receipt WHERE true
      ON CONFLICT (user_id) DO UPDATE SET payload=EXCLUDED.payload,updated_at=NOW()
      WHERE cof_sync_state.payload=${JSON.stringify(previous)}::jsonb
      RETURNING user_id
    )
    UPDATE cof_ai_action_receipts AS receipt
      SET plan=jsonb_set(receipt.plan,'{syncApplied}',to_jsonb(${incomingHash}::text),true)
      FROM changed_workspace AS changed
      WHERE receipt.user_id=changed.user_id AND receipt.request_hash=${key}
      RETURNING receipt.request_hash
  `
  if (written.length === 1) return success(timiRequestId)
  // Another simultaneous identical request may have won the receipt lock.
  const after = await readGuard(sql, userId, key)
  return after?.guard?.syncBaseline === timiBaseFingerprint && after.guard.syncApplied === incomingHash ? success(timiRequestId, true) : conflict()
}
