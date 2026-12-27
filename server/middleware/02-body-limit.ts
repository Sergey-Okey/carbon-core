import { createError, getHeader } from 'h3'
import { bodyLimitFor } from '../utils/requestLimits'

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
// These media/receipt handlers own their bounded streaming readers. Do not
// pre-consume their requests or weaken their tighter per-route byte limits.
const BOUNDED_STREAMS = new Set(['/api/ai/receipt', '/api/ai/voice', '/api/ai/speech', '/api/ai/vision', '/api/ai/attachments/init', '/api/ai/attachments/analyze'])

export default defineEventHandler(async (event) => {
  if (!MUTATING.has(event.method)) return

  const pathname = event.path.split('?')[0]
  if (!pathname.startsWith('/api/')) return

  const limit = bodyLimitFor(pathname)
  const declared = Number(getHeader(event, 'content-length') || 0)
  if (Number.isFinite(declared) && declared > limit) {
    throw createError({ statusCode: 413, statusMessage: 'Payload too large' })
  }
  if (!/\bchunked\b/i.test(getHeader(event, 'transfer-encoding') || '')) return
  const route = pathname.replace(/\/+$/, '')
  if (BOUNDED_STREAMS.has(route) || (event.method === 'PATCH' && /^\/api\/ai\/attachments\/[^/]+$/.test(route))) return

  // Node's HTTP parser enforces Content-Length for fixed-size requests. Chunked
  // requests have no declared length; buffer only up to the configured cap and
  // retain the bytes via H3's supported rawBody cache for downstream readBody.
  const request = event.node.req as typeof event.node.req & { rawBody?: Buffer }
  if (Buffer.isBuffer(request.rawBody)) {
    if (request.rawBody.length > limit) throw createError({ statusCode: 413, statusMessage: 'Payload too large' })
    return
  }
  let length = 0
  const chunks: Buffer[] = []
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part)
    length += chunk.length
    if (length > limit) {
      request.resume()
      event.node.res.setHeader('Connection', 'close')
      throw createError({ statusCode: 413, statusMessage: 'Payload too large' })
    }
    chunks.push(chunk)
  }
  request.rawBody = Buffer.concat(chunks, length)
})
