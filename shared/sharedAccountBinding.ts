/** Optional expected UI account for web shared-board requests. This is a
 * consistency check, never authentication or an authorization credential. */
export const SHARED_EXPECTED_ACCOUNT_HEADER = 'x-cof-expected-account'
export const SHARED_EXPECTED_ACCOUNT_QUERY = 'expectedUserId'
export const SHARED_ACCOUNT_MISMATCH = 'shared-account-mismatch'

export function isExpectedSharedAccountId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    /^[a-zA-Z0-9_.:-]+$/.test(value)
}

export function isSharedBoardApiPath(path: string) {
  return /^\/api\/boards(?:\/|$)/.test(path.split('?')[0] || '')
}

export function isSharedBoardLivePath(path: string) {
  return /^\/api\/boards\/[^/]+\/live\/?$/.test(path.split('?')[0] || '')
}

export function isSharedAccountMismatch(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as {
    statusCode?: unknown
    status?: unknown
    response?: { status?: unknown }
    data?: { reason?: unknown; data?: { reason?: unknown } }
  }
  const status = candidate.statusCode ?? candidate.status ?? candidate.response?.status
  return Number(status) === 409 &&
    (candidate.data?.reason === SHARED_ACCOUNT_MISMATCH || candidate.data?.data?.reason === SHARED_ACCOUNT_MISMATCH)
}
