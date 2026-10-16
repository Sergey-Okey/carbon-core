import { createError, getHeader } from 'h3'
import { bodyLimitFor } from '../utils/requestLimits'

const MUTATING = new Set(['POST', 'PUT', 'PATCH'])


export default defineEventHandler((event) => {
  if (!MUTATING.has(event.method)) return

  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return

  const declared = Number(getHeader(event, 'content-length') || 0)
  if (!Number.isFinite(declared) || declared <= 0) return

  if (declared > bodyLimitFor(pathname)) {
    throw createError({ statusCode: 413, statusMessage: 'Payload too large' })
  }
})
