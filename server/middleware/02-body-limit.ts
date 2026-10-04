import { createError, getHeader } from 'h3'
import { bodyLimitFor } from '../utils/requestLimits'

const MUTATING = new Set(['POST', 'PUT', 'PATCH'])

/**
 * Rejects oversized API bodies before they are read into memory. The declared
 * content-length is the cheap check; a chunked request without it is stopped by
 * nginx `client_max_body_size`, which is the authoritative limit on the edge.
 */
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
