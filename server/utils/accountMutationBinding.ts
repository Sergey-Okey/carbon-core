import { createError, getHeader, type H3Event } from 'h3'
import { isExpectedSharedAccountId, SHARED_EXPECTED_ACCOUNT_HEADER } from '../../shared/sharedAccountBinding'

/** Cookie credentials can change across tabs. Bind a destructive/profile action
 * to the identity displayed by the originating UI. Native bearer credentials
 * already identify a fixed signed account; old bearer clients remain usable. */
export function requireAccountMutationBinding(event: H3Event, sessionId: string) {
  const name = SHARED_EXPECTED_ACCOUNT_HEADER
  const expected = getHeader(event, name)
  const count = (event.node.req.rawHeaders || []).filter((value, i) =>
    i % 2 === 0 && value.toLowerCase() === name).length
  const hasHeader = expected !== undefined || count > 0
  if (count > 1 || (hasHeader && !isExpectedSharedAccountId(expected))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid account binding' })
  }
  const authorization = getHeader(event, 'authorization') || ''
  const bearer = authorization.toLowerCase().startsWith('bearer ') && authorization.slice(7).trim().length > 0
  if ((!hasHeader && !bearer) || (hasHeader && expected !== sessionId)) {
    throw createError({ statusCode: 409, statusMessage: 'Account changed. Refresh and retry.', data: { reason: 'account-mismatch' } })
  }
}
