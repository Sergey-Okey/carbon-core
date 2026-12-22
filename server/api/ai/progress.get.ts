import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { readOAuthSession } from '../../utils/oauth'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readTimiProgress } from '../../utils/timiProgress'

export default defineEventHandler(event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  enforceRateLimit(event, 'ai-progress', 90, 60_000)
  return { phase: readTimiProgress(event, readOAuthSession(event)?.id, getQuery(event).requestId) }
})
