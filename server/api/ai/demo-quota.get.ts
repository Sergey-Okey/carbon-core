import { defineEventHandler, setResponseHeader } from 'h3'
import { enforceRateLimit } from '../../utils/rateLimit'
import { readTimiDemoQuota } from '../../utils/timiDemoQuota'

export default defineEventHandler((event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  enforceRateLimit(event, 'ai-demo-quota', 60, 60_000)
  return readTimiDemoQuota(event)
})
