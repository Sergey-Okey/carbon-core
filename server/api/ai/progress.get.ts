import { requireOptionalAccountBinding } from '../../utils/accountMutationBinding'
import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readTimiProgressState } from '../../utils/timiProgress'

export default defineEventHandler(event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const session = readOAuthSession(event)
  requireOptionalAccountBinding(event, session?.id)
  enforceRateLimit(event, 'ai-progress', 90, 60_000)
  return readTimiProgressState(event, session?.id, getQuery(event).requestId)
})
