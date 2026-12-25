import { getHeader, setHeader, setResponseStatus } from 'h3'

const allowedOrigins = new Set([
  'http://localhost',
  'http://localhost:8081',
  'http://localhost:8082',
  'http://localhost:8083',
  'http://localhost:8084',
  'http://127.0.0.1:8081',
  'http://127.0.0.1:8082',
  'http://127.0.0.1:8083',
  'http://127.0.0.1:8084',
])

export default defineEventHandler((event) => {
  if (!event.path.startsWith('/api/')) return
  const origin = getHeader(event, 'origin')
  if (!origin || !allowedOrigins.has(origin)) return

  setHeader(event, 'access-control-allow-origin', origin)
  setHeader(event, 'access-control-allow-credentials', 'true')
  setHeader(event, 'access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  if (/^\/api\/ai\/attachments\/[a-f0-9-]{36}$/i.test(event.path.split('?')[0] ?? '')) {
    setHeader(event, 'access-control-allow-headers', 'content-type,authorization,x-attachment-offset')
  } else {
    setHeader(event, 'access-control-allow-headers', 'content-type,authorization')
  }
  setHeader(event, 'vary', 'origin')

  if (event.method === 'OPTIONS') {
    setResponseStatus(event, 204)
    return ''
  }
})
