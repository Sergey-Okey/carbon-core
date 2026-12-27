import { createError } from 'h3'

export const SYNC_UPDATE_REQUIRED = 'sync-update-required' as const

/** An unversioned complete snapshot has no way to prove which revision the
 * author saw. Exact opt-in is a temporary migration exception, never a safe
 * concurrency policy. The default must fail closed, including reset/restore. */
export function requiresSyncUpdate(payload: { baseFingerprint?: unknown; timiRequestId?: unknown }, allowLegacy = process.env.SYNC_ALLOW_LEGACY_WRITES === '1') {
  return !allowLegacy && payload.baseFingerprint === undefined && payload.timiRequestId === undefined
}

export function syncUpdateRequiredError() {
  return createError({
    statusCode: 426,
    statusMessage: 'Workspace sync update required',
    data: { reason: SYNC_UPDATE_REQUIRED, requiredProtocol: 2 },
  })
}
