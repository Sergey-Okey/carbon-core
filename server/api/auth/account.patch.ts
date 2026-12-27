import { requireAccountMutationBinding } from '../../utils/accountMutationBinding'
import { readBody } from 'h3'
import { getAccountSessionVersion, updateAccount } from '../../utils/authStorage'
import { readOAuthSession, setOAuthSession } from '../../utils/oauth'
import { getWorkspaceAccessSnapshot } from '../../utils/subscriptionStorage'
import { matchesSessionVersion } from '../../utils/sessionTokenPolicy'

export default defineEventHandler(async (event) => {
  const session = readOAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Authentication required' })
  requireAccountMutationBinding(event, session.id)
  const version = await getAccountSessionVersion(session.id)
  if (!matchesSessionVersion(session.sv, version)) throw createError({ statusCode: 401, statusMessage: 'Session expired. Sign in again.' })
  const body = await readBody<Record<string, unknown>>(event)
  const nextEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  const user = await updateAccount(session.id, {
    name: typeof body?.name === 'string' ? body.name : undefined,
    // Legacy clients may echo email; it is a read-only assertion, never a new value.
    expectedEmail: nextEmail || undefined,
    avatar: typeof body?.avatar === 'string' ? body.avatar : undefined,
    bio: typeof body?.bio === 'string' ? body.bio : undefined,
  })
  // Match login/session responses: authenticated accounts have workspace access.
  // Paid feature entitlement is checked separately by /api/subscription/status.
  const subscription = await getWorkspaceAccessSnapshot(user.email)
  // Reissue only the version authorized at the start; never refresh a revoked token.
  setOAuthSession(event, user, version)
  return { user, subscription }
})
